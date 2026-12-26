package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.model.DeckFilters
import com.banishd.app.data.model.OwnedMetaDeck
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.gameOfMeta
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.ApiException
import com.banishd.app.data.remote.Banlist
import com.banishd.app.data.remote.DeckResults
import com.banishd.app.data.remote.MagicFormat
import com.banishd.app.data.remote.MetaDeck
import com.banishd.app.data.remote.MetaRanking
import com.banishd.app.data.repository.TcgRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** Something from the server. */
sealed interface Load<out T> {
    data object Loading : Load<Nothing>
    data class Failed(val message: String) : Load<Nothing>
    data class Ready<T>(val value: T) : Load<T>
}

internal fun <T, R> Load<T>.map(change: (T) -> R): Load<R> = when (this) {
    is Load.Ready -> Load.Ready(change(value))
    is Load.Failed -> this
    Load.Loading -> Load.Loading
}

internal const val OFFLINE = "Check your connection and try again."

internal fun <T> Result<T>.toLoad(): Load<T> = fold({ Load.Ready(it) }, { Load.Failed(it.message ?: OFFLINE) })

/** Loads one thing at a time, and the same thing again only after a failure or when it has become old. */
private class Loader<K, T>(private val scope: CoroutineScope, private val fetch: suspend (K) -> T) {
    private val _state = MutableStateFlow<Load<T>>(Load.Loading)
    val state: StateFlow<Load<T>> = _state.asStateFlow()
    private var key: K? = null
    private var loadedAt = 0L
    private var job: Job? = null

    fun load(wanted: K) {
        if (wanted == key && _state.value !is Load.Failed && System.currentTimeMillis() - loadedAt < MAX_AGE) return
        job?.cancel()
        // What has become old stays until there is something newer.
        val old = _state.value.takeIf { wanted == key && it is Load.Ready }
        key = wanted
        loadedAt = System.currentTimeMillis()
        _state.value = old ?: Load.Loading
        job = scope.launch {
            _state.value = try {
                Load.Ready(fetch(wanted))
            } catch (e: CancellationException) {
                throw e
            } catch (e: ApiException) {
                old ?: Load.Failed(e.message ?: OFFLINE)
            } catch (e: Exception) {
                old ?: Load.Failed(OFFLINE)
            }
        }
    }

    /** Adds to what is there, if there is something and nothing is being loaded. After a failure it can be tried again. */
    fun extend(more: suspend (K, T) -> T) {
        val wanted = key ?: return
        val loaded = (_state.value as? Load.Ready)?.value ?: return
        if (job?.isActive == true) return
        job = scope.launch {
            try {
                _state.value = Load.Ready(more(wanted, loaded))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // What is there stays.
            }
        }
    }

    private companion object {
        const val MAX_AGE = 6 * 3600_000L // the server renews it once a day
    }
}

private data class DeckRequest(val format: String?, val archetype: String?, val query: String, val filters: DeckFilters)

/** The decks that do well in tournaments: a ranking, for Magic of one format, the decks of an archetype, and one deck. */
@OptIn(ExperimentalCoroutinesApi::class)
class MetaViewModel(repository: TcgRepository, private val api: ApiClient) : ViewModel() {
    private val rankingLoader = Loader<Unit, MetaRanking>(viewModelScope) { api.fetchMetaRanking() }
    private val magicLoader = Loader<String, MetaRanking>(viewModelScope) { api.fetchMetaRanking(it) }
    private val resultsLoader = Loader(viewModelScope, ::fetch)
    private val archetypeLoader = Loader(viewModelScope, ::fetch)
    private val deckLoader = Loader<String, MetaDeck>(viewModelScope) { api.fetchMetaDeck(it) }

    val ranking: StateFlow<Load<MetaRanking>> = rankingLoader.state

