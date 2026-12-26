package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.BuiltDeck
import com.banishd.app.data.remote.DeckCard
import com.banishd.app.data.remote.DeckOverview
import com.banishd.app.data.remote.DeckSection
import com.banishd.app.data.remote.DeckSettings
import com.banishd.app.data.repository.CardSearch
import com.banishd.app.data.repository.TcgRepository
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID

/** Looking up cards to put in a deck. */
data class DeckCardSearch(val query: String = "", val result: CardSearch = CardSearch())

/** The decks that users build. They are on the server, which knows the rules and what every card costs. */
class DecksViewModel(
    private val repository: TcgRepository,
    private val syncManager: SyncManager,
    private val api: ApiClient
) : ViewModel() {
    private val _decks = MutableStateFlow<Pair<TcgGame, Load<DeckOverview>>?>(null)
    val decks: StateFlow<Pair<TcgGame, Load<DeckOverview>>?> = _decks.asStateFlow()
    private var decksJob: Job? = null

    private val _open = MutableStateFlow<Pair<String, Load<BuiltDeck>>?>(null)

    /** The deck that was opened last, with its id. */
    val open: StateFlow<Pair<String, Load<BuiltDeck>>?> = _open.asStateFlow()
    private var openJob: Job? = null

    private val _isBusy = MutableStateFlow(false)
    /** While a deck is made, changed or deleted. */
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    private val _search = MutableStateFlow(DeckCardSearch())
    val search: StateFlow<DeckCardSearch> = _search.asStateFlow()
    private var searchJob: Job? = null

    /** Changes of cards go to the server one after the other. */
    private val turn = Mutex()
    private var unsaved = 0

    init {
        viewModelScope.launch {
            syncManager.account.collect {
                if (it is AccountState.SignedOut) {
                    decksJob?.cancel()
                    openJob?.cancel()
                    _decks.value = null
                    _open.value = null
                }
            }
        }
    }

    /** What was known stays until there is something newer. */
    fun load(game: TcgGame) {
        decksJob?.cancel()
        if (_decks.value?.first != game || _decks.value?.second is Load.Failed) _decks.value = game to Load.Loading
        decksJob = viewModelScope.launch {
            val loaded = syncManager.asUser { api.fetchDecks(it, game) }.toLoad()
            if (loaded is Load.Ready || _decks.value?.second !is Load.Ready) _decks.value = game to loaded
        }
    }

    fun openDeck(id: String) {
        openJob?.cancel()
        if (_open.value?.first != id || _open.value?.second is Load.Failed) _open.value = id to Load.Loading
        openJob = viewModelScope.launch {
            val loaded = syncManager.asUser { api.fetchDeck(it, id) }.toLoad()
            // Not over changes that the server had not heard of yet.
            if (unsaved == 0 && (loaded is Load.Ready || _open.value?.second !is Load.Ready)) _open.value = id to loaded
        }
    }

    /** Makes a deck: empty, from a decklist, or from another deck. */
    fun create(
        game: TcgGame,
        settings: DeckSettings,
        text: String? = null,
        copyOf: String? = null,
        tell: (String) -> Unit,
        onCreated: (id: String) -> Unit
    ) {
        val id = UUID.randomUUID().toString()
        change(tell, { onCreated(id) }) { token ->
            val unknown = api.addDeck(token, id, game, settings, text, copyOf)
            if (unknown.isNotEmpty()) {
                val more = if (unknown.size > 3) " and ${unknown.size - 3} more" else ""
                tell("Left out, as no card is called that: ${unknown.take(3).joinToString()}$more.")
            }
        }
    }

    fun save(id: String, settings: DeckSettings, tell: (String) -> Unit, onDone: () -> Unit) =
        change(tell, { openDeck(id); onDone() }) { api.changeDeck(it, id, settings) }

    fun delete(id: String, tell: (String) -> Unit, onDone: () -> Unit) = change(tell, onDone) { api.deleteDeck(it, id) }

    private fun change(tell: (String) -> Unit, onDone: () -> Unit, request: suspend (token: String) -> Unit) {
        if (_isBusy.value) return
        _isBusy.value = true
        viewModelScope.launch {
            val result = syncManager.asUser(request)
            _isBusy.value = false
            result.onSuccess { onDone() }.onFailure { tell(it.message ?: OFFLINE) }
        }
    }

    /** Adds copies of a card to the open deck or takes some away; without a [section], where it belongs. */
    fun changeCard(section: DeckSection?, name: String, delta: Int, tell: (String) -> Unit) {
        val deck = current ?: return
        if (section != null) _open.value = deck.id to Load.Ready(deck.with(section, name, delta))
        changeCards(deck.id, tell) { api.changeDeckCard(it, deck.id, section, name, delta) }
    }

    /** Moves all copies of a card to another part of the deck. */
    fun moveCard(card: DeckCard, to: DeckSection, tell: (String) -> Unit) {
        val deck = current ?: return
        changeCards(deck.id, tell) {
            api.changeDeckCard(it, deck.id, to, card.name, card.quantity)
            api.changeDeckCard(it, deck.id, card.section, card.name, -card.quantity)
        }
    }

    private val current get() = (_open.value?.second as? Load.Ready)?.value

    private fun changeCards(id: String, tell: (String) -> Unit, request: suspend (token: String) -> Unit) {
        unsaved++
        openJob?.cancel()
        viewModelScope.launch {
            val result = turn.withLock { syncManager.asUser(request) }
            unsaved--
            result.onFailure { tell(it.message ?: OFFLINE) }
            // The rules and prices again, once the user has stopped.
            if (unsaved == 0 && _open.value?.first == id) openDeck(id)
        }
    }

    fun search(game: TcgGame, query: String) {
        searchJob?.cancel()
        val wanted = query.trim()
        if (wanted.length < 2) {
            _search.value = DeckCardSearch(query)
            return
        }
        _search.value = DeckCardSearch(query, _search.value.result.copy(isSearching = true))
        searchJob = viewModelScope.launch {
            delay(300) // wait for typing to pause
            _search.value = DeckCardSearch(query, repository.searchCards(game, wanted))
        }
    }

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = DecksViewModel(app.repository, app.syncManager, app.api) as T
    }
}
