package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.cardCount
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.Binder
import com.banishd.app.data.remote.BinderKind
import com.banishd.app.data.remote.BulkAction
import com.banishd.app.data.remote.CopyDetails
import com.banishd.app.data.remote.CopyGroup
import com.banishd.app.data.repository.TcgRepository
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.UUID

/**
 * What the user's copies are like and in which binder, and changes of many cards at once. The server
 * keeps all of it, next to the number of copies that is also on this device, so it takes an account.
 */
class CopiesViewModel(
    private val repository: TcgRepository,
    private val syncManager: SyncManager,
    private val api: ApiClient
) : ViewModel() {
    private val _copies = MutableStateFlow<Pair<String, Load<List<CopyGroup>>>?>(null)

    /** The copies of the card that was opened last, with its id. */
    val copies: StateFlow<Pair<String, Load<List<CopyGroup>>>?> = _copies.asStateFlow()
    private var copiesJob: Job? = null

    private val _unusual = MutableStateFlow<Map<String, List<CopyGroup>>>(emptyMap())

    /** All copies of the cards that have some out of the ordinary, by card id. */
    val unusual: StateFlow<Map<String, List<CopyGroup>>> = _unusual.asStateFlow()

    private val _binders = MutableStateFlow<Pair<TcgGame, Load<List<Binder>>>?>(null)

    /** With what is in them of one game. */
    val binders: StateFlow<Pair<TcgGame, Load<List<Binder>>>?> = _binders.asStateFlow()
    private var placesJob: Job? = null

    private val _isBusy = MutableStateFlow(false)
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    private val _lastEdit = MutableStateFlow<String?>(null)

    /** What was last done to many cards, while it can be undone. */
    val lastEdit: StateFlow<String?> = _lastEdit.asStateFlow()

    init {
        viewModelScope.launch {
            syncManager.account.collect {
                if (it is AccountState.SignedOut) {
                    copiesJob?.cancel()
                    placesJob?.cancel()
                    _copies.value = null
                    _unusual.value = emptyMap()
                    _binders.value = null
                    _lastEdit.value = null
                }
            }
        }
    }

    /** What was known of the same card stays until there is something newer. */
    fun loadCopies(cardId: String) {
        copiesJob?.cancel()
        if (_copies.value?.first != cardId) _copies.value = cardId to Load.Loading
        copiesJob = viewModelScope.launch {
            _copies.value = cardId to syncManager.asUser { api.fetchCopies(it, cardId) }.toLoad()
        }
    }

    /** Loads the binders, and which cards have copies out of the ordinary. */
    fun loadPlaces(game: TcgGame) {
        placesJob?.cancel()
        if (_binders.value?.first != game) _binders.value = game to Load.Loading
        placesJob = viewModelScope.launch {
            launch { syncManager.asUser { api.fetchUnusualCopies(it) }.onSuccess { _unusual.value = it } }
            val loaded = syncManager.asUser { api.fetchBinders(it, game) }.toLoad()
            if (loaded is Load.Ready || _binders.value?.second !is Load.Ready) _binders.value = game to loaded
        }
    }

    /** The cards of [game] the user has, each version by itself. */
    fun owned(game: TcgGame): Flow<List<CardWithCollection>> = repository.observeOwnedCards(game, "")

    fun addCopies(cardId: String, copies: CopyDetails, count: Int, tell: (String) -> Unit) =
        change(tell) { api.changeCopies(it, cardId, copies, count) }

    fun removeCopies(cardId: String, group: CopyGroup, tell: (String) -> Unit) =
        change(tell) { api.changeCopies(it, cardId, group.details, -group.quantity) }

    fun moveCopies(cardId: String, from: CopyDetails, to: CopyDetails, count: Int, tell: (String) -> Unit) =
        change(tell) { api.moveCopies(it, cardId, from, to, count) }

    /** Takes all of a card out of a binder. */
    fun takeOut(card: CardWithCollection, inside: List<CopyGroup>, tell: (String) -> Unit) = change(tell) { token ->
        for (group in inside) api.moveCopies(token, card.card.id, group.details, group.details.copy(binderId = null), group.quantity)
    }

    /** Does the same to all copies of [cardIds]; [done] says what that was. */
    fun editMany(cardIds: List<String>, action: BulkAction, done: String, tell: (String) -> Unit, onDone: () -> Unit) =
        change(tell, onDone = {
            _lastEdit.value = done
            onDone()
        }) { api.editMany(it, cardIds, action) }

    fun undoEdit(tell: (String) -> Unit) = change(tell, onDone = {
        _lastEdit.value = null
        tell("Undone.")
    }) { api.undoEditMany(it) }

    fun forgetEdit() {
        _lastEdit.value = null
    }

    /** Makes a binder, or changes the one with this [id]. */
    fun saveBinder(id: String?, name: String, kind: BinderKind, tell: (String) -> Unit, onDone: () -> Unit) = change(tell, onDone) {
        if (id == null) api.addBinder(it, UUID.randomUUID().toString(), name.trim(), kind)
        else api.changeBinder(it, id, name.trim(), kind)
    }

    fun deleteBinder(id: String, tell: (String) -> Unit, onDone: () -> Unit) = change(tell, onDone) { api.deleteBinder(it, id) }

    /** Puts what is missing of a set on the want list with this id, or on a new one. */
    fun wantMissing(setId: String, listId: String?, unique: Boolean, tell: (String) -> Unit) {
        var added = 0
        change(tell, onDone = {
            tell(if (added > 0) "Put ${cardCount(added)} on a want list." else "All missing cards are on that list already.")
        }) { added = api.wantMissing(it, setId, listId ?: UUID.randomUUID().toString(), unique) }
    }

    private fun change(tell: (String) -> Unit, onDone: () -> Unit = {}, request: suspend (token: String) -> Unit) {
        if (_isBusy.value) return
        _isBusy.value = true
        viewModelScope.launch {
            val result = syncManager.changeCollection(request)
            _isBusy.value = false
            _copies.value?.let { loadCopies(it.first) }
            _binders.value?.let { loadPlaces(it.first) }
            result.onSuccess { onDone() }.onFailure { tell(it.message ?: OFFLINE) }
        }
    }

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = CopiesViewModel(app.repository, app.syncManager, app.api) as T
    }
}
