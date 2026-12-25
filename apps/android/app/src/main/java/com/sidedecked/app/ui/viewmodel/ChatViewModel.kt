package com.sidedecked.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sidedecked.app.SidedeckedApp
import com.sidedecked.app.data.remote.ApiClient
import com.sidedecked.app.data.remote.Message
import com.sidedecked.app.data.remote.Messages
import com.sidedecked.app.data.remote.merge
import com.sidedecked.app.data.sync.AccountState
import com.sidedecked.app.data.sync.NewsNotifier
import com.sidedecked.app.data.sync.SyncManager
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The chat with the friend called [name]. */
data class OpenChat(val name: String, val page: Load<Messages> = Load.Loading, val isBusy: Boolean = false)

class ChatViewModel(private val syncManager: SyncManager, private val api: ApiClient, private val notifier: NewsNotifier) : ViewModel() {
    private val _chat = MutableStateFlow<OpenChat?>(null)
    val chat: StateFlow<OpenChat?> = _chat.asStateFlow()

    private val _drafts = MutableStateFlow<Map<String, String>>(emptyMap())

    /** What is written but not sent, by who it is for. */
    val drafts: StateFlow<Map<String, String>> = _drafts.asStateFlow()

    private var lastNews = 0L

    init {
        viewModelScope.launch {
            syncManager.account.collect {
                if (it is AccountState.SignedOut) {
                    _chat.value = null
                    _drafts.value = emptyMap()
                }
            }
        }
    }

    fun write(name: String, text: String) = _drafts.update { it + (name to text.take(LONGEST)) }

    /** Keeps the chat with [name] up to date and its messages read, for as long as it is on the screen. */
    suspend fun watch(name: String) {
        if (_chat.value?.name != name) _chat.value = OpenChat(name)
        notifier.openChat = name
        lastNews = System.currentTimeMillis()
        var read = 0
        try {
            while (true) {
                syncManager.asUser { api.messages(it, name) }
                    .onSuccess { latest ->
                        val before = messagesOf(name)
                        if (before.lastOrNull()?.id != latest.messages.lastOrNull()?.id) lastNews = System.currentTimeMillis()
                        // Whether there are older ones than those shown is known already.
                        change(name) { old -> Messages(old.messages.merge(latest.messages, isLatest = true), if (before.isEmpty()) latest.more else old.more) }
                        val last = latest.messages.lastOrNull { !it.mine }?.id ?: 0
                        if (last > read && syncManager.asUser { api.markRead(it, name, last) }.isSuccess) read = last
                    }
                    .onFailure { e ->
                        _chat.update { if (it?.name == name && it.page !is Load.Ready) it.copy(page = Load.Failed(e.message ?: OFFLINE)) else it }
                    }
                delay(if (System.currentTimeMillis() - lastNews > QUIET_AFTER_MS) QUIET_MS else BUSY_MS)
            }
        } finally {
            if (notifier.openChat == name) notifier.openChat = null
        }
    }

    fun loadOlder(name: String, tell: (String) -> Unit) = request(name, tell) {
        val first = messagesOf(name).firstOrNull() ?: return@request
        val older = syncManager.asUser { api.messages(it, name, before = first.id) }.getOrThrow()
        change(name) { Messages(it.messages.merge(older.messages, isLatest = false), older.more) }
    }

    fun send(name: String, tell: (String) -> Unit) {
        val text = _drafts.value[name].orEmpty()
        if (text.isBlank()) return
        request(name, tell) {
            val sent = syncManager.asUser { api.sendMessage(it, name, text) }.getOrThrow()
            lastNews = System.currentTimeMillis()
            _drafts.update { if (it[name] == text) it - name else it }
            change(name) { it.copy(messages = it.messages.merge(listOf(sent), isLatest = false)) }
        }
    }

    /** Deletes a message of the user, for both. */
    fun delete(name: String, message: Message, tell: (String) -> Unit) = request(name, tell) {
        syncManager.asUser { api.deleteMessage(it, message.id) }.getOrThrow()
        change(name) { it.copy(messages = it.messages - message) }
    }

    private fun messagesOf(name: String): List<Message> =
        (_chat.value?.takeIf { it.name == name }?.page as? Load.Ready)?.value?.messages.orEmpty()

    private fun change(name: String, change: (Messages) -> Messages) = _chat.update { chat ->
        if (chat?.name != name) return@update chat
        chat.copy(page = Load.Ready(change((chat.page as? Load.Ready)?.value ?: Messages(emptyList(), false))))
    }

    private fun request(name: String, tell: (String) -> Unit, request: suspend () -> Unit) {
        if (_chat.value?.let { it.name != name || it.isBusy } != false) return
        _chat.update { it?.copy(isBusy = true) }
        viewModelScope.launch {
            try {
                request()
            } catch (e: java.io.IOException) {
                tell(e.message ?: OFFLINE)
            } finally {
                _chat.update { it?.copy(isBusy = false) }
            }
        }
    }

    class Factory(private val app: SidedeckedApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = ChatViewModel(app.syncManager, app.api, app.newsNotifier) as T
    }

    private companion object {
        const val OFFLINE = "Check your connection and try again."
        const val LONGEST = 2000 // the server's limit too

        /** How often to look for new messages: while something happens, and once it has been quiet. */
        const val BUSY_MS = 4_000L
        const val QUIET_MS = 20_000L
        const val QUIET_AFTER_MS = 120_000L
    }
}
