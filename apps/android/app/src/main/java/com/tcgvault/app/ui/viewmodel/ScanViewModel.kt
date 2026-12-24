package com.tcgvault.app.ui.viewmodel

import android.graphics.Bitmap
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.repository.TcgRepository
import com.tcgvault.app.data.scan.CardTextReader
import com.tcgvault.app.data.scan.MlKitCardTextReader
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class ScanState(
    /** Whether the camera is being watched for a code. */
    val isLooking: Boolean = false,
    val message: String? = null
)

/** Reads the printed code of a card, to open that card on Cardmarket. Nothing it sees is kept. */
class ScanViewModel(
    private val repository: TcgRepository,
    private val reader: CardTextReader
) : ViewModel() {

    private val _state = MutableStateFlow(ScanState())
    val state: StateFlow<ScanState> = _state.asStateFlow()

    /** The id of the card to open on Cardmarket now. */
    private val _cardToOpen = MutableStateFlow<String?>(null)
    val cardToOpen: StateFlow<String?> = _cardToOpen.asStateFlow()

    private var job: Job? = null
    private var cardBefore: String? = null

    /** Frames that arrive while one is being read are skipped. Asked on the thread of the camera. */
    @Volatile
    private var isReading = false
    val wantsPicture: Boolean get() = _state.value.isLooking && !isReading

    fun start() {
        job?.cancel()
        cardBefore = null
        _state.value = ScanState(isLooking = true)
        job = viewModelScope.launch {
            delay(GIVE_UP_AFTER_MS)
            stop("No code found. Move closer until the code is sharp, and tilt the card if it shines.")
        }
    }

    fun stop(message: String? = null) {
        job?.cancel()
        _state.value = ScanState(message = message)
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
                val card = repository.findCardByCode(game, reader.read(picture))
                if (card == null || !_state.value.isLooking) return@launch
                // Twice the same, because one misread digit is another card.
                if (card == cardBefore) open(card) else cardBefore = card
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
                if (card != null) open(card) else stop("No card code found on this photo.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                stop(OFFLINE)
            }
        }
    }

    private fun open(card: String) {
        stop()
        _cardToOpen.value = card
    }

    class Factory(private val app: TcgVaultApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ScanViewModel(app.repository, MlKitCardTextReader(app)) as T
    }

    private companion object {
        const val GIVE_UP_AFTER_MS = 25_000L
        const val OFFLINE = "Could not reach the server. Scanning needs a connection."
    }
}