    /** The decks of the tab that fit [filters], and those of the open archetype that fit [archetypeFilters]. */
    val results: StateFlow<Load<DeckResults>> = resultsLoader.state
    val archetypeResults: StateFlow<Load<DeckResults>> = archetypeLoader.state
    private val _filters = MutableStateFlow(DeckFilters())
    val filters: StateFlow<DeckFilters> = _filters.asStateFlow()
    private val _archetypeFilters = MutableStateFlow(DeckFilters())
    val archetypeFilters: StateFlow<DeckFilters> = _archetypeFilters.asStateFlow()
    private var archetype: String? = null

    /** None while they are not known. */
    private val _banlists = MutableStateFlow<List<Banlist>>(emptyList())
    val banlists: StateFlow<List<Banlist>> = _banlists.asStateFlow()

    val deck: StateFlow<Load<OwnedMetaDeck>> =
        deckLoader.state.flatMapLatest { state ->
            when (state) {
                is Load.Ready -> repository.observeOwnedByName(gameOfMeta(state.value.id))
                    .map { owned -> Load.Ready(OwnedMetaDeck(state.value, owned)) }
                is Load.Failed -> flowOf(state)
                Load.Loading -> flowOf(Load.Loading)
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Load.Loading)

    val magicRanking: StateFlow<Load<MetaRanking>> = magicLoader.state

    /** None while they are not known. */
    private val _formats = MutableStateFlow<List<MagicFormat>>(emptyList())
    val formats: StateFlow<List<MagicFormat>> = _formats.asStateFlow()
    private val _format = MutableStateFlow<String?>(null)
    val format: StateFlow<String?> = _format.asStateFlow()

    fun loadFormats() {
        if (_formats.value.isNotEmpty()) return
        viewModelScope.launch {
            val found = try {
                api.fetchMagicFormats()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                return@launch // there is the rest of the catalog
            }
            _format.value = found.firstOrNull()?.id
            _formats.value = found
        }
    }

    fun selectFormat(id: String) {
        _format.value = id
        loadRanking(TcgGame.MTG)
    }

    fun loadRanking(game: TcgGame) {
        if (game == TcgGame.YUGIOH) rankingLoader.load(Unit) else _format.value?.let(magicLoader::load)
    }

    fun loadBanlists() {
        if (_banlists.value.isNotEmpty()) return
        viewModelScope.launch {
            try {
                _banlists.value = api.fetchBanlists()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // The other filters are still there.
            }
        }
    }

    fun setFilters(filters: DeckFilters) {
        _filters.value = filters
    }

    fun loadResults(game: TcgGame, query: String) {
        val format = if (game == TcgGame.MTG) (_format.value ?: return) else null
        resultsLoader.load(DeckRequest(format, null, query, _filters.value.of(game)))
    }

    fun loadMoreResults() = resultsLoader.extend(::fetchMore)

    /** Opens an archetype with the filters of the tab. */
    fun showArchetype(name: String) {
        archetype = name
        filterArchetype(_filters.value.of(gameOfMeta(name)))
    }

    /** The same again, when the user comes back to it. */
    fun openArchetype(name: String) = if (name == archetype) filterArchetype(_archetypeFilters.value) else showArchetype(name)

    fun filterArchetype(filters: DeckFilters) {
        val id = archetype ?: return
        _archetypeFilters.value = filters
        archetypeLoader.load(DeckRequest(if (gameOfMeta(id) == TcgGame.MTG) id.split(':')[1] else null, id, "", filters))
    }

    fun loadMoreOfArchetype() = archetypeLoader.extend(::fetchMore)

    private suspend fun fetch(wanted: DeckRequest): DeckResults {
        if (wanted.query.isNotEmpty()) delay(300) // not for every letter that is typed
        return api.fetchDeckResults(wanted.format, wanted.archetype, wanted.query, wanted.filters)
    }

    private suspend fun fetchMore(wanted: DeckRequest, found: DeckResults): DeckResults {
        val next = api.fetchDeckResults(wanted.format, wanted.archetype, wanted.query, wanted.filters, offset = found.decks.size)
        return found.copy(decks = found.decks + next.decks)
    }

    fun openDeck(id: String) = deckLoader.load(id)

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = MetaViewModel(app.repository, app.api) as T
    }
}
