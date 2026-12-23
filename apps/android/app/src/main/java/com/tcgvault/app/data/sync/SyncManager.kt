package com.tcgvault.app.data.sync

import android.content.SharedPreferences
import android.util.Log
import androidx.room.invalidationTrackerFlow
import androidx.room.withTransaction
import com.tcgvault.app.data.local.TcgDatabase
import com.tcgvault.app.data.local.entity.CollectionEntryEntity
import com.tcgvault.app.data.local.entity.SyncItemEntity
import com.tcgvault.app.data.local.entity.SyncStateEntity
import com.tcgvault.app.data.model.CustomPrecon
import com.tcgvault.app.data.remote.AccountApi
import com.tcgvault.app.data.remote.ApiException
import com.tcgvault.app.data.remote.ApiItem
import com.tcgvault.app.data.remote.ApiSession
import com.tcgvault.app.data.remote.SyncRequest
import com.tcgvault.app.data.repository.TcgRepository
import com.tcgvault.app.data.sync.SyncItems.toData
import com.tcgvault.app.data.sync.SyncItems.toEntity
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
    /** Holds only the session token. Excluded from device backups. */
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

    private var token: String?
        get() = prefs.getString(KEY_TOKEN, null)
        set(value) = prefs.edit().putString(KEY_TOKEN, value).apply()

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
                .collect { if (token != null && hasLocalChanges()) requestSync() }
        }
    }

    fun requestSync() {
        requests.trySend(Unit)
    }

    suspend fun signIn(username: String, password: String): Result<Unit> =
        join { api.login(username.trim(), password) }

    suspend fun register(username: String, password: String): Result<Unit> =
        join { api.register(username.trim(), password) }

    private suspend fun join(authenticate: suspend () -> ApiSession): Result<Unit> = userResult {
        val session = authenticate()
        mutex.withLock {
            val owner = dao.getState()
            if (owner != null && owner.userId != session.user.id) {
                runCatching { api.logout(session.token) }
                throw SyncException(
                    "This device still holds ${owner.username}'s collection. Sign in as ${owner.username}, " +
                        "or remove it from this device first."
                )
            }
            if (owner == null) dao.setState(SyncStateEntity(userId = session.user.id, username = session.user.username, rev = 0))
            token = session.token
        }
        refreshAccount()
        requestSync()
    }

    /**
     * Uploads the last changes, then removes the collection from this device. Fails without
     * removing anything if the upload fails, unless [discardUnsaved] is set.
     */
    suspend fun signOut(discardUnsaved: Boolean = false): Result<Unit> = userResult {
        val current = token
        if (!discardUnsaved) {
            syncNow().getOrThrow()
            if (token == null) throw SyncException("Your session has ended, so the latest changes could not be saved.")
        }
        mutex.withLock {
            token = null
            database.withTransaction {
                for (deck in dao.getCustomPrecons()) {
                    dao.deleteCustomPrecon(deck.id, CustomPrecon.setIdFor(deck.game, deck.id))
                }
                dao.clearCollection()
                dao.clearLists()
                dao.clearListCards()
                dao.clearSetFavorites()
                dao.clearCardFavorites()
                dao.clearPreconMarks()
                dao.clearSyncItems()
                dao.clearState()
            }
        }
        if (current != null) runCatching { api.logout(current) }
        _status.value = SyncStatus()
        refreshAccount()
    }

    /** Makes a request in the user's name. */
    suspend fun <T> asUser(request: suspend (token: String) -> T): Result<T> = withToken {
        request(it ?: throw SyncException("Sign in first."))
    }

    /** Makes a request that also works signed out. */
    suspend fun <T> withToken(request: suspend (token: String?) -> T): Result<T> {
        val current = token
        val result = userResult { request(current) }
        if (current != null && current == token && (result.exceptionOrNull() as? ApiException)?.status == 401) {
            token = null
            refreshAccount()
        }
        return result
    }

    /** Runs one full sync; does nothing when signed out. */
    suspend fun syncNow(): Result<Unit> {
        if (token == null) return Result.success(Unit)
        _status.value = _status.value.copy(isSyncing = true)
        val result = userResult { mutex.withLock { token?.let { exchange(it) } } }
        _status.value = result.fold(
            onSuccess = { SyncStatus(lastSyncedAt = System.currentTimeMillis()) },
            onFailure = { _status.value.copy(isSyncing = false, error = it.message) }
        )
        refreshAccount()
        // Another device may have added cards from sets this one has never opened.
        if (result.isSuccess) repository.loadMissingCards(dao.getMissingCardIds())
        return result.map { }
    }

    private suspend fun exchange(token: String) {
        val joinedRev = dao.getState()?.rev ?: return
        applyWaitingItems()
        // On joining an account, look at what it already has before uploading anything.
        if (joinedRev == 0) takeSnapshot(token)
        var changes = localChanges()
        do {
            val batch = changes.entries.take(BATCH_SIZE).associate { it.key to it.value }
            exchangeOnce(token, batch)
            changes = changes - batch.keys
        } while (changes.isNotEmpty())
    }

    /**
     * Fetches all the account has. Usually this device is new to it; after an update that
     * understands more of the account, it also knows what it had synced before.
     */
    private suspend fun takeSnapshot(token: String) {
        val state = dao.getState() ?: return
        val response = callSync(token, SyncRequest(0, emptyList()))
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
                    key in synced || mine == null -> true // changed or removed here: the upload that follows says so
                    else -> writeLocal(key, SyncItems.merge(key.kind, mine, remote))
                }
                remember(key, remote, applied)
            }
            // Removed elsewhere, unless it was changed here since.
            for (key in synced.keys - items.map { it.first }.toSet()) {
                if (local[key] == null || key !in edited) writeLocal(key, null)
                remember(key, null, applied = true)
            }
            dao.setState(state.copy(rev = response.rev))
        }
    }

    private suspend fun callSync(token: String, request: SyncRequest) = try {
        api.sync(token, request)
    } catch (e: ApiException) {
        if (e.status == 401) this.token = null
        throw e
    }

    private suspend fun exchangeOnce(token: String, changes: Map<SyncKey, String?>) {
        val state = dao.getState() ?: return
        val before = readLocal()
        val response =
            callSync(token, SyncRequest(state.rev, changes.map { (key, data) -> SyncItems.toApi(key, data) }))
        database.withTransaction {
            for ((key, data) in changes) remember(key, data, applied = true)
            val now = readLocal()
            for ((key, item) in response.items.inApplyOrder()) {
                val remote = SyncItems.canonical(key.kind, item)
                // Edited here while the request was under way: keep it, the next sync uploads it.
                val applied = now[key] != before[key] || writeLocal(key, remote)
                remember(key, remote, applied)
            }
            dao.setState(state.copy(rev = response.rev))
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
                        dao.deleteCustomPrecon(id, CustomPrecon.setIdFor(it.game, id))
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

    /** Whether the catalog row that carries this mark is here; other kinds have rows of their own. */
    private suspend fun targetExists(key: SyncKey): Boolean = when (key.kind) {
        SyncKind.COLLECTION, SyncKind.CARD_LIST, SyncKind.LIST_CARD, SyncKind.CUSTOM_PRECON -> true
        SyncKind.FAVORITE_SET -> dao.hasSet(key.key)
        SyncKind.FAVORITE_CARD -> dao.hasCard(key.key)
        SyncKind.FAVORITE_PRECON, SyncKind.PRECON_OWNED -> dao.hasPrecon(key.key)
    }

    private suspend fun refreshAccount() {
        val owner = dao.getState()
        _account.value = when {
            owner == null -> AccountState.SignedOut
            token == null -> AccountState.SignInAgain(owner.username)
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
        const val KEY_TOKEN = "token"
        const val BATCH_SIZE = 2_000
    }
}
