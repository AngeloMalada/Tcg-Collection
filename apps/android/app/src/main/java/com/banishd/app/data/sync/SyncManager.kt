package com.banishd.app.data.sync

import android.content.SharedPreferences
import android.util.Log
import androidx.room.invalidationTrackerFlow
import androidx.room.withTransaction
import com.banishd.app.data.local.TcgDatabase
import com.banishd.app.data.local.entity.CollectionEntryEntity
import com.banishd.app.data.local.entity.SentChangeEntity
import com.banishd.app.data.local.entity.SyncItemEntity
import com.banishd.app.data.local.entity.SyncStateEntity
import com.banishd.app.data.model.CustomPrecon
import com.banishd.app.data.remote.AccountApi
import com.banishd.app.data.remote.ApiException
import com.banishd.app.data.remote.ApiItem
import com.banishd.app.data.remote.Session
import com.banishd.app.data.remote.SyncRequest
import com.banishd.app.data.repository.TcgRepository
import com.banishd.app.data.sync.SyncItems.toData
import com.banishd.app.data.sync.SyncItems.toEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.SerializationException
import java.io.IOException
import java.util.UUID

/** Something the user has to know or decide; [message] is written for them. */
class SyncException(message: String, cause: Throwable? = null) : IOException(message, cause)

sealed interface AccountState {
    data object Loading : AccountState
    data object SignedOut : AccountState

    /** This device holds [username]'s collection, but their session has ended. */
    data class SignInAgain(val username: String) : AccountState
    data class SignedIn(val username: String) : AccountState
}

data class SyncStatus(val isSyncing: Boolean = false, val error: String? = null, val lastSyncedAt: Long? = null)

/**
 * Keeps the local database and the user's account the same. The app always works on the local
 * database, online or not; this uploads what changed and applies what changed elsewhere.
 */
