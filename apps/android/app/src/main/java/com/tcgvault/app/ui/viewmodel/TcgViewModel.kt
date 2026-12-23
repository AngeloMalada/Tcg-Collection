package com.tcgvault.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.tcgvault.app.BuildConfig
import com.tcgvault.app.data.local.model.CardListItem
import com.tcgvault.app.data.local.model.CardListQuantities
import com.tcgvault.app.data.local.model.CardWithCollection
import com.tcgvault.app.data.local.model.CollectionStats
import com.tcgvault.app.data.local.model.PreconCardDetail
import com.tcgvault.app.data.local.model.PreconWithSummary
import com.tcgvault.app.data.local.model.SetWithProgress
import com.tcgvault.app.data.model.CardListType
import com.tcgvault.app.data.model.FuzzySearch
import com.tcgvault.app.data.model.OwnListCard
import com.tcgvault.app.data.model.ReleaseDateFilter
import com.tcgvault.app.data.model.SetCategoryClassifier
import com.tcgvault.app.data.model.SharedCardList
import com.tcgvault.app.data.model.SharedCardListText
import com.tcgvault.app.data.model.SharedListLine
import com.tcgvault.app.data.model.SharedListLink
import com.tcgvault.app.data.model.SharedListView
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.AppUpdateInfo
import com.tcgvault.app.data.remote.GitHubUpdateChecker
import com.tcgvault.app.data.repository.CardPrintingOption
import com.tcgvault.app.data.repository.TcgRepository
import com.tcgvault.app.data.sync.AccountState
import com.tcgvault.app.data.sync.SyncManager
import com.tcgvault.app.data.sync.SyncStatus
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** The "Add card" sheet: search results, then the printings of the chosen card. */
data class AddCardUiState(
    val query: String = "",
    val isSearching: Boolean = false,
    val names: List<String> = emptyList(),
    /** The online search failed, so only cards already in the local catalog are shown. */
    val offline: Boolean = false,
    val selectedName: String? = null,
    val isLoadingPrintings: Boolean = false,
    val printings: List<CardPrintingOption> = emptyList()
)

/** A friend's list as shown on the Shared list screen, with the local catalog cards it mentions. */
data class SharedListState(
    val view: SharedListView,
    val cardsById: Map<String, CardWithCollection>
)

data class AccountFormState(val isBusy: Boolean = false, val error: String? = null)

enum class CardOwnershipFilter(val label: String) {
    ALL("All"),
    COLLECTED("Collected"),
    MISSING("Missing")
}

enum class CardSortOrder(val label: String, val shortLabel: String) {
    NUMBER("Collector #", "#"),
    NAME_ASC("Name (A–Z)", "A–Z"),
    NAME_DESC("Name (Z–A)", "Z–A"),
    RARITY_DESC("Rarity (High → Low)", "Rarity"),
    OWNED_DESC("Owned (Most First)", "Owned")
}

