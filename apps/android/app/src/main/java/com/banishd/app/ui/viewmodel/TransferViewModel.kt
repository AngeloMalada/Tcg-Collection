package com.banishd.app.ui.viewmodel

import android.content.ContentResolver
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.local.model.ImportedCard
import com.banishd.app.data.local.model.LastImport
import com.banishd.app.data.model.CollectionFile
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.CardsInFile
import com.banishd.app.data.remote.DescribedCopies
import com.banishd.app.data.repository.TcgRepository
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException

/** What was found in a file, and for which game. */
data class ImportPreview(val game: TcgGame, val cards: Load<CardsInFile>, val isSaving: Boolean = false)

/** The collection as a file, and cards from one. */
class TransferViewModel(
    private val repository: TcgRepository,
    private val syncManager: SyncManager,
    private val api: ApiClient,
    private val files: ContentResolver
) : ViewModel() {
    private val _preview = MutableStateFlow<ImportPreview?>(null)

    /** Null while nothing is being imported. */
    val preview: StateFlow<ImportPreview?> = _preview.asStateFlow()

    fun export(game: TcgGame, to: Uri, onDone: (message: String) -> Unit) {
        viewModelScope.launch {
            // The server knows what the copies are like.
            val isSignedIn = syncManager.account.value is AccountState.SignedIn
            if (isSignedIn) syncManager.syncNow()
            val unusual = if (isSignedIn) syncManager.asUser { api.fetchUnusualCopies(it) }.getOrNull() else emptyMap()
            val cards = repository.ownedCards(game)
            runCatching {
                withContext(Dispatchers.IO) {
                    // "t" empties a file that is replaced by a shorter one.
                    val stream = files.openOutputStream(to, "wt") ?: throw IOException("No such file")
                    stream.use { it.write(CollectionFile.write(cards, unusual.orEmpty()).toByteArray()) }
                }
            }.fold(
                onSuccess = {
                    val note = if (unusual == null) " Their conditions and languages are missing, as the server could not be reached." else ""
                    onDone("Exported ${cards.sumOf { it.ownedQuantity }} cards.$note")
                },
                onFailure = { onDone("The file could not be saved.") }
            )
        }
    }

    fun read(game: TcgGame, from: Uri) {
        _preview.value = ImportPreview(game, Load.Loading)
        viewModelScope.launch {
            val cards = runCatching {
                val text = withContext(Dispatchers.IO) {
                    val stream = files.openInputStream(from) ?: throw IOException("The file could not be opened.")
                    stream.use { it.readBytes() }
                }
                if (text.size > CollectionFile.MAX_SIZE) throw IOException("That file is too large. It can have up to 10,000 lines.")
                api.readCardFile(game, text.decodeToString())
            }.fold({ Load.Ready(it) }, { Load.Failed(it.message ?: "Check your connection and try again.") })
            if (_preview.value?.cards == Load.Loading) _preview.value = ImportPreview(game, cards)
        }
    }

    /** With [replace], the file says how many there are of each card in it; otherwise they are added. */
    fun import(replace: Boolean, onDone: (message: String) -> Unit) {
        val preview = _preview.value ?: return
        val found = (preview.cards as? Load.Ready)?.value ?: return
        if (preview.isSaving) return
        _preview.value = preview.copy(isSaving = true)
        viewModelScope.launch {
            repository.importCards(found.cards.map { ImportedCard(it.card.toEntity(), it.quantity, it.foilQuantity) }, replace)
            val kinds = found.cards.filter { it.kinds.isNotEmpty() }.map { DescribedCopies(it.card.id, it.kinds) }
            val problem = when {
                kinds.isEmpty() -> null
                syncManager.account.value !is AccountState.SignedIn -> "Sign in first to keep it."
                else -> syncManager.changeCollection { api.describeCopies(it, kinds) }.exceptionOrNull()?.let { it.message ?: OFFLINE }
            }
            _preview.value = null
            onDone(if (problem == null) "Your cards are imported." else "Your cards are imported, but not their condition and language. $problem")
        }
    }

    /** The last import that can be taken back, if there is one. */
    val lastImport: StateFlow<LastImport?> = repository.observeLastImport()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun undoImport(onDone: (message: String) -> Unit) {
        viewModelScope.launch {
            repository.undoImport()
            onDone("The import is undone.")
        }
    }

    fun dismiss() {
        if (_preview.value?.isSaving != true) _preview.value = null
    }

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            TransferViewModel(app.repository, app.syncManager, app.api, app.contentResolver) as T
    }
}
