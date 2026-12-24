package com.tcgvault.app.ui.viewmodel

import android.net.Uri
import androidx.core.net.toFile
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.model.cardCount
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
import kotlinx.coroutines.flow.update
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

/** A photographed card on its way to the collection. */
data class Scan(
    val id: String,
    val game: TcgGame,
    val photo: Uri,
    val quantity: Int = 1,
    val result: ScanResult = ScanResult.Reading
) {
    val found: ScannedCard? get() = (result as? ScanResult.Found)?.card

    /** The printing to add, once there is no doubt about it. */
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

/** Cards that were photographed but are not in the collection yet, newest first. */
class ScanViewModel(
    private val repository: TcgRepository,
    private val reader: CardTextReader,
    private val photoDir: File
) : ViewModel() {

    private val _scans = MutableStateFlow<List<Scan>>(emptyList())
    val scans: StateFlow<List<Scan>> = _scans.asStateFlow()

    private val _message = MutableStateFlow<String?>(null)
    val message: StateFlow<String?> = _message.asStateFlow()

    /** Photos are big, so only one is in memory at a time. */
    private val reading = Mutex()

    init {
        photoDir.deleteRecursively() // in case the app was stopped before it could
    }

    fun dismissMessage() {
        _message.value = null
    }

    /** Where the camera should save the next photo. */
    fun newPhotoFile(): File {
        photoDir.mkdirs()
        return File(photoDir, "${UUID.randomUUID()}.jpg")
    }

    /** Starts working out which card is on [photo]. */
    fun add(game: TcgGame, photo: Uri) {
        val scan = Scan(UUID.randomUUID().toString(), game, photo)
        _scans.update { listOf(scan) + it }
        identify(scan)
    }

    fun retry(scan: Scan) {
        change(scan.id) { it.copy(result = ScanResult.Reading) }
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
            change(scan.id) { it.copy(result = result) }
        }
    }

    private fun change(id: String, transform: (Scan) -> Scan) =
        _scans.update { all -> all.map { if (it.id == id) transform(it) else it } }

    fun discard(scan: Scan) {
        _scans.update { all -> all.filter { it.id != scan.id } }
        if (scan.photo.scheme == "file") scan.photo.toFile().delete() // ours; chosen photos stay
    }

    /** Forgets every scanned card of [game] and its photo. */
    fun discardAll(game: TcgGame) = _scans.value.filter { it.game == game }.forEach(::discard)

    override fun onCleared() {
        photoDir.deleteRecursively()
    }

    /** Taking away the last copy discards the card. */
    fun changeQuantity(scan: Scan, delta: Int) {
        val quantity = scan.quantity + delta
        if (quantity < 1) discard(scan) else change(scan.id) { it.copy(quantity = quantity.coerceAtMost(99)) }
    }

    /** Adds every card of [game] that needs no more attention. */
    fun addToCollection(game: TcgGame) {
        val ready = _scans.value.filter { it.game == game && it.readyPrinting != null }
        if (ready.isEmpty()) return
        ready.forEach(::discard) // at once, so a second tap finds nothing to add
        viewModelScope.launch {
            ready.forEach { repository.addToCollection(it.readyPrinting!!, it.quantity) }
            _message.value = "Added ${cardCount(ready.sumOf { it.quantity })} to your collection."
        }
    }

    // --- Correcting a scan ---

    private val _fix = MutableStateFlow<FixScanState?>(null)
    val fix: StateFlow<FixScanState?> = _fix.asStateFlow()
    private var fixJob: Job? = null

    fun openFix(scan: Scan) {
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
        change(state.scan.id) { it.copy(result = ScanResult.Found(card)) }
        closeFix()
    }

    class Factory(private val app: TcgVaultApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            ScanViewModel(app.repository, MlKitCardTextReader(app), File(app.cacheDir, "scans")) as T
    }
}