@OptIn(ExperimentalCoroutinesApi::class)
class TcgViewModel(
    private val repository: TcgRepository,
    private val syncManager: SyncManager,
    initialGame: TcgGame = TcgGame.YUGIOH,
    private val onGamePersisted: (TcgGame) -> Unit = {},
    initialUniqueCardsOnly: Boolean = false,
    private val onUniqueCardsOnlyPersisted: (Boolean) -> Unit = {},
    private val updateChecker: GitHubUpdateChecker = GitHubUpdateChecker()
) : ViewModel() {

    private val _selectedGame = MutableStateFlow(initialGame)
    val selectedGame: StateFlow<TcgGame> = _selectedGame.asStateFlow()

    private val _selectedCategory = MutableStateFlow<String?>(SetCategoryClassifier.defaultCategory(initialGame))
    val selectedCategory: StateFlow<String?> = _selectedCategory.asStateFlow()

    private val _setsQuery = MutableStateFlow("")
    val setsQuery: StateFlow<String> = _setsQuery.asStateFlow()

    private val _preconsQuery = MutableStateFlow("")
    val preconsQuery: StateFlow<String> = _preconsQuery.asStateFlow()

    private val _collectionQuery = MutableStateFlow("")
    val collectionQuery: StateFlow<String> = _collectionQuery.asStateFlow()

    private val _uniqueCardsOnly = MutableStateFlow(initialUniqueCardsOnly)
    /** Global setting: condense every printing of a card into a single entry. */
    val uniqueCardsOnly: StateFlow<Boolean> = _uniqueCardsOnly.asStateFlow()

    // Printings behind each condensed entry, used to route "-1" to a printing that is owned.
    @Volatile
    private var setVariantMembers: Map<String, List<CardWithCollection>> = emptyMap()

    @Volatile
    private var ownedVariantMembers: Map<String, List<CardWithCollection>> = emptyMap()

    private val _isSyncingCatalog = MutableStateFlow(false)
    val isSyncingCatalog: StateFlow<Boolean> = _isSyncingCatalog.asStateFlow()

    private val _statusBanner = MutableStateFlow<String?>(null)
    val statusBanner: StateFlow<String?> = _statusBanner.asStateFlow()

    // Active set detail state
    private val _activeSetId = MutableStateFlow<String?>(null)
    private val _setCardQuery = MutableStateFlow("")
    val setCardQuery: StateFlow<String> = _setCardQuery.asStateFlow()

    private val _setCardFilter = MutableStateFlow(CardOwnershipFilter.ALL)
    val setCardFilter: StateFlow<CardOwnershipFilter> = _setCardFilter.asStateFlow()

    private val _setCardSort = MutableStateFlow(CardSortOrder.NUMBER)
    val setCardSort: StateFlow<CardSortOrder> = _setCardSort.asStateFlow()

    private val _isLoadingSetCards = MutableStateFlow(false)
    val isLoadingSetCards: StateFlow<Boolean> = _isLoadingSetCards.asStateFlow()

    private val _setLoadError = MutableStateFlow<String?>(null)
    val setLoadError: StateFlow<String?> = _setLoadError.asStateFlow()

    // Active precon detail state
    private val _activePreconId = MutableStateFlow<String?>(null)
    private val _isAddingPreconId = MutableStateFlow<String?>(null)
    val isAddingPreconId: StateFlow<String?> = _isAddingPreconId.asStateFlow()

    private val _isLoadingPreconCards = MutableStateFlow(false)
    val isLoadingPreconCards: StateFlow<Boolean> = _isLoadingPreconCards.asStateFlow()

    // Want / trade lists
    private val _selectedListType = MutableStateFlow(CardListType.WANT)
    val selectedListType: StateFlow<CardListType> = _selectedListType.asStateFlow()

    // A friend's shared list (from a tcgvault:// link, the share menu or a paste)
    private val _sharedList = MutableStateFlow<SharedCardList?>(null)

    private val _isResolvingSharedList = MutableStateFlow(false)
    /** True while a compact link's printings are being looked up (possibly loading their sets). */
    val isResolvingSharedList: StateFlow<Boolean> = _isResolvingSharedList.asStateFlow()
    private val _sharedListTypeOverride = MutableStateFlow<CardListType?>(null)

    private val _isOpenSharedListSheetVisible = MutableStateFlow(false)
    val isOpenSharedListSheetVisible: StateFlow<Boolean> = _isOpenSharedListSheetVisible.asStateFlow()

    private val _availableUpdate = MutableStateFlow<AppUpdateInfo?>(null)
    val availableUpdate: StateFlow<AppUpdateInfo?> = _availableUpdate.asStateFlow()

    init {
        viewModelScope.launch {
            repository.ensureSeeded()
            syncCatalogInBackground()
            // After the catalog, so favourites and decks from the account have something to attach to.
            syncManager.start()
        }
        viewModelScope.launch {
            val update = updateChecker.checkForUpdate(BuildConfig.VERSION_NAME)
            if (update != null) {
                _availableUpdate.value = update
            }
        }
    }

    // --- Account ---

    val account: StateFlow<AccountState> = syncManager.account
    val syncStatus: StateFlow<SyncStatus> = syncManager.status

    private val _isAccountSheetVisible = MutableStateFlow(false)
    val isAccountSheetVisible: StateFlow<Boolean> = _isAccountSheetVisible.asStateFlow()

    private val _accountForm = MutableStateFlow(AccountFormState())
    val accountForm: StateFlow<AccountFormState> = _accountForm.asStateFlow()

    fun showAccountSheet() {
        _accountForm.value = AccountFormState()
        _isAccountSheetVisible.value = true
    }

    fun hideAccountSheet() {
        _isAccountSheetVisible.value = false
    }

    fun submitAccount(username: String, password: String, createAccount: Boolean) {
        if (_accountForm.value.isBusy) return
        viewModelScope.launch {
            _accountForm.value = AccountFormState(isBusy = true)
            val result =
                if (createAccount) syncManager.register(username, password) else syncManager.signIn(username, password)
            _accountForm.value = AccountFormState(error = result.exceptionOrNull()?.message)
            if (result.isSuccess) hideAccountSheet()
        }
    }

    fun syncNow() = syncManager.requestSync()

    /** Why signing out failed, while the user decides whether to go ahead and lose unsaved changes. */
    private val _signOutProblem = MutableStateFlow<String?>(null)
    val signOutProblem: StateFlow<String?> = _signOutProblem.asStateFlow()

    fun signOut(discardUnsaved: Boolean = false) {
        _signOutProblem.value = null
        viewModelScope.launch {
            syncManager.signOut(discardUnsaved)
                .onSuccess { _statusBanner.value = "Signed out. Your collection is safe in your account." }
                .onFailure { _signOutProblem.value = it.message ?: "Your latest changes could not be saved." }
        }
    }

    fun cancelSignOut() {
        _signOutProblem.value = null
    }

    fun dismissUpdateDialog() {
        _availableUpdate.value = null
    }

    private suspend fun syncCatalogInBackground() {
        if (_isSyncingCatalog.value) return
        _isSyncingCatalog.value = true
        repository.syncAllCatalogSets()
        _isSyncingCatalog.value = false
    }

    val sets: StateFlow<List<SetWithProgress>> = combine(_selectedGame, _setsQuery, _uniqueCardsOnly) { game, query, unique ->
        Triple(game, query, unique)
    }.flatMapLatest { (game, query, unique) ->
        repository.observeSets(game, "").map { list ->
            val today = ReleaseDateFilter.todayIso()
            list.filter { ReleaseDateFilter.isReleased(it.set.releaseDate, today) }
                .let { released -> FuzzySearch.filter(released, query) { listOf(it.set.name, it.set.code) } }
                .let { released -> if (unique) released.map(UniqueCards::setProgress) else released }
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val precons: StateFlow<List<PreconWithSummary>> = combine(_selectedGame, _setsQuery) { game, query ->
        game to query
    }.flatMapLatest { (game, query) ->
        repository.observePrecons(game, "").map { precons ->
            FuzzySearch.filter(precons, query) { listOf(it.precon.name, it.precon.category, it.precon.setCode) }
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val ownedCards: StateFlow<List<CardWithCollection>> = combine(_selectedGame, _collectionQuery, _uniqueCardsOnly) { game, query, unique ->
        Triple(game, query, unique)
    }.flatMapLatest { (game, query, unique) ->
        repository.observeOwnedCards(game, "").map { allCards ->
            val cards = FuzzySearch.filter(allCards, query) { listOf(it.card.name, it.setName, it.setCode) }
            if (unique) {
                val condensed = UniqueCards.condense(cards)
                ownedVariantMembers = condensed.membersByRepresentativeId
                condensed.cards
            } else {
                ownedVariantMembers = emptyMap()
                cards
            }
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val stats: StateFlow<CollectionStats> = combine(repository.observeCollectionStats(), _uniqueCardsOnly) { stats, unique ->
        if (unique) UniqueCards.stats(stats) else stats
    }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), CollectionStats())

    val activeSet: StateFlow<SetWithProgress?> = combine(_activeSetId, _uniqueCardsOnly) { setId, unique ->
        setId to unique
    }
        .flatMapLatest { (setId, unique) ->
            if (setId == null) {
                flowOf(null)
            } else {
                repository.observeSet(setId).map { progress ->
                    if (unique && progress != null) UniqueCards.setProgress(progress) else progress
                }
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val activeSetCards: StateFlow<List<CardWithCollection>> = combine(
        _activeSetId,
        _setCardQuery,
        _setCardFilter,
        _setCardSort,
        _uniqueCardsOnly
    ) { setId, query, ownershipFilter, sortOrder, unique ->
        SetCardsParams(setId, query, ownershipFilter, sortOrder, unique)
    }.flatMapLatest { (setId, query, ownershipFilter, sortOrder, unique) ->
        if (setId == null) {
            flowOf(emptyList())
        } else {
            repository.observeCardsInSet(setId, "").map { setCards ->
                val allCards = FuzzySearch.filterKeepingOrder(setCards, query) {
                    listOf(it.card.name, it.card.collectorNumber, it.card.cardType)
                }
                val cards = if (unique) {
                    val condensed = UniqueCards.condense(allCards)
                    setVariantMembers = condensed.membersByRepresentativeId
                    condensed.cards
                } else {
                    setVariantMembers = emptyMap()
                    allCards
                }
                val filtered = when (ownershipFilter) {
                    CardOwnershipFilter.ALL -> cards
                    CardOwnershipFilter.COLLECTED -> cards.filter { it.isCollected }
                    CardOwnershipFilter.MISSING -> cards.filter { !it.isCollected }
                }
                sortSetCards(filtered, sortOrder)
            }
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val activePreconCards: StateFlow<List<PreconCardDetail>> = _activePreconId
        .flatMapLatest { preconId ->
            if (preconId == null) flowOf(emptyList()) else repository.observePreconCards(preconId)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val listItems: StateFlow<List<CardListItem>> = combine(_selectedGame, _selectedListType) { game, type ->
        game to type
    }.flatMapLatest { (game, type) ->
        repository.observeListItems(type, game)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** Want / trade quantities for every listed card, keyed by card id, for the card detail sheet. */
    val listQuantities: StateFlow<Map<String, CardListQuantities>> = repository.observeListQuantities()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyMap())

    /** The friend's list currently open on the Shared list screen, or null when none is open or it could not be read. */
    val sharedList: StateFlow<SharedListState?> = combine(
        _sharedList,
        _sharedListTypeOverride,
        _selectedGame
    ) { list, typeOverride, game ->
        Triple(list, typeOverride, game)
    }.flatMapLatest { (list, typeOverride, selected) ->
        if (list == null || list.lines.isEmpty()) {
            flowOf<SharedListState?>(null)
        } else flow<SharedListState?> {
            _isResolvingSharedList.value = true
            val shared = try {
                repository.resolveSharedList(list, selected)
            } finally {
                _isResolvingSharedList.value = false
            }
            emitAll(sharedListStateFlow(shared, typeOverride, selected))
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    private fun sharedListStateFlow(
        shared: SharedCardList,
        typeOverride: CardListType?,
        selected: TcgGame
    ): Flow<SharedListState?> {
        return run {
            // A list with no type in its header is most often someone's trade binder.
            val theirType = typeOverride ?: shared.listType ?: CardListType.TRADE
            val game = shared.game ?: selected
            combine(
                repository.observeListItems(CardListType.WANT, game),
                repository.observeListItems(CardListType.TRADE, game),
                repository.observeOwnedCards(game, ""),
                repository.observeCardsByNames(game, shared.lines.map { it.name })
            ) { want, trade, owned, catalog ->
                val view = SharedListView.build(
                    shared = shared,
                    theirListType = theirType,
                    game = game,
                    myWantList = want.map { it.toOwnListCard() },
                    myTradeList = trade.map { it.toOwnListCard() },
                    myCollection = owned.map { it.toOwnListCard(it.ownedQuantity) },
                    localCatalog = catalog.map { it.toOwnListCard(it.ownedQuantity) }
                )
                SharedListState(view, catalog.associateBy { it.card.id })
            }
        }
    }

    // --- Adding a card to a list from search ---

    private val _addCard = MutableStateFlow<AddCardUiState?>(null)
    /** The "Add card" sheet's state, or null while it is closed. */
    val addCard: StateFlow<AddCardUiState?> = _addCard.asStateFlow()

    private var addCardJob: Job? = null

    fun openAddCard() {
        _addCard.value = AddCardUiState()
    }

    fun closeAddCard() {
        addCardJob?.cancel()
        _addCard.value = null
    }

    fun updateAddCardQuery(query: String) {
        val current = _addCard.value ?: return
        _addCard.value = current.copy(query = query, selectedName = null, printings = emptyList())
        addCardJob?.cancel()
        if (query.trim().length < 2) {
            _addCard.value = _addCard.value?.copy(names = emptyList(), isSearching = false)
            return
        }
        val game = _selectedGame.value
        addCardJob = viewModelScope.launch {
            delay(300) // wait for typing to pause before searching online
            _addCard.value = _addCard.value?.copy(isSearching = true)
            val result = repository.searchCardNames(game, query)
            _addCard.value = _addCard.value?.copy(isSearching = false, names = result.names, offline = !result.online)
        }
    }

    fun selectAddCardName(name: String) {
        val current = _addCard.value ?: return
        _addCard.value = current.copy(selectedName = name, isLoadingPrintings = true, printings = emptyList())
        addCardJob?.cancel()
        val game = _selectedGame.value
        addCardJob = viewModelScope.launch {
            val printings = repository.findPrintings(game, name)
            _addCard.value = _addCard.value?.copy(isLoadingPrintings = false, printings = printings)
        }
    }

    fun backToAddCardResults() {
        addCardJob?.cancel()
        _addCard.value = _addCard.value?.copy(selectedName = null, printings = emptyList(), isLoadingPrintings = false)
    }

    /** Adds the selected card: [printing] null means any version. */
    fun addCardToList(printing: CardPrintingOption?, foil: Boolean, quantity: Int) {
        val name = _addCard.value?.selectedName ?: return
        val listType = _selectedListType.value
        val game = _selectedGame.value
        viewModelScope.launch {
            repository.addToList(listType, game, name, printing?.card, foil, quantity)
            val version = printing?.let { " (${it.setCode} #${it.card.collectorNumber})" } ?: ""
            _statusBanner.value = "Added $quantity× $name$version to your ${listType.label.lowercase()}."
        }
        closeAddCard()
    }

    fun adjustListItem(item: CardListItem, delta: Int) {
        viewModelScope.launch {
            repository.adjustListItem(item, delta)
        }
    }

    fun selectListType(type: CardListType) {
        _selectedListType.value = type
    }

    fun adjustListQuantity(cardId: String, listType: CardListType, delta: Int) {
        viewModelScope.launch {
            repository.adjustListQuantity(cardId, listType, delta)
        }
    }

    /** The open list (for the selected game) as plain text, one card per line. */
    fun listTextForCurrentList(): String? {
        val items = listItems.value
        if (items.isEmpty()) return null
        return SharedCardListText.format(
            listType = _selectedListType.value,
            game = _selectedGame.value,
            lines = items.map { it.toSharedLine() }
        )
    }

    /** A short message carrying a link that opens the open list in a friend's app. */
    fun linkMessageForCurrentList(): String? {
        val items = listItems.value
        if (items.isEmpty()) return null
        val type = _selectedListType.value
        val count = items.sumOf { it.listQuantity }
        val link = SharedListLink.encode(type, _selectedGame.value, items.map { it.toSharedLine() })
        return "My ${type.label.lowercase()} for ${_selectedGame.value.displayName} ($count card${if (count == 1) "" else "s"}):\n$link"
    }

    /**
     * Opens a friend's list from a tcgvault:// link, a message containing one, or plain list text.
     * Returns false when nothing in [raw] could be read as a list.
     */
    fun openSharedList(raw: String): Boolean {
        val list = SharedListLink.readList(raw)
        if (list.lines.isEmpty()) {
            _statusBanner.value = "Couldn't read a card list from that."
            return false
        }
        _sharedList.value = list
        _sharedListTypeOverride.value = null
        _isOpenSharedListSheetVisible.value = false
        return true
    }

    fun setSharedListType(type: CardListType) {
        _sharedListTypeOverride.value = type
    }

    fun showOpenSharedListSheet() {
        _isOpenSharedListSheetVisible.value = true
    }

    fun hideOpenSharedListSheet() {
        _isOpenSharedListSheetVisible.value = false
    }

    private fun CardWithCollection.toOwnListCard(quantity: Int) =
        OwnListCard(card.id, card.name, quantity, setCode, card.collectorNumber)

    private fun CardListItem.toOwnListCard() =
        OwnListCard(card?.id ?: entryKey, cardName, listQuantity, setCode.orEmpty(), card?.collectorNumber.orEmpty())

    private fun CardListItem.toSharedLine() = SharedListLine(
        quantity = listQuantity,
        name = cardName,
        setCode = if (card != null) setCode else null,
        collectorNumber = card?.collectorNumber,
        foil = foil
    )

    fun selectGame(game: TcgGame) {
        if (_selectedGame.value != game) {
            _selectedGame.value = game
            _selectedCategory.value = SetCategoryClassifier.defaultCategory(game)
            onGamePersisted(game)
        }
    }

    fun selectCategory(category: String?) {
        _selectedCategory.value = category
    }

    fun updateSetsQuery(query: String) {
        _setsQuery.value = query
    }

    fun updatePreconsQuery(query: String) {
        _preconsQuery.value = query
    }

    fun updateCollectionQuery(query: String) {
        _collectionQuery.value = query
    }

    fun updateSetCardQuery(query: String) {
        _setCardQuery.value = query
    }

    fun updateSetCardFilter(filter: CardOwnershipFilter) {
        _setCardFilter.value = filter
    }

    fun updateSetCardSort(sortOrder: CardSortOrder) {
        _setCardSort.value = sortOrder
    }

    fun setUniqueCardsOnly(enabled: Boolean) {
        if (_uniqueCardsOnly.value != enabled) {
            _uniqueCardsOnly.value = enabled
            onUniqueCardsOnlyPersisted(enabled)
        }
    }

    fun dismissBanner() {
        _statusBanner.value = null
    }

    fun syncAllCatalogSets() {
        if (_isSyncingCatalog.value) return
        viewModelScope.launch {
            _isSyncingCatalog.value = true
            _statusBanner.value = null
            val result = repository.syncAllCatalogSets()
            result.onSuccess { count ->
                _statusBanner.value = "Synced $count official MTG & Yu-Gi-Oh! sets."
            }.onFailure { err ->
                _statusBanner.value = "Offline or sync failed: ${err.localizedMessage ?: "Check connection"}"
            }
            _isSyncingCatalog.value = false
        }
    }

    fun openSet(setId: String) {
        _activeSetId.value = setId
        _setCardQuery.value = ""
        _setCardFilter.value = CardOwnershipFilter.ALL
        _setLoadError.value = null
        viewModelScope.launch {
            _isLoadingSetCards.value = true
            val result = repository.ensureSetCardsLoaded(setId)
            result.onFailure { err ->
                _setLoadError.value = "Could not load cards: ${err.localizedMessage ?: "Offline"}"
            }
            _isLoadingSetCards.value = false
        }
    }

    fun onCardQuickAdd(cardId: String) {
        viewModelScope.launch {
            repository.toggleOrAddCard(cardId)
        }
    }

    fun adjustCardQuantity(cardId: String, delta: Int) {
        // A condensed entry adds to its base printing, but removing must take a copy that
        // is actually owned, which may be one of the variant printings.
        val targetId = if (delta < 0 && _uniqueCardsOnly.value) {
            val members = setVariantMembers[cardId] ?: ownedVariantMembers[cardId]
            members?.let { UniqueCards.cardIdToDecrement(cardId, it) } ?: cardId
        } else {
            cardId
        }
        viewModelScope.launch {
            repository.adjustCardQuantity(targetId, delta)
        }
    }

    fun setCardQuantity(cardId: String, quantity: Int) {
        viewModelScope.launch {
            repository.setCardQuantity(cardId, quantity)
        }
    }

    fun toggleSetFavorite(setId: String) {
        viewModelScope.launch {
            repository.toggleSetFavorite(setId)
        }
    }

    fun togglePreconFavorite(preconId: String) {
        viewModelScope.launch {
            repository.togglePreconFavorite(preconId)
        }
    }

    fun toggleCardFavorite(cardId: String) {
        viewModelScope.launch {
            repository.toggleCardFavorite(cardId)
        }
    }

    fun selectPreconForDetail(preconId: String?) {
        _activePreconId.value = preconId
        if (preconId != null) {
            viewModelScope.launch {
                _isLoadingPreconCards.value = true
                repository.ensurePreconCardsLoaded(preconId)
                _isLoadingPreconCards.value = false
            }
        }
    }

    fun addPreconToCollection(preconId: String) {
        if (_isAddingPreconId.value != null) return
        viewModelScope.launch {
            _isAddingPreconId.value = preconId
            val result = repository.addPreconToCollection(preconId)
            result.onSuccess {
                _statusBanner.value = "Added precon and its cards to your collection!"
            }.onFailure { err ->
                _statusBanner.value = "Could not add precon: ${err.localizedMessage ?: "Error"}"
            }
            _isAddingPreconId.value = null
        }
    }

    fun removePreconFromCollection(preconId: String) {
        viewModelScope.launch {
            repository.removePreconFromCollection(preconId)
            _statusBanner.value = "Removed 1 copy of precon from your collection."
        }
    }

    fun createCustomPrecon(
        name: String,
        game: TcgGame,
        category: String,
        releaseYear: Int,
        cardLines: String,
        addImmediately: Boolean
    ) {
        viewModelScope.launch {
            repository.createAndAddCustomPrecon(
                name = name,
                game = game,
                category = category,
                releaseYear = releaseYear,
                cardLines = cardLines,
                addImmediatelyToCollection = addImmediately
            )
            _statusBanner.value = if (addImmediately) {
                "Created & added '$name' to your collection!"
            } else {
                "Saved custom precon '$name'."
            }
        }
    }

    private data class SetCardsParams(
        val setId: String?,
        val query: String,
        val ownershipFilter: CardOwnershipFilter,
        val sortOrder: CardSortOrder,
        val uniqueOnly: Boolean
    )

    private fun sortSetCards(
        cards: List<CardWithCollection>,
        sortOrder: CardSortOrder
    ): List<CardWithCollection> {
        fun naturalNum(raw: String): Int =
            Regex("\\d+").find(raw)?.value?.toIntOrNull() ?: Int.MAX_VALUE

        fun rarityRank(rarity: String): Int {
            val r = rarity.trim().lowercase()
            return when {
                r.contains("quarter century") || r.contains("starlight") || r.contains("ghost") -> 7
                r.contains("mythic") || r.contains("secret") || r.contains("collector") || r.contains("ultimate") -> 6
                r.contains("special") || r.contains("bonus") || r.contains("timeshifted") -> 5
                r.contains("ultra") -> 5
                r.contains("super") -> 4
                r.contains("rare") && !r.contains("uncommon") -> 3
                r.contains("uncommon") -> 2
                else -> 1
            }
        }

        val comparator: Comparator<CardWithCollection> = when (sortOrder) {
            CardSortOrder.NUMBER -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenBy { naturalNum(it.card.collectorNumber) }
                .thenBy { it.card.collectorNumber }
                .thenBy { it.card.name }

            CardSortOrder.NAME_ASC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenBy { it.card.name.lowercase() }

            CardSortOrder.NAME_DESC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenByDescending { it.card.name.lowercase() }

            CardSortOrder.RARITY_DESC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenByDescending { rarityRank(it.card.rarity) }
                .thenBy { naturalNum(it.card.collectorNumber) }
                .thenBy { it.card.name }

            CardSortOrder.OWNED_DESC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenByDescending { it.ownedQuantity }
                .thenBy { naturalNum(it.card.collectorNumber) }
                .thenBy { it.card.name }
        }
        return cards.sortedWith(comparator)
    }

    class Factory(
        private val repository: TcgRepository,
        private val syncManager: SyncManager,
        private val initialGame: TcgGame = TcgGame.YUGIOH,
        private val onGamePersisted: (TcgGame) -> Unit = {},
        private val initialUniqueCardsOnly: Boolean = false,
        private val onUniqueCardsOnlyPersisted: (Boolean) -> Unit = {}
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return TcgViewModel(
                repository,
                syncManager,
                initialGame,
                onGamePersisted,
                initialUniqueCardsOnly,
                onUniqueCardsOnlyPersisted
            ) as T
        }
    }
}
