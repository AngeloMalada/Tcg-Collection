package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.model.OwnedMetaDeck
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.gameOfMeta
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.ApiException
import com.banishd.app.data.remote.MagicFormat
import com.banishd.app.data.remote.MetaDeck
import com.banishd.app.data.remote.MetaDeckSummary
import com.banishd.app.data.remote.MetaRanking
import com.banishd.app.data.repository.TcgRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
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

    private companion object {
        const val MAX_AGE = 6 * 3600_000L // the server renews it once a day
    }
}

/** The decks that do well in tournaments: a ranking, for Magic of one format, the decks of an archetype, and one deck. */
@OptIn(ExperimentalCoroutinesApi::class)
class MetaViewModel(repository: TcgRepository, private val api: ApiClient) : ViewModel() {
    private val rankingLoader = Loader<Unit, MetaRanking>(viewModelScope) { api.fetchMetaRanking() }
    private val magicLoader = Loader<String, MetaRanking>(viewModelScope) { api.fetchMetaRanking(it) }
    private val decksLoader = Loader<String, List<MetaDeckSummary>>(viewModelScope) { api.fetchMetaDecks(it) }
    private val deckLoader = Loader<String, MetaDeck>(viewModelScope) { api.fetchMetaDeck(it) }

    val ranking: StateFlow<Load<MetaRanking>> = rankingLoader.state
    val decks: StateFlow<Load<List<MetaDeckSummary>>> = decksLoader.state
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

    fun openArchetype(name: String) = decksLoader.load(name)
    fun openDeck(id: String) = deckLoader.load(id)

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = MetaViewModel(app.repository, app.api) as T
    }
}
