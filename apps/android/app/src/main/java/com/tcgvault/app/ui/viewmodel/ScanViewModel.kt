package com.tcgvault.app.ui.viewmodel

import android.graphics.Bitmap
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.local.model.CardWithCollection
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.ApiPrinting
import com.tcgvault.app.data.repository.TcgRepository
import com.tcgvault.app.data.scan.CardTextReader
import com.tcgvault.app.data.scan.MlKitCardTextReader
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ScanState(
    /** Whether the camera is being watched for a code. */
    val isLooking: Boolean = false,
    val message: String? = null,
    /** Ids of the cards added since the screen was opened, the latest first. */
    val added: List<String> = emptyList()
)

/** Reads the printed code of a card, to open that card on Cardmarket or, if it [adds], to put it in the collection. No picture is kept. */
class ScanViewModel(
    private val repository: TcgRepository,
    private val reader: CardTextReader,
    private val adds: Boolean = false
) : ViewModel() {

    private val _state = MutableStateFlow(ScanState())
    val state: StateFlow<ScanState> = _state.asStateFlow()

    /** The id of the card to open on Cardmarket now. */
    private val _cardToOpen = MutableStateFlow<String?>(null)
    val cardToOpen: StateFlow<String?> = _cardToOpen.asStateFlow()

    private var job: Job? = null
    private var cardBefore: String? = null

    /** The card added last stays in front of the camera for a while. */
    private var cardAdded: String? = null

    /** Frames that arrive while one is being read are skipped. Asked on the thread of the camera. */
    @Volatile
    private var isReading = false
    val wantsPicture: Boolean get() = _state.value.isLooking && !isReading

    fun start() {
        cardBefore = null
        cardAdded = null
        keepLooking(message = null)
    }

    private fun keepLooking(message: String?) {
        job?.cancel()
        _state.value = ScanState(isLooking = true, message, _state.value.added)
        job = viewModelScope.launch {
            delay(GIVE_UP_AFTER_MS)
            stop(if (cardAdded == null) "No code found. Move closer until the code is sharp, and tilt the card if it shines." else null)
        }
    }

    fun stop(message: String? = null) {
        job?.cancel()
        _state.value = ScanState(message = message, added = _state.value.added)
    }

    fun cardOpened() {
        _cardToOpen.value = null
    }

    /** Looks for a code in what the camera sees right now. */
    fun look(game: TcgGame, picture: Bitmap) {
        if (!wantsPicture) return
        isReading = true
        viewModelScope.launch {
            try {
                val found = repository.findCardByCode(game, reader.read(picture))
                if (found == null || !_state.value.isLooking) return@launch
                val card = found.card.id
                // Twice the same, because one misread digit is another card.
                if (card != cardBefore) cardBefore = card
                else if (card != cardAdded) take(found)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (_state.value.isLooking) stop(OFFLINE)
            } finally {
                isReading = false
            }
        }
    }

    /** Looks for a code on a photo from the device. */
    fun read(game: TcgGame, photo: Uri) {
        stop("Reading the photo…")
        job = viewModelScope.launch {
            val lines = try {
                reader.read(photo)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                return@launch stop("The photo could not be read.")
            }
            try {
                val card = repository.findCardByCode(game, lines)
                if (card != null) take(card) else stop("No card code found on this photo.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                stop(OFFLINE)
            }
        }
    }

    private suspend fun take(found: ApiPrinting) {
        val id = found.card.id
        if (!adds) {
            stop()
            _cardToOpen.value = id
            return
        }
        repository.importCards(listOf(found.card.toEntity() to 1), replace = false)
        cardAdded = id
        val added = listOf(id) + (_state.value.added - id)
        _state.update { it.copy(added = added) }
        val message = "Added ${found.card.name}."
        if (_state.value.isLooking) keepLooking("$message Show the next card, or use + below for more copies.") else stop(message)
    }

    /** Changes the copies of exactly this printing. */
    fun adjust(cardId: String, delta: Int) {
        viewModelScope.launch { repository.adjustCardQuantity(cardId, delta) }
    }

    /** The cards added since the screen was opened, with their copies. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val addedCards: Flow<List<CardWithCollection>> = state.map { it.added }.distinctUntilChanged().flatMapLatest { ids ->
        if (ids.isEmpty()) flowOf(emptyList()) else combine(ids.map(repository::observeCard)) { it.filterNotNull() }
    }

    class Factory(private val app: TcgVaultApp, private val adds: Boolean = false) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ScanViewModel(app.repository, MlKitCardTextReader(app), adds) as T
    }

    private companion object {
        const val GIVE_UP_AFTER_MS = 25_000L
        const val OFFLINE = "Could not reach the server. Scanning needs a connection."
    }
}
