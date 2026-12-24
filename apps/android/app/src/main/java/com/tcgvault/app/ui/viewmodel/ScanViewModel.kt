package com.tcgvault.app.ui.viewmodel

import android.net.Uri
import androidx.core.net.toFile
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.ScanStatus
import com.tcgvault.app.data.repository.CardPrintingOption
import com.tcgvault.app.data.repository.ScannedCard
import com.tcgvault.app.data.repository.TcgRepository
import com.tcgvault.app.data.scan.CardTextReader
import com.tcgvault.app.data.scan.MlKitCardTextReader
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.util.UUID

sealed interface ScanResult {
    data object Reading : ScanResult
    data class Failed(val message: String) : ScanResult
    data class Found(val card: ScannedCard) : ScanResult
}

/** A photographed card on its way to Cardmarket. */
data class Scan(
    val id: String,
    val game: TcgGame,
    val photo: Uri,
    val result: ScanResult = ScanResult.Reading
) {
    val found: ScannedCard? get() = (result as? ScanResult.Found)?.card

    /** The printing to open, once there is no doubt about it. */
    val readyPrinting: CardPrintingOption? get() = found?.takeIf { it.status == ScanStatus.READY }?.printing
}

/** The sheet that corrects what a photo was taken for: search for the card, then pick a printing. */
data class FixScanState(
    val scan: Scan,
    /** Null while searching. */
    val name: String?,
    val query: String = "",
    val names: List<String> = emptyList(),
    val isSearching: Boolean = false,
    val offline: Boolean = false,
    val printings: List<CardPrintingOption> = emptyList(),
    val isLoadingPrintings: Boolean = false
) {
    val suggested: CardPrintingOption? get() = scan.found?.takeIf { it.name == name }?.printing
}

/** The card that was photographed last. One at a time, and nothing is kept once it opens on Cardmarket. */
class ScanViewModel(
    private val repository: TcgRepository,
    private val reader: CardTextReader,
    private val photoDir: File
) : ViewModel() {

    private val _scan = MutableStateFlow<Scan?>(null)
    val scan: StateFlow<Scan?> = _scan.asStateFlow()

    /** The id of the card to open on Cardmarket now. */
    private val _cardToOpen = MutableStateFlow<String?>(null)
    val cardToOpen: StateFlow<String?> = _cardToOpen.asStateFlow()

    /** Photos are big, so only one is in memory at a time. */
    private val reading = Mutex()

    init {
        photoDir.deleteRecursively() // in case the app was stopped before it could
    }

    fun cardOpened() {
        _cardToOpen.value = null
    }

    /** Where the camera should save the next photo. */
    fun newPhotoFile(): File {
        photoDir.mkdirs()
        return File(photoDir, "${UUID.randomUUID()}.jpg")
    }

    /** Works out which card is on [photo], in place of the last one. */
    fun read(game: TcgGame, photo: Uri) {
        val scan = Scan(UUID.randomUUID().toString(), game, photo)
        discard()
        _scan.value = scan
        identify(scan)
    }

    fun retry() {
        val scan = _scan.updateAndGet { it?.copy(result = ScanResult.Reading) } ?: return
        identify(scan)
    }

    private fun identify(scan: Scan) {
        viewModelScope.launch {
            val result = try {
                val lines = reading.withLock { reader.read(scan.photo) }
                try {
                    ScanResult.Found(repository.identifyCard(scan.game, lines))
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    ScanResult.Failed("Could not reach the server. Scanning needs a connection.")
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                ScanResult.Failed("The photo could not be read.")
            }
            settle(scan, result)
        }
    }

    /** The card opens as soon as there is no doubt about it; until then the user is asked. */
    private fun settle(scan: Scan, result: ScanResult) {
        if (_scan.value?.id != scan.id) return // discarded in the meantime
        val settled = scan.copy(result = result)
        _scan.value = settled
        val printing = settled.readyPrinting
        if (printing != null) {
            discard()
            _cardToOpen.value = printing.card.id
        } else {
            openFix()
        }
    }

    fun discard() {
        closeFix()
        val photo = _scan.getAndUpdate { null }?.photo ?: return
        if (photo.scheme == "file") photo.toFile().delete() // ours; chosen photos stay
    }

    override fun onCleared() {
        photoDir.deleteRecursively()
    }

    // --- Correcting a scan ---

    private val _fix = MutableStateFlow<FixScanState?>(null)
    val fix: StateFlow<FixScanState?> = _fix.asStateFlow()
    private var fixJob: Job? = null

    fun openFix() {
        val scan = _scan.value ?: return
        val name = scan.found?.name ?: return
        _fix.value = FixScanState(scan, name = null)
        if (name.isNotEmpty()) selectFixName(name)
    }

    fun closeFix() {
        fixJob?.cancel()
        _fix.value = null
    }

    /** Back to searching, starting from the name that was wrong. */
    fun searchFix() {
        val name = _fix.value?.name ?: return
        _fix.update { it?.copy(name = null, printings = emptyList()) }
        updateFixQuery(name)
    }

    fun updateFixQuery(query: String) {
        val game = _fix.value?.scan?.game ?: return
        fixJob?.cancel()
        val wanted = query.trim().length >= 2
        _fix.update { it?.copy(query = query, isSearching = wanted, names = if (wanted) it.names else emptyList()) }
        if (!wanted) return
        fixJob = viewModelScope.launch {
            delay(300) // wait for typing to pause
            val found = repository.searchCardNames(game, query)
            _fix.update { it?.copy(isSearching = false, names = found.names, offline = !found.online) }
        }
    }

    fun selectFixName(name: String) {
        val game = _fix.value?.scan?.game ?: return
        fixJob?.cancel()
        _fix.update { it?.copy(name = name, isLoadingPrintings = true, printings = emptyList()) }
        fixJob = viewModelScope.launch {
            val printings = repository.findPrintings(game, name)
            _fix.update { it?.copy(isLoadingPrintings = false, printings = printings) }
        }
    }

    fun pickPrinting(printing: CardPrintingOption) {
        val state = _fix.value ?: return
        val card = ScannedCard(state.name ?: printing.card.name, ScanStatus.READY, note = null, printing)
        closeFix()
        settle(state.scan, ScanResult.Found(card))
    }

    class Factory(private val app: TcgVaultApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ScanViewModel(app.repository, MlKitCardTextReader(app), File(app.cacheDir, "scans")) as T
    }
}
