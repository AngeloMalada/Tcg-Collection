package com.sidedecked.app.ui.viewmodel

import android.graphics.Bitmap
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sidedecked.app.SidedeckedApp
import com.sidedecked.app.data.local.model.CardWithCollection
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiPrinting
import com.sidedecked.app.data.remote.ApiTextLine
import com.sidedecked.app.data.remote.EnglishCard
import com.sidedecked.app.data.remote.ScannedCard
import com.sidedecked.app.data.repository.TcgRepository
import com.sidedecked.app.data.scan.CardTextReader
import com.sidedecked.app.data.scan.MlKitCardTextReader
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
    val added: List<String> = emptyList(),
    /** The last card, if it was to be shown in English. */
    val english: EnglishCard? = null,
    /** What the last card can be, when its code does not tell the rarity. */
    val rarities: List<ApiPrinting> = emptyList()
)

/** What to do with a card: open it on Cardmarket, put it in the collection, or show it in English. */
enum class ScanPurpose { PRICE, ADD, ENGLISH }

/** Reads the printed code of a card for a [purpose]. No picture is kept. */
class ScanViewModel(
    private val repository: TcgRepository,
    private val reader: CardTextReader,
    private val purpose: ScanPurpose = ScanPurpose.PRICE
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
        _state.value = _state.value.copy(isLooking = false, message = message)
    }

    /** Forgets the card that was shown in English. */
    fun clearEnglish() = _state.update { it.copy(english = null) }

    fun cardOpened() {
        _cardToOpen.value = null
    }

    /** Looks for a code in what the camera sees right now. */
    fun look(game: TcgGame, picture: Bitmap) {
        if (!wantsPicture) return
        isReading = true
        viewModelScope.launch {
            try {
                val found = find(game, reader.read(picture))
                if (found == null || !_state.value.isLooking) return@launch
                val card = found.id
                // Twice the same, because one misread digit is another card.
                if (card != cardBefore) cardBefore = card
                else if (card != cardAdded) found.use()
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
                val card = find(game, lines)
                if (card != null) card.use() else stop("No card code found on this photo.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                stop(OFFLINE)
            }
        }
    }

    private class Found(val id: String, val use: suspend () -> Unit)

    private suspend fun find(game: TcgGame, lines: List<ApiTextLine>): Found? {
        if (purpose != ScanPurpose.ENGLISH) return repository.findCardByCode(game, lines)?.let { Found(it.printing.card.id) { take(it) } }
        return repository.findEnglishCard(lines)?.let { card ->
            Found(card.imageUrl) {
                stop()
                _state.update { it.copy(english = card) }
            }
        }
    }

    private suspend fun take(found: ScannedCard) {
        when {
            purpose == ScanPurpose.PRICE -> {
                stop()
                _cardToOpen.value = found.printing.card.id
            }
            found.rarities.isEmpty() -> add(found.printing, thenLook = _state.value.isLooking)
            else -> {
                lookAfterChoice = _state.value.isLooking
                stop()
                _state.update { it.copy(rarities = found.rarities) }
            }
        }
    }

    private var lookAfterChoice = false

    /** Adds the card in the rarity that was asked for, or not at all. */
    fun choose(rarity: ApiPrinting?) {
        _state.update { it.copy(rarities = emptyList()) }
        if (rarity != null) viewModelScope.launch { add(rarity, lookAfterChoice) }
    }

    private suspend fun add(found: ApiPrinting, thenLook: Boolean) {
        val id = found.card.id
        repository.importCards(listOf(found.card.toEntity() to 1), replace = false)
        cardAdded = cardBefore ?: id // what the code stands for, whichever rarity it was
        val added = listOf(id) + (_state.value.added - id)
        _state.update { it.copy(added = added) }
        val message = "Added ${found.card.name}."
        if (thenLook) keepLooking("$message Show the next card, or use + below for more copies.") else stop(message)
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

    class Factory(private val app: SidedeckedApp, private val purpose: ScanPurpose = ScanPurpose.PRICE) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ScanViewModel(app.repository, MlKitCardTextReader(app), purpose) as T
    }

    private companion object {
        const val GIVE_UP_AFTER_MS = 25_000L
        const val OFFLINE = "Could not reach the server. Scanning needs a connection."
    }
}
