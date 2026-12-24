package com.tcgvault.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.model.OwnedMetaDeck
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.ApiClient
import com.tcgvault.app.data.remote.ApiException
import com.tcgvault.app.data.remote.MetaDeck
import com.tcgvault.app.data.remote.MetaDeckSummary
import com.tcgvault.app.data.remote.MetaRanking
import com.tcgvault.app.data.repository.TcgRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** Something from the server. */
sealed interface Load<out T> {
    data object Loading : Load<Nothing>
    data class Failed(val message: String) : Load<Nothing>
    data class Ready<T>(val value: T) : Load<T>
}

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
        const val OFFLINE = "Check your connection and try again."
    }
}

/** The decks that do well in Yu-Gi-Oh! tournaments: a ranking, the decks of an archetype, and one deck. */
class MetaViewModel(repository: TcgRepository, api: ApiClient) : ViewModel() {
    private val rankingLoader = Loader<Unit, MetaRanking>(viewModelScope) { api.fetchMetaRanking() }
    private val decksLoader = Loader<String, List<MetaDeckSummary>>(viewModelScope) { api.fetchMetaDecks(it) }
    private val deckLoader = Loader<String, MetaDeck>(viewModelScope) { api.fetchMetaDeck(it) }

    val ranking: StateFlow<Load<MetaRanking>> = rankingLoader.state
    val decks: StateFlow<Load<List<MetaDeckSummary>>> = decksLoader.state
    val deck: StateFlow<Load<OwnedMetaDeck>> =
        combine(deckLoader.state, repository.observeOwnedByName(TcgGame.YUGIOH)) { state, owned ->
            when (state) {
                is Load.Ready -> Load.Ready(OwnedMetaDeck(state.value, owned))
                is Load.Failed -> state
                Load.Loading -> Load.Loading
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Load.Loading)

    fun loadRanking() = rankingLoader.load(Unit)
    fun openArchetype(name: String) = decksLoader.load(name)
    fun openDeck(id: String) = deckLoader.load(id)

    class Factory(private val app: TcgVaultApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = MetaViewModel(app.repository, app.api) as T
    }
}
