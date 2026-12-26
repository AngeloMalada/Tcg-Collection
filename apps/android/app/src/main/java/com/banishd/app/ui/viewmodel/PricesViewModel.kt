package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.AlertPercentages
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.CardPriceHistory
import com.banishd.app.data.remote.CardPurchases
import com.banishd.app.data.remote.NewPriceTarget
import com.banishd.app.data.remote.PriceAlerts
import com.banishd.app.data.remote.PriceTarget
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.NewsNotifier
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** The prices of single cards over time, and alerts about them. The server records both, so they take an account. */
class PricesViewModel(
    private val syncManager: SyncManager,
    private val api: ApiClient,
    private val notifier: NewsNotifier
) : ViewModel() {
    private val _history = MutableStateFlow<Pair<String, Load<CardPriceHistory>>?>(null)

    /** Of the card that was opened last, with its id. */
    val history: StateFlow<Pair<String, Load<CardPriceHistory>>?> = _history.asStateFlow()
    private var historyJob: Job? = null

    private val _purchases = MutableStateFlow<Pair<String, Load<CardPurchases>>?>(null)

    /** What the user paid for the card that was opened last, with its id. */
    val purchases: StateFlow<Pair<String, Load<CardPurchases>>?> = _purchases.asStateFlow()
    private var purchasesJob: Job? = null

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
                    _purchases.value = null
                    _alerts.value = Load.Loading
                    _targets.value = null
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

    /** What was known of the same card stays until there is something newer. */
    fun loadPurchases(cardId: String) {
        purchasesJob?.cancel()
        if (_purchases.value?.first != cardId) _purchases.value = cardId to Load.Loading
        purchasesJob = viewModelScope.launch {
            _purchases.value = cardId to syncManager.asUser { api.fetchPurchases(it, cardId) }.toLoad()
        }
    }

    fun addPurchase(cardId: String, copies: Int, price: Double, onProblem: (String) -> Unit) =
        changePurchases(cardId, onProblem) { api.addPurchase(it, cardId, copies, price) }

    fun removePurchase(cardId: String, id: Int, onProblem: (String) -> Unit) =
        changePurchases(cardId, onProblem) { api.removePurchase(it, id) }

    private fun changePurchases(cardId: String, onProblem: (String) -> Unit, change: suspend (token: String) -> Unit) {
        viewModelScope.launch {
            syncManager.asUser(change)
                .onSuccess { if (_purchases.value?.first == cardId) loadPurchases(cardId) }
                .onFailure { onProblem(it.message ?: OFFLINE) }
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
                onProblem(it.message ?: OFFLINE)
            }
        }
    }

    private val _targets = MutableStateFlow<Pair<TcgGame, Load<List<PriceTarget>>>?>(null)

    /** The prices the user waits for, of the cards of one game. */
    val targets: StateFlow<Pair<TcgGame, Load<List<PriceTarget>>>?> = _targets.asStateFlow()
    private var targetsJob: Job? = null

    /** What was known stays until there is something newer. */
    fun loadTargets(game: TcgGame) {
        targetsJob?.cancel()
        if (_targets.value?.first != game) _targets.value = game to Load.Loading
        targetsJob = viewModelScope.launch {
            val loaded = syncManager.asUser { api.fetchTargets(it, game) }.toLoad()
            if (loaded is Load.Ready || _targets.value?.second !is Load.Ready) _targets.value = game to loaded
        }
    }

    fun addTarget(game: TcgGame, target: NewPriceTarget, onProblem: (String) -> Unit) = changeTargets(game, onProblem) { api.addTarget(it, target) }

    fun removeTarget(game: TcgGame, id: Int, onProblem: (String) -> Unit) = changeTargets(game, onProblem) { api.removeTarget(it, id) }

    private fun changeTargets(game: TcgGame, onProblem: (String) -> Unit, change: suspend (token: String) -> Unit) {
        viewModelScope.launch {
            syncManager.asUser(change)
                .onSuccess { loadTargets(game) }
                .onFailure { onProblem(it.message ?: OFFLINE) }
        }
    }

    /** Call once the user has allowed notifications. */
    fun setNotifies(on: Boolean) {
        notifier.set(on)
        _notifies.value = notifier.isOn
    }

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = PricesViewModel(app.syncManager, app.api, app.newsNotifier) as T
    }
}
