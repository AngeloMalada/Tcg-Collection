package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.Friend
import com.banishd.app.data.remote.Friends
import com.banishd.app.data.remote.PublicPage
import com.banishd.app.data.remote.Trade
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** People found by their username; [found] is null while they are looked for. */
data class PeopleSearch(val query: String = "", val found: List<String>? = null, val error: String? = null)

/** The friend that is open, and what could be traded in a game. */
data class OpenFriend(val name: String, val game: TcgGame, val page: Load<Pair<Friend, Trade>> = Load.Loading)

class FriendsViewModel(private val syncManager: SyncManager, private val api: ApiClient) : ViewModel() {
    private val _friends = MutableStateFlow<Load<Friends>>(Load.Loading)
    val friends: StateFlow<Load<Friends>> = _friends.asStateFlow()

    private val _search = MutableStateFlow(PeopleSearch())
    val search: StateFlow<PeopleSearch> = _search.asStateFlow()
    private var searchJob: Job? = null

    private val _open = MutableStateFlow<OpenFriend?>(null)
    val open: StateFlow<OpenFriend?> = _open.asStateFlow()
    private var openJob: Job? = null

    private val _isBusy = MutableStateFlow(false)
    /** While a request is answered or sent. */
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    private val _page = MutableStateFlow<Load<PublicPage>>(Load.Loading)
    /** The user's page on the web. */
    val page: StateFlow<Load<PublicPage>> = _page.asStateFlow()

    init {
        viewModelScope.launch {
            syncManager.account.collect {
                if (it is AccountState.SignedOut) {
                    searchJob?.cancel()
                    openJob?.cancel()
                    _friends.value = Load.Loading
                    _search.value = PeopleSearch()
                    _open.value = null
                    _page.value = Load.Loading
                }
            }
        }
    }

    fun loadPage() {
        viewModelScope.launch {
            val loaded = syncManager.asUser { api.fetchPublicPage(it) }.toLoad()
            if (loaded is Load.Ready || _page.value !is Load.Ready) _page.value = loaded
        }
    }

    fun savePage(page: PublicPage, tell: (String) -> Unit) = change(tell) {
        syncManager.asUser { api.setPublicPage(it, page) }.getOrThrow()
        _page.value = Load.Ready(page)
        tell(if (page.isPublic) "Saved. Your page is public." else "Saved. Your page is off.")
    }

    fun refresh() {
        if (syncManager.account.value !is AccountState.SignedIn) return
        viewModelScope.launch { load() }
    }

    private suspend fun load() {
        syncManager.asUser { api.friends(it) }
            .onSuccess { _friends.value = Load.Ready(it) }
            .onFailure { if (_friends.value !is Load.Ready) _friends.value = Load.Failed(it.message ?: OFFLINE) }
    }

    fun search(query: String) {
        searchJob?.cancel()
        _search.value = PeopleSearch(query, _search.value.found.takeIf { query.isNotBlank() })
        if (query.isBlank()) return
        searchJob = viewModelScope.launch {
            delay(300)
            val result = syncManager.asUser { api.findPeople(it, query.trim()) }
            _search.value = PeopleSearch(query, result.getOrNull(), result.exceptionOrNull()?.let { it.message ?: OFFLINE })
        }
    }

    /** Asks [name] to be a friend, or accepts their request. */
    fun add(name: String, tell: (String) -> Unit) = change(tell) {
        val isAnswer = (friends.value as? Load.Ready)?.value?.received?.contains(name) == true
        syncManager.asUser { api.addFriend(it, name) }.getOrThrow()
        tell(if (isAnswer) "You and $name are friends now." else "$name can now accept your request.")
    }

    /** Ends a friendship, declines a request or takes one back. */
    fun remove(name: String, tell: (String) -> Unit, onDone: () -> Unit = {}) = change(tell) {
        syncManager.asUser { api.removeFriend(it, name) }.getOrThrow()
        onDone()
    }

    /** From then on neither can write to, ask or find the other. */
    fun block(name: String, tell: (String) -> Unit, onDone: () -> Unit) = change(tell) {
        syncManager.asUser { api.block(it, name) }.getOrThrow()
        tell("$name is blocked.")
        onDone()
    }

    fun unblock(name: String, tell: (String) -> Unit) = change(tell) {
        syncManager.asUser { api.unblock(it, name) }.getOrThrow()
    }

    /** Tells us what is wrong with [name], and [blocks] them if wanted. */
    fun report(name: String, reason: String, blocks: Boolean, tell: (String) -> Unit, onDone: () -> Unit) = change(tell) {
        syncManager.asUser { api.report(it, name, reason) }.getOrThrow()
        if (blocks) syncManager.asUser { api.block(it, name) }.getOrThrow()
        tell("Thank you. We will look into it.")
        onDone()
    }

    private fun change(tell: (String) -> Unit, request: suspend () -> Unit) {
        if (_isBusy.value) return
        _isBusy.value = true
        viewModelScope.launch {
            try {
                request()
                load()
            } catch (e: java.io.IOException) {
                tell(e.message ?: OFFLINE)
            } finally {
                _isBusy.value = false
            }
        }
    }

    fun openFriend(name: String, game: TcgGame) {
        openJob?.cancel()
        _open.value = OpenFriend(name, game)
        openJob = viewModelScope.launch {
            syncManager.syncNow() // the server compares with what it knows
            val page = syncManager.asUser { token ->
                val friend = async { api.friend(token, name) }
                val trade = async { api.trade(token, name, game) }
                friend.await() to trade.await()
            }
            _open.value = OpenFriend(name, game, page.fold({ Load.Ready(it) }, { Load.Failed(it.message ?: OFFLINE) }))
        }
    }

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = FriendsViewModel(app.syncManager, app.api) as T
    }
}
