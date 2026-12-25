package com.tcgvault.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.remote.AlertPercentages
import com.tcgvault.app.data.remote.ApiClient
import com.tcgvault.app.data.remote.CardPriceHistory
import com.tcgvault.app.data.remote.PriceAlerts
import com.tcgvault.app.data.sync.AccountState
import com.tcgvault.app.data.sync.AlertNotifier
import com.tcgvault.app.data.sync.SyncManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** The prices of single cards over time, and alerts about them. The server records both, so they take an account. */
class PricesViewModel(
    private val syncManager: SyncManager,
    private val api: ApiClient,
    private val notifier: AlertNotifier
) : ViewModel() {
    private val _history = MutableStateFlow<Pair<String, Load<CardPriceHistory>>?>(null)

    /** Of the card that was opened last, with its id. */
    val history: StateFlow<Pair<String, Load<CardPriceHistory>>?> = _history.asStateFlow()
    private var historyJob: Job? = null

    private val _alerts = MutableStateFlow<Load<PriceAlerts>>(Load.Loading)
    val alerts: StateFlow<Load<PriceAlerts>> = _alerts.asStateFlow()

    private val _notifies = MutableStateFlow(notifier.isOn)

    /** Whether this device shows notifications. */
    val notifies: StateFlow<Boolean> = _notifies.asStateFlow()

    init {
        viewModelScope.launch {
            syncManager.account.collect {
                if (it is AccountState.SignedOut) {
                    _history.value = null
                    _alerts.value = Load.Loading
                }
            }
        }
    }

    fun loadHistory(cardId: String) {
        historyJob?.cancel()
        _history.value = cardId to Load.Loading
        historyJob = viewModelScope.launch {
            _history.value = cardId to syncManager.asUser { api.fetchCardPrices(it, cardId) }.toLoad()
        }
    }

    fun loadAlerts() {
        _notifies.value = notifier.isOn // may have been changed in Android's settings
        viewModelScope.launch {
            val loaded = syncManager.asUser { api.fetchAlerts(it) }.toLoad()
            if (loaded is Load.Ready || _alerts.value !is Load.Ready) _alerts.value = loaded
        }
    }

    fun setPercentages(percentages: AlertPercentages, onProblem: (String) -> Unit) {
        val before = (_alerts.value as? Load.Ready)?.value ?: return
        _alerts.value = Load.Ready(before.copy(collection = percentages.collection, wants = percentages.wants))
        viewModelScope.launch {
            syncManager.asUser { api.setAlerts(it, percentages) }.onFailure {
                _alerts.value = Load.Ready(before)
                onProblem(it.message ?: "Check your connection and try again.")
            }
        }
    }

    /** Call once the user has allowed notifications. What they could already see is not announced again. */
    fun setNotifies(on: Boolean) {
        notifier.set(on, last = (_alerts.value as? Load.Ready)?.value?.alerts?.maxOfOrNull { it.id } ?: 0)
        _notifies.value = notifier.isOn
    }

    private fun <T> Result<T>.toLoad(): Load<T> =
        fold({ Load.Ready(it) }, { Load.Failed(it.message ?: "Check your connection and try again.") })

    class Factory(private val app: TcgVaultApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = PricesViewModel(app.syncManager, app.api, app.alertNotifier) as T
    }
}
