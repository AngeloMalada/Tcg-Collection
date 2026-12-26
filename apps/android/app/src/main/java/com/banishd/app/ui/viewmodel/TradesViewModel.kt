package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BanishdApp
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.model.ReleaseDateFilter
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.data.remote.CopyDetails
import com.banishd.app.data.remote.CopyGroup
import com.banishd.app.data.remote.NewTrade
import com.banishd.app.data.remote.NewTradedCard
import com.banishd.app.data.remote.PriceRequest
import com.banishd.app.data.remote.RecordedTrades
import com.banishd.app.data.remote.TradeBalance
import com.banishd.app.data.repository.CardPrintingOption
import com.banishd.app.data.repository.TcgRepository
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** A card on one side of a trade that is being written down. */
data class DraftCard(
    /** Tells apart two entries of the same card. */
    val key: Int,
    val cardId: String,
    val name: String,
    val imageUrl: String?,
    /** Its set, number and rarity. */
    val detail: String,
    val quantity: Int,
    /** Without a binder. */
    val copies: CopyDetails,
    /** What the user has of a card they give; null until known. */
    val owned: List<CopyGroup>? = null
) {
    val price get() = PriceRequest(cardId, name, copies.foil)
    /** As many as the user could give. */
    val most: Int? get() = owned?.find { it.details == copies }?.quantity
}

data class TradeDraft(
    val game: TcgGame,
    val partner: String = "",
    val note: String = "",
    val day: String = ReleaseDateFilter.todayIso(),
    val given: List<DraftCard> = emptyList(),
    val received: List<DraftCard> = emptyList(),
    /** As typed. */
    val moneyIn: String = "",
    val moneyOut: String = ""
)

/** What each side is worth and who comes out better, money included. Cards without a price count as nothing. */
fun TradeDraft.balance(moneyIn: Double, moneyOut: Double, prices: Map<PriceRequest, CardPrice>): TradeBalance {
    val worth = { cards: List<DraftCard> -> cards.sumOf { it.quantity * (prices[it.price]?.amount ?: 0.0) } }
    val (gave, got) = worth(given) to worth(received)
    return TradeBalance(gave, got, got + moneyIn - gave - moneyOut)
}

/** Finding a card for one side of a trade. */
data class TradeCardPicker(
    val isGiven: Boolean,
    val query: String = "",
    val isSearching: Boolean = false,
    val names: List<String> = emptyList(),
    val offline: Boolean = false,
    val name: String? = null,
    /** Null while they are looked up. */
    val printings: List<CardPrintingOption>? = null
)