class SyncManager(
    private val database: TcgDatabase,
    private val repository: TcgRepository,
    private val api: AccountApi,
    private val session: Session,
    /** Holds only whether this device is signed in. Excluded from device backups. */
    private val prefs: SharedPreferences,
    private val scope: CoroutineScope
) {
    private val dao = database.syncDao()
    private val mutex = Mutex()
    private val requests = Channel<Unit>(Channel.CONFLATED)
    private var started = false

    private val _account = MutableStateFlow<AccountState>(AccountState.Loading)
    val account: StateFlow<AccountState> = _account.asStateFlow()

    private val _status = MutableStateFlow(SyncStatus())
    val status: StateFlow<SyncStatus> = _status.asStateFlow()

    /** Known without a connection, and before [session] has started. */
    private var signedIn: Boolean
        get() = prefs.getBoolean(KEY_SIGNED_IN, false)
        set(value) = prefs.edit().putBoolean(KEY_SIGNED_IN, value).apply()

    /** Whether someone has signed in, though maybe not joined this device to their account yet. */
    val hasSession: Boolean get() = session.isActive

    init {
        scope.launch { refreshAccount() }
    }

    /** Starts syncing in the background. Call once the local catalog has been set up. */
    @OptIn(FlowPreview::class)
    fun start() {
        if (started) return
        started = true
        scope.launch {
            requestSync()
            for (request in requests) syncNow()
        }
        scope.launch {
            database.invalidationTrackerFlow(
                "collection_entries", "card_lists", "card_list_cards", "precon_decks", "tcg_sets", "tcg_cards"
            )
                .debounce(2_000) // wait for a burst of taps to finish
                .collect { if (signedIn && hasLocalChanges()) requestSync() }
        }
    }

    fun requestSync() {
        requests.trySend(Unit)
    }

    /** Joins this device to the account of whoever has just signed in. */
    suspend fun join(): Result<Unit> = userResult {
        val user = api.me(session.token() ?: throw SyncException("Signing in did not work. Please try again."))
        mutex.withLock {
            val owner = dao.getState()
            if (owner != null && owner.userId != user.id) {
                session.end()
                throw SyncException(
                    "You signed in as ${user.username}, but this device still holds ${owner.username}'s collection. " +
                        "Sign in as ${owner.username}, or remove it from this device first."
                )
            }
            dao.setState(owner?.copy(username = user.username) ?: SyncStateEntity(userId = user.id, username = user.username, rev = 0))
            signedIn = true
        }
        refreshAccount()
        requestSync()
    }

    /** Call after the user could change their account: it may have another name now, or be signed out. */
    suspend fun accountChanged(): Result<Unit> = userResult {
        if (!signedIn) return@userResult
        val token = session.token(fresh = true) ?: return@userResult endSession()
        val user = api.me(token)
        mutex.withLock {
            dao.getState()?.takeIf { it.userId == user.id }?.let { dao.setState(it.copy(username = user.username)) }
        }
        refreshAccount()
    }

    /**
     * Uploads the last changes, then removes the collection from this device. Fails without
     * removing anything if the upload fails, unless [discardUnsaved] is set.
     */
    suspend fun signOut(discardUnsaved: Boolean = false): Result<Unit> = userResult {
        if (!discardUnsaved) {
            syncNow().getOrThrow()
            if (!signedIn) throw SyncException("Your session has ended, so the latest changes could not be saved.")
        }
        mutex.withLock { clearDevice() }
        leave()
    }

    /** Deletes the account with everything in it, and the collection on this device. */
    suspend fun deleteAccount(): Result<Unit> = userResult {
        // Under the lock, so that no sync is under way that would store things again.
        mutex.withLock {
            api.deleteAccount(session.token(fresh = true) ?: throw SyncException("Sign in again first."))
            clearDevice()
        }
        leave()
    }

    private suspend fun leave() {
        session.end()
        _status.value = SyncStatus()
        refreshAccount()
    }

    private suspend fun clearDevice() {
        signedIn = false
        database.withTransaction {
            for (deck in dao.getCustomPrecons()) {
                database.tcgDao().deleteCustomDeck(deck.id, CustomPrecon.setIdFor(deck.game, deck.id))
            }
            dao.clearCollection()
            dao.clearLists()
            dao.clearListCards()
            dao.clearSetFavorites()
            dao.clearCardFavorites()
            dao.clearPreconMarks()
            dao.clearLastImport()
            dao.clearSentChanges()
            dao.clearSyncItems()
            dao.clearState()
        }
    }

    /** Makes a request in the user's name. */
    suspend fun <T> asUser(request: suspend (token: String) -> T): Result<T> = withToken {
        request(it ?: throw SyncException("Sign in first."))
    }

    /** Makes a request about the collection: what changed on this device goes ahead of it, and what it changed comes here. */
    suspend fun <T> changeCollection(request: suspend (token: String) -> T): Result<T> {
        syncNow().onFailure { return Result.failure(it) }
        return asUser(request).also { if (it.isSuccess) syncNow() }
    }

    /** Makes a request that also works signed out. */
    suspend fun <T> withToken(request: suspend (token: String?) -> T): Result<T> {
        val result = userResult { request(currentToken()) }
        if (signedIn && (result.exceptionOrNull() as? ApiException)?.status == 401) endSession()
        return result
    }

    private suspend fun currentToken(): String? {
        if (!signedIn) return null
        return session.token() ?: null.also { endSession() }
    }

    /** The collection stays on this device; the user has to sign in again to keep syncing it. */
    private suspend fun endSession() {
        signedIn = false
        refreshAccount()
    }

    /** Runs one full sync; does nothing when signed out. */
    suspend fun syncNow(): Result<Unit> {
        if (!signedIn) return Result.success(Unit)
        _status.value = _status.value.copy(isSyncing = true)
        val result = userResult { mutex.withLock { if (signedIn) exchange() } }
        _status.value = result.fold(
            onSuccess = { SyncStatus(lastSyncedAt = System.currentTimeMillis()) },
            onFailure = { _status.value.copy(isSyncing = false, error = it.message) }
        )
        refreshAccount()
        // Another device may have added cards from sets this one has never opened.
        if (result.isSuccess) repository.loadMissingCards(dao.getMissingCardIds())
        return result.map { }
    }

    private suspend fun exchange() {
        val joinedRev = dao.getState()?.rev ?: return
        // The last answer may not have come: the server might have these changes, or not.
        val unanswered = dao.getSentChanges()
        if (unanswered.isNotEmpty()) {
            val changes = unanswered.mapNotNull { sent -> SyncKind.of(sent.kind)?.let { SyncKey(it, sent.key) to sent.data } }.toMap()
            exchangeOnce(changes, unanswered.first().batch)
        }
        applyWaitingItems()
        // On joining an account, look at what it already has before uploading anything.
        if (joinedRev == 0) takeSnapshot()
        do {
            // Looked up each time, as an answer can change what is here.
            val changes = localChanges()
            exchangeOnce(changes.entries.take(BATCH_SIZE).associate { it.key to it.value }, UUID.randomUUID().toString())
        } while (changes.size > BATCH_SIZE)
    }

    /**
     * Fetches all the account has. Usually this device is new to it; after an update that
     * understands more of the account, it also knows what it had synced before.
     */
    private suspend fun takeSnapshot() {
        val state = dao.getState() ?: return
        val response = callSync(SyncRequest(0, emptyList()))
        database.withTransaction {
            val edited = localChanges()
            val synced = syncedItems()
            val local = readLocal()
            val items = response.items.inApplyOrder()
            for ((key, item) in items) {
                val remote = SyncItems.canonical(key.kind, item)
                val mine = local[key]
                val applied = when {
                    key !in edited || remote == null -> writeLocal(key, remote)
                    key in synced -> keepEdit(key, remote, synced[key]?.data, mine)
                    mine == null -> true
                    else -> writeLocal(key, SyncItems.merge(key.kind, mine, remote))
                }
                remember(key, remote, applied)
            }
            // Removed elsewhere, unless it was changed here since.
            for (key in synced.keys - items.map { it.first }.toSet()) {
                if (key in edited) keepEdit(key, null, synced[key]?.data, local[key]) else writeLocal(key, null)
                remember(key, null, applied = true)
            }
            dao.setState(state.copy(rev = response.rev))
        }
    }

    /** Puts what was changed here since [base], into [mine], on top of what the account has. The next upload says so. */
    private suspend fun keepEdit(key: SyncKey, remote: String?, base: String?, mine: String?): Boolean {
        val kept = SyncItems.rebase(key.kind, current = remote, base = base, data = mine)
        if (kept != mine) writeLocal(key, kept)
        return true
    }

    private suspend fun callSync(request: SyncRequest) = try {
        api.sync(currentToken() ?: throw SyncException("Your session has ended. Please sign in again."), request)
    } catch (e: ApiException) {
        if (e.status == 401) endSession()
        // Refused for what is in it, so nothing of it was stored: the next sync starts from what is here by then.
        else if (e.status in 400..499 && e.status !in listOf(408, 429)) dao.clearSentChanges()
        throw e
    }

    /** Sends [changes] and takes over what is new in the account, on top of which stays what is changed here meanwhile. */
    private suspend fun exchangeOnce(changes: Map<SyncKey, String?>, batch: String) {
        val state = dao.getState() ?: return
        val base = syncedItems()
        if (changes.isNotEmpty()) {
            dao.insertSentChanges(changes.map { (key, data) -> SentChangeEntity(key.kind.wireName, key.key, data, batch) })
        }
        val sent = changes.map { (key, data) -> SyncItems.toApi(key, data, base[key]?.data) }
        val response = callSync(SyncRequest(state.rev, sent, batch.takeIf { changes.isNotEmpty() }))
        database.withTransaction {
            for ((key, data) in changes) remember(key, data, applied = true)
            val edited = localChanges()
            val known = syncedItems()
            val local = readLocal()
            for ((key, item) in response.items.inApplyOrder()) {
                val remote = SyncItems.canonical(key.kind, item)
                val applied = if (key in edited) keepEdit(key, remote, known[key]?.data, local[key]) else writeLocal(key, remote)
                remember(key, remote, applied)
            }
            dao.setState(state.copy(rev = response.rev))
            dao.clearSentChanges()
        }
    }

    private fun List<ApiItem>.inApplyOrder(): List<Pair<SyncKey, ApiItem>> =
        // Kinds added by a newer version of the app are left for that version to handle.
        mapNotNull { item -> SyncKind.of(item.kind)?.let { SyncKey(it, item.key) to item } }
            .sortedBy { (key, _) -> key.kind.ordinal }

    private suspend fun remember(key: SyncKey, data: String?, applied: Boolean) {
        if (data == null) {
            dao.deleteSyncItem(key.kind.wireName, key.key)
        } else {
            dao.upsertSyncItems(listOf(SyncItemEntity(key.kind.wireName, key.key, data, applied)))
        }
    }

    /** Applies items that arrived before the set, card or deck they mark was in the catalog. */
    private suspend fun applyWaitingItems() = database.withTransaction {
        for ((key, item) in syncedItems()) {
            if (!item.applied && writeLocal(key, item.data)) remember(key, item.data, applied = true)
        }
    }

    private suspend fun hasLocalChanges() = mutex.withLock { dao.getState() != null && localChanges().isNotEmpty() }

    private suspend fun localChanges(): Map<SyncKey, String?> = database.withTransaction {
        val local = readLocal()
        val synced = syncedItems()
        // An item whose catalog row has gone waits for the row to return, like one that never had it.
        val orphaned = synced.filter { (key, item) -> key !in local && item.applied && !targetExists(key) }
        dao.upsertSyncItems(orphaned.values.map { it.copy(applied = false) })
        SyncItems.localChanges(local, synced) { it !in orphaned }
    }

    private suspend fun syncedItems(): Map<SyncKey, SyncItemEntity> =
        dao.getSyncItems().mapNotNull { item ->
            SyncKind.of(item.kind)?.let { SyncKey(it, item.key) to item }
        }.toMap()

    /** Everything the user owns or marked on this device, in canonical form. */
    private suspend fun readLocal(): Map<SyncKey, String> = buildMap {
        fun add(kind: SyncKind, key: String, data: Any) = put(SyncKey(kind, key), SyncItems.encode(kind, data))
        for (e in dao.getCollection()) add(SyncKind.COLLECTION, e.cardId, e.toData())
        for (l in dao.getLists()) add(SyncKind.CARD_LIST, l.id, l.toData())
        for (c in dao.getListCards()) {
            add(SyncKind.LIST_CARD, SyncItems.listCardKey(c.listId, c.foil, c.entryKey), c.toData())
        }
        for (id in dao.getFavoriteSets()) add(SyncKind.FAVORITE_SET, id, FlagData())
        for (id in dao.getFavoritePrecons()) add(SyncKind.FAVORITE_PRECON, id, FlagData())
        for (id in dao.getFavoriteCards()) add(SyncKind.FAVORITE_CARD, id, FlagData())
        for (deck in dao.getOwnedPrecons()) add(SyncKind.PRECON_OWNED, deck.id, OwnedData(deck.ownedCount))
        for (deck in dao.getCustomPrecons()) add(SyncKind.CUSTOM_PRECON, deck.id, repository.readCustomPrecon(deck))
    }

    /** Stores one item ([data] null removes it). False if its set, card or deck is not here yet. */
    private suspend fun writeLocal(key: SyncKey, data: String?): Boolean {
        val id = key.key
        return when (key.kind) {
            SyncKind.COLLECTION -> {
                if (data == null) {
                    database.tcgDao().deleteCollectionEntry(id)
                } else {
                    val d = SyncItems.decode<CollectionData>(key.kind, data)
                    database.tcgDao().upsertCollectionEntry(
                        CollectionEntryEntity(id, d.quantity, d.foilQuantity, d.updatedAt)
                    )
                }
                true
            }
            SyncKind.CARD_LIST -> {
                // The cards on it are items of their own.
                if (data == null) database.tcgDao().deleteListOnly(id)
                else database.tcgDao().upsertList(SyncItems.decode<CardListData>(key.kind, data).toEntity(id))
                true
            }
            SyncKind.LIST_CARD -> {
                if (data == null) {
                    val (listId, foil, entryKey) = id.split('|', limit = 3)
                    database.tcgDao().deleteListCard(listId, entryKey, foil.toBoolean())
                } else {
                    database.tcgDao().upsertListCard(SyncItems.decode<ListCardData>(key.kind, data).toEntity())
                }
                true
            }
            SyncKind.CUSTOM_PRECON -> {
                if (data == null) {
                    database.tcgDao().getPreconById(id)?.let {
                        database.tcgDao().deleteCustomDeck(id, CustomPrecon.setIdFor(it.game, id))
                    }
                } else {
                    repository.saveCustomPrecon(id, SyncItems.decode(key.kind, data))
                }
                true
            }
            SyncKind.FAVORITE_SET -> dao.setSetFavorite(id, data != null) > 0
            SyncKind.FAVORITE_PRECON -> dao.setPreconFavorite(id, data != null) > 0
            SyncKind.FAVORITE_CARD -> dao.setCardFavorite(id, data != null) > 0
            SyncKind.PRECON_OWNED ->
                dao.setPreconOwnedCount(id, data?.let { SyncItems.decode<OwnedData>(key.kind, it).count } ?: 0) > 0
        }
    }

    /**
     * Whether the catalog row that carries this mark is here; other kinds have rows of their own. Decks
     * that were typed in are only missing when the user deleted them.
     */
    private suspend fun targetExists(key: SyncKey): Boolean = when (key.kind) {
        SyncKind.COLLECTION, SyncKind.CARD_LIST, SyncKind.LIST_CARD, SyncKind.CUSTOM_PRECON -> true
        SyncKind.FAVORITE_SET -> dao.hasSet(key.key)
        SyncKind.FAVORITE_CARD -> key.key.startsWith("custom:") || dao.hasCard(key.key)
        SyncKind.FAVORITE_PRECON, SyncKind.PRECON_OWNED -> key.key.startsWith(CustomPrecon.PRECON_PREFIX) || dao.hasPrecon(key.key)
    }

    private suspend fun refreshAccount() {
        val owner = dao.getState()
        _account.value = when {
            owner == null -> AccountState.SignedOut
            !signedIn -> AccountState.SignInAgain(owner.username)
            else -> AccountState.SignedIn(owner.username)
        }
    }

    /** Runs [block], turning failures into messages fit to show. Cancellation passes through. */
    private suspend fun <T> userResult(block: suspend () -> T): Result<T> = try {
        Result.success(block())
    } catch (e: ApiException) {
        Result.failure(e)
    } catch (e: SyncException) {
        Result.failure(e)
    } catch (e: IOException) {
        Result.failure(SyncException("Could not reach the server. Check your connection.", e))
    } catch (e: SerializationException) {
        Log.e("SyncManager", "Unreadable server response", e)
        Result.failure(SyncException("The server sent something unexpected. Try updating the app.", e))
    }

    private companion object {
        const val KEY_SIGNED_IN = "signed_in"
        const val BATCH_SIZE = 2_000
    }
}
