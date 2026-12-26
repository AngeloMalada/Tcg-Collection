package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.remote.ApiCard
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.StoredNotification
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Everything the user was told, behind the bell. */
class NotificationsViewModel(private val syncManager: SyncManager, private val api: ApiClient) : ViewModel() {
    private val _notifications = MutableStateFlow<Load<List<StoredNotification>>>(Load.Loading)

    /** The latest first. Those that were new when the list was opened stay marked as such. */
    val notifications: StateFlow<Load<List<StoredNotification>>> = _notifications.asStateFlow()

    private val _unseen = MutableStateFlow(0)
    val unseen: StateFlow<Int> = _unseen.asStateFlow()

    init {
        viewModelScope.launch {
            syncManager.account.collect {
                if (it is AccountState.SignedOut) {
                    _notifications.value = Load.Loading
                    _unseen.value = 0
                }
            }
        }
    }

    fun countUnseen() {
        if (syncManager.account.value !is AccountState.SignedIn) return
        viewModelScope.launch { syncManager.asUser { api.countUnseen(it) }.onSuccess { _unseen.value = it } }
    }

    /** Loads them, which also marks them as seen. */
    fun open() {
        viewModelScope.launch {
            val loaded = syncManager.asUser { api.fetchNotifications(it) }.toLoad()
            if (loaded is Load.Ready || _notifications.value !is Load.Ready) _notifications.value = loaded
            val last = (loaded as? Load.Ready)?.value?.firstOrNull { !it.seen } ?: return@launch
            syncManager.asUser { api.markSeen(it, last.id) }.onSuccess { _unseen.value = 0 }
        }
    }

    fun clear(tell: (String) -> Unit) {
        viewModelScope.launch {
            syncManager.asUser { api.clearNotifications(it) }
                .onSuccess {
                    _notifications.value = Load.Ready(emptyList())
                    _unseen.value = 0
                }
                .onFailure { tell(it.message ?: OFFLINE) }
        }
    }

    /** Looks up a card a notification is about, which may not be on this device. */
    fun findCard(id: String, tell: (String) -> Unit, onFound: (ApiCard) -> Unit) {
        viewModelScope.launch {
            syncManager.asUser { api.fetchCard(it, id) }.onSuccess(onFound).onFailure { tell(it.message ?: OFFLINE) }
        }
    }

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = NotificationsViewModel(app.syncManager, app.api) as T
    }
}