/** Trades and sales the user wrote down, and the one being written. */
@OptIn(ExperimentalCoroutinesApi::class)
class TradesViewModel(
    private val repository: TcgRepository,
    private val syncManager: SyncManager,
    private val api: ApiClient
) : ViewModel() {
    private val _trades = MutableStateFlow<Pair<TcgGame, Load<RecordedTrades>>?>(null)
    val trades: StateFlow<Pair<TcgGame, Load<RecordedTrades>>?> = _trades.asStateFlow()
    private var tradesJob: Job? = null

    private val _isBusy = MutableStateFlow(false)
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    private val _draft = MutableStateFlow(TradeDraft(TcgGame.YUGIOH))
    val draft: StateFlow<TradeDraft> = _draft.asStateFlow()
    private var nextKey = 0

    private val _isStarting = MutableStateFlow(false)
    /** A trade was begun somewhere in the app, and its form has to be opened. */
    val isStarting: StateFlow<Boolean> = _isStarting.asStateFlow()

    /** What the cards in the draft cost. */
    val prices: StateFlow<Map<PriceRequest, CardPrice>> = _draft
        .map { draft -> draft.game to (draft.given + draft.received).map { it.price }.toSet() }
        .distinctUntilChanged()
        .flatMapLatest { (game, cards) -> if (cards.isEmpty()) flowOf(emptyMap()) else repository.prices.observe(game, cards) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyMap())

    private val _picker = MutableStateFlow<TradeCardPicker?>(null)
    /** Null while no card is being looked for. */
    val picker: StateFlow<TradeCardPicker?> = _picker.asStateFlow()
    private var pickerJob: Job? = null

    init {
        viewModelScope.launch {
            syncManager.account.collect {
                if (it is AccountState.SignedOut) {
                    tradesJob?.cancel()
                    _trades.value = null
                    _draft.value = TradeDraft(TcgGame.YUGIOH)
                }
            }
        }
    }

    /** What was known stays until there is something newer. */
    fun load(game: TcgGame) {
        tradesJob?.cancel()
        if (_trades.value?.first != game || _trades.value?.second is Load.Failed) _trades.value = game to Load.Loading
        tradesJob = viewModelScope.launch {
            val loaded = syncManager.asUser { api.fetchTrades(it, game) }.toLoad()
            if (loaded is Load.Ready || _trades.value?.second !is Load.Ready) _trades.value = game to loaded
        }
    }

    /** With [undo], the cards go back too. */
    fun delete(id: Int, undo: Boolean, tell: (String) -> Unit, onDone: () -> Unit) = change(tell, onDone) { api.deleteTrade(it, id, undo) }

    /** Begins to write down a trade. */
    fun start(game: TcgGame, partner: String = "") {
        _draft.value = TradeDraft(game, partner)
        _isStarting.value = true
    }

    fun started() {
        _isStarting.value = false
    }

    fun update(change: (TradeDraft) -> TradeDraft) = _draft.update(change)

    /** Puts a card on one side; one to give in the condition the user has it. */
    fun add(isGiven: Boolean, card: TcgCardEntity, setCode: String, foil: Boolean = false, quantity: Int = 1) {
        val entry = DraftCard(
            key = nextKey++,
            cardId = card.id,
            name = card.name,
            imageUrl = card.imageUrl,
            detail = listOf("$setCode #${card.collectorNumber}".trim(), card.rarity).filter { it.isNotBlank() }.joinToString(" · "),
            quantity = quantity,
            copies = CopyDetails(foil)
        )
        update { if (isGiven) it.copy(given = it.given + entry) else it.copy(received = it.received + entry) }
        if (isGiven) viewModelScope.launch {
            syncManager.syncNow() // the server has to know the card
            val found = syncManager.asUser { api.fetchCopies(it, card.id) }.getOrNull() ?: return@launch
            // It does not matter which binder they are in.
            val owned = found.groupBy { it.details.copy(binderId = null) }
                .map { (kind, same) -> CopyGroup(kind.foil, kind.condition, kind.language, null, same.sumOf { it.quantity }) }
            val chosen = owned.find { it.details == entry.copies } ?: owned.find { it.foil == foil } ?: owned.firstOrNull()
            changeCard(entry.key) {
                if (chosen == null) it.copy(owned = owned)
                else it.copy(owned = owned, copies = chosen.details, quantity = minOf(it.quantity, chosen.quantity))
            }
        }
    }

    /** Takes the card away when [change] leaves none of it. */
    fun changeCard(key: Int, change: (DraftCard) -> DraftCard) {
        val changed = { cards: List<DraftCard> -> cards.map { if (it.key == key) change(it) else it }.filter { it.quantity > 0 } }
        update { it.copy(given = changed(it.given), received = changed(it.received)) }
    }

    fun save(moneyIn: Double, moneyOut: Double, tell: (String) -> Unit, onDone: () -> Unit) {
        val draft = _draft.value
        val plain = { cards: List<DraftCard> ->
            cards.map { NewTradedCard(it.cardId, it.copies.foil, it.copies.condition, it.copies.language, it.quantity) }
        }
        val trade = NewTrade(
            draft.game, draft.partner.trim(), draft.note.trim(), draft.day, plain(draft.given), plain(draft.received), moneyIn, moneyOut
        )
        change(tell, {
            _draft.value = TradeDraft(draft.game)
            onDone()
        }) { api.recordTrade(it, trade) }
    }

    private fun change(tell: (String) -> Unit, onDone: () -> Unit, request: suspend (token: String) -> Unit) {
        if (_isBusy.value) return
        _isBusy.value = true
        viewModelScope.launch {
            val result = syncManager.changeCollection(request)
            _isBusy.value = false
            _trades.value?.let { load(it.first) }
            result.onSuccess { onDone() }.onFailure { tell(it.message ?: OFFLINE) }
        }
    }

    // --- Finding a card ---

    fun openPicker(isGiven: Boolean) {
        _picker.value = TradeCardPicker(isGiven)
    }

    fun closePicker() {
        pickerJob?.cancel()
        _picker.value = null
    }

    fun search(query: String) {
        pickerJob?.cancel()
        _picker.update { it?.copy(query = query, isSearching = false) }
        if (query.trim().length < 2) {
            _picker.update { it?.copy(names = emptyList()) }
            return
        }
        pickerJob = viewModelScope.launch {
            delay(300) // wait for typing to pause
            _picker.update { it?.copy(isSearching = true) }
            val result = repository.searchCardNames(_draft.value.game, query)
            _picker.update { it?.copy(isSearching = false, names = result.names, offline = !result.online) }
        }
    }

    /** Looks up the versions of a card; null goes back to the names. */
    fun chooseName(name: String?) {
        pickerJob?.cancel()
        _picker.update { it?.copy(name = name, printings = null) }
        if (name == null) return
        pickerJob = viewModelScope.launch {
            val printings = repository.findPrintings(_draft.value.game, name)
            _picker.update { it?.copy(printings = if (it.isGiven) printings.filter { version -> version.ownedQuantity > 0 } else printings) }
        }
    }

    fun choosePrinting(printing: CardPrintingOption) {
        val isGiven = _picker.value?.isGiven ?: return
        closePicker()
        add(isGiven, printing.card, printing.setCode)
    }

    class Factory(private val app: BanishdApp) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = TradesViewModel(app.repository, app.syncManager, app.api) as T
    }
}
