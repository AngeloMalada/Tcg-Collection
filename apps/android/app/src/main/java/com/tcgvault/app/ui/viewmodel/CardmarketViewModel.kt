package com.tcgvault.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.remote.MarketCard
import com.tcgvault.app.data.repository.TcgRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** The way to a card's page on Cardmarket. */
sealed interface MarketState {
    data object Finding : MarketState
    /** The set has several versions of the card. */
    data class Choose(val card: MarketCard) : MarketState
    data class Open(val url: String) : MarketState
    data object Failed : MarketState
}

class CardmarketViewModel(private val repository: TcgRepository) : ViewModel() {

    private val _state = MutableStateFlow<MarketState?>(null)
    val state: StateFlow<MarketState?> = _state.asStateFlow()
    private var job: Job? = null

    /** Asks for the rarity unless it is [exact]ly this one. */
    fun find(cardId: String, exact: Boolean = true) {
        job?.cancel()
        _state.value = MarketState.Finding
        job = viewModelScope.launch {
            _state.value = try {
                val card = repository.findOnCardmarket(cardId, exact)
                if (card.versions.size > 1) MarketState.Choose(card)
                else MarketState.Open(card.versions.firstOrNull()?.url ?: card.searchUrl)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                MarketState.Failed
            }
        }
    }

    fun close() {
        job?.cancel()
        _state.value = null
    }

    class Factory(private val app: TcgVaultApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = CardmarketViewModel(app.repository) as T
    }
}
