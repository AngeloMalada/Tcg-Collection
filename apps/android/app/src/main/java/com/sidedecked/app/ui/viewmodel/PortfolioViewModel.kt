package com.sidedecked.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sidedecked.app.SidedeckedApp
import com.sidedecked.app.data.model.PortfolioRange
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiClient
import com.sidedecked.app.data.remote.Portfolio
import com.sidedecked.app.data.sync.AccountState
import com.sidedecked.app.data.sync.SyncManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** What is asked about the collection's value. */
data class PortfolioKey(val game: TcgGame, val range: PortfolioRange)

/** The value of the collection over time. The server records it, so this takes an account. */
class PortfolioViewModel(private val syncManager: SyncManager, private val api: ApiClient) : ViewModel() {
    private val _portfolios = MutableStateFlow<Map<PortfolioKey, Load<Portfolio>>>(emptyMap())
    val portfolios: StateFlow<Map<PortfolioKey, Load<Portfolio>>> = _portfolios.asStateFlow()

    private val _range = MutableStateFlow(PortfolioRange.MONTH)
    val range: StateFlow<PortfolioRange> = _range.asStateFlow()

    private val jobs = mutableMapOf<PortfolioKey, Job>()

    init {
        viewModelScope.launch {
            syncManager.account.collect { if (it is AccountState.SignedOut) forget() }
        }
    }

    fun selectRange(range: PortfolioRange) {
        _range.value = range
    }

    /** Asks again. What was known stays until there is something newer. */
    fun load(game: TcgGame, range: PortfolioRange) {
        val key = PortfolioKey(game, range)
        jobs[key]?.cancel()
        _portfolios.update { if (it[key] is Load.Ready) it else it + (key to Load.Loading) }
        jobs[key] = viewModelScope.launch {
            val result = syncManager.asUser { api.fetchPortfolio(it, game, range.days) }
            _portfolios.update { known ->
                result.fold(
                    onSuccess = { known + (key to Load.Ready(it)) },
                    onFailure = {
                        if (known[key] is Load.Ready) known
                        else known + (key to Load.Failed(it.message ?: "Check your connection and try again."))
                    }
                )
            }
        }
    }

    private fun forget() {
        jobs.values.forEach { it.cancel() }
        jobs.clear()
        _portfolios.value = emptyMap()
    }

    class Factory(private val app: SidedeckedApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = PortfolioViewModel(app.syncManager, app.api) as T
    }
}
