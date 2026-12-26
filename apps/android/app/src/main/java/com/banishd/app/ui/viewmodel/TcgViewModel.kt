package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.BuildConfig
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.local.model.CollectionStats
import com.banishd.app.data.local.model.PreconCardDetail
import com.banishd.app.data.local.model.PreconWithSummary
import com.banishd.app.data.local.model.SetWithProgress
import com.banishd.app.data.model.CopyKind
import com.banishd.app.data.model.FuzzySearch
import com.banishd.app.data.model.ReleaseDateFilter
import com.banishd.app.data.model.SetCategoryClassifier
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.AppUpdateInfo
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.data.remote.GitHubUpdateChecker
import com.banishd.app.data.remote.PriceRequest
import com.banishd.app.data.repository.CardPrices
import com.banishd.app.data.repository.CardSearch
import com.banishd.app.data.repository.TcgRepository
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import com.banishd.app.data.sync.SyncStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.launch

/** After Clerk's sign-in screen: joining this device to the account. */
data class AccountFormState(val isBusy: Boolean = false, val error: String? = null)

enum class CardOwnershipFilter(val label: String) {
    ALL("All"),
    COLLECTED("Collected"),
    MISSING("Missing")
}

enum class CardSortOrder(override val label: String, override val shortLabel: String) : SortOption {
    NUMBER("Collector #", "#"),
    NAME_ASC("Name (A–Z)", "A–Z"),
    NAME_DESC("Name (Z–A)", "Z–A"),
    RARITY_DESC("Rarity (High → Low)", "Rarity"),
    PRICE_DESC("Price (High → Low)", "Price ↓"),
    PRICE_ASC("Price (Low → High)", "Price ↑"),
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

    private val _collectionSort = MutableStateFlow(EntrySort.DEFAULT)
    val collectionSort: StateFlow<EntrySort> = _collectionSort.asStateFlow()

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
        // Signed in before, but without a connection to join the account.
        if (syncManager.hasSession) joinAccount()
    }

    fun hideAccountSheet() {
        _isAccountSheetVisible.value = false
    }

    /** Call once the user has signed in. */
    fun joinAccount() {
        if (_accountForm.value.isBusy) return
        viewModelScope.launch {
            _accountForm.value = AccountFormState(isBusy = true)
            val result = syncManager.join()
            _accountForm.value = AccountFormState(error = result.exceptionOrNull()?.message)
            if (result.isSuccess) hideAccountSheet()
        }
    }

    private val _isProfileVisible = MutableStateFlow(false)
    val isProfileVisible: StateFlow<Boolean> = _isProfileVisible.asStateFlow()

    fun showProfile() {
        _isProfileVisible.value = true
    }

    fun hideProfile() {
        _isProfileVisible.value = false
        viewModelScope.launch {
            syncManager.accountChanged().onFailure { _statusBanner.value = it.message }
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

    /** Null while the user is not being asked whether to delete their account. */
    private val _accountDeletion = MutableStateFlow<AccountFormState?>(null)
    val accountDeletion: StateFlow<AccountFormState?> = _accountDeletion.asStateFlow()

    fun askToDeleteAccount() {
        _accountDeletion.value = AccountFormState()
    }

    fun cancelAccountDeletion() {
        if (_accountDeletion.value?.isBusy != true) _accountDeletion.value = null
    }

    fun deleteAccount() {
        if (_accountDeletion.value?.isBusy == true) return
        _accountDeletion.value = AccountFormState(isBusy = true)
        viewModelScope.launch {
            syncManager.deleteAccount()
                .onSuccess {
                    _accountDeletion.value = null
                    _statusBanner.value = "Your account and collection are deleted."
                }
                .onFailure { _accountDeletion.value = AccountFormState(error = it.message ?: "Please try again.") }
        }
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

    /** The sets the user has cards of; null while they are not known. */
    val startedSets: StateFlow<List<SetWithProgress>?> = combine(_selectedGame, _uniqueCardsOnly) { game, unique -> game to unique }
        .flatMapLatest { (game, unique) ->
            repository.observeSets(game, "").map { list ->
                val started = list.filter { it.collectedUniqueCount > 0 && !it.set.id.startsWith("custom:") }
                if (unique) started.map(UniqueCards::setProgress) else started
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    /** Single cards for the catalog's search. The previous results stay while there are no newer ones. */
    val cardSearch: StateFlow<CardSearch> = run {
        var game: TcgGame? = null
        var last = CardSearch()
        combine(_selectedGame, _setsQuery.map { it.trim() }.distinctUntilChanged()) { g, query -> g to query }
            .transformLatest { (newGame, query) ->
                if (newGame != game || query.length < 2) last = CardSearch()
                game = newGame
                if (query.length >= 2) {
                    emit(last.copy(isSearching = true))
                    delay(300) // wait for typing to pause
                    last = repository.searchCards(newGame, query)
                }
                emit(last)
            }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), CardSearch())
    }

    /** The user's copies of each card of the selected game, of any version, by normalized name. */
    val ownedByName: StateFlow<Map<String, Int>> = _selectedGame.flatMapLatest(repository::observeOwnedByName)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyMap())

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

    /** The cards that an entry of [ownedCards] stands for. */
    fun membersOf(cardId: String): List<String> = ownedVariantMembers[cardId]?.map { it.card.id } ?: listOf(cardId)

    /** What the entries of [ownedCards] cost, by card id; a condensed entry costs what its cheapest printing does. */
    val ownedPrices: StateFlow<Map<String, CardPrice>> = ownedCards
        .map { cards ->
            val members = ownedVariantMembers
            val game = cards.firstOrNull()?.card?.game ?: TcgGame.YUGIOH
            game to cards.associate { entry ->
                entry.card.id to (members[entry.card.id] ?: listOf(entry)).map { it.toPriceRequest() }
            }
        }
        .distinctUntilChanged()
        .flatMapLatest { (game, entries) ->
            repository.prices.observe(game, entries.values.flatten()).map { prices ->
                entries.mapNotNull { (id, printings) -> CardPrices.cheapest(printings.map(prices::get))?.let { id to it } }.toMap()
            }
        }
        .flowOn(Dispatchers.Default)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyMap())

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

    /** What the cards of the open set cost, by card id; a condensed entry costs what its cheapest printing does. */
    val activeSetPrices: StateFlow<Map<String, CardPrice>> = _activeSetId
        .flatMapLatest { setId -> if (setId == null) flowOf(emptyList()) else repository.observeCardsInSet(setId, "") }
        .map { cards -> cards.map { it.card.copy(isFavorite = false) } }
        .distinctUntilChanged()
        .combine(_uniqueCardsOnly) { cards, unique -> cards to unique }
        .flatMapLatest { (cards, unique) ->
            val requests = cards.associateWith { PriceRequest(it.id, it.name, foil = false) }
            val entries = if (unique) cards.groupBy { it.name }.values else cards.map(::listOf)
            repository.prices.observe(cards.firstOrNull()?.game ?: TcgGame.YUGIOH, requests.values).map { prices ->
                entries.flatMap { printings ->
                    val price = CardPrices.cheapest(printings.map { prices[requests[it]] })
                    if (price == null) emptyList() else printings.map { it.id to price }
                }.toMap()
            }
        }
        .flowOn(Dispatchers.Default)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyMap())

    private val matchingSetCards: Flow<List<CardWithCollection>> = combine(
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
    }

    val activeSetCards: StateFlow<List<CardWithCollection>> = combine(matchingSetCards, activeSetPrices, _setCardSort) { cards, prices, sort ->
        sortByPrice(cards, prices, sort)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val activePreconCards: StateFlow<List<PreconCardDetail>> = _activePreconId
        .flatMapLatest { preconId ->
            if (preconId == null) flowOf(emptyList()) else repository.observePreconCards(preconId)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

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

    fun updateCollectionSort(sort: EntrySort) {
        _collectionSort.value = sort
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

    fun showBanner(message: String) {
        _statusBanner.value = message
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

    /** With a [kind], changes the foil copies or the others. */
    fun adjustCardQuantity(cardId: String, delta: Int, kind: CopyKind? = null) {
        // A condensed entry adds to its base printing, but removing must take a copy that
        // is actually owned, which may be one of the variant printings.
        val targetId = if (delta < 0 && _uniqueCardsOnly.value) {
            val members = setVariantMembers[cardId] ?: ownedVariantMembers[cardId]
            members?.let { UniqueCards.cardIdToDecrement(cardId, it, kind) } ?: cardId
        } else {
            cardId
        }
        viewModelScope.launch {
            repository.adjustCardQuantity(targetId, delta, kind)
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
            _statusBanner.value = repository.removePreconFromCollection(preconId).fold(
                { "Removed 1 copy of precon from your collection." },
                { "Could not remove precon: ${it.localizedMessage ?: "Error"}" }
            )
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

    fun changeCustomPrecon(preconId: String, name: String, category: String, releaseYear: Int, cardLines: String) {
        viewModelScope.launch {
            repository.changeCustomPrecon(preconId, name, category, releaseYear, cardLines)
            _statusBanner.value = "Saved '${name.trim()}'."
        }
    }

    fun deleteCustomPrecon(preconId: String) {
        viewModelScope.launch {
            repository.deleteCustomPrecon(preconId)
            _statusBanner.value = "The deck is deleted."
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

        val comparator: Comparator<CardWithCollection> = when (sortOrder) {
            // By price they are sorted afterwards, and those that cost the same stay in this order.
            CardSortOrder.NUMBER, CardSortOrder.PRICE_DESC, CardSortOrder.PRICE_ASC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenBy { naturalNum(it.card.collectorNumber) }
                .thenBy { it.card.collectorNumber }
                .thenBy { it.card.name }
                .thenBy { it.card.id }

            CardSortOrder.NAME_ASC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenBy { it.card.name.lowercase() }

            CardSortOrder.NAME_DESC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenByDescending { it.card.name.lowercase() }

            CardSortOrder.RARITY_DESC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenByDescending { EntrySort.rarityRank(it.card.rarity) }
                .thenBy { naturalNum(it.card.collectorNumber) }
                .thenBy { it.card.name }

            CardSortOrder.OWNED_DESC -> compareByDescending<CardWithCollection> { it.card.isFavorite }
                .thenByDescending { it.ownedQuantity }
                .thenBy { naturalNum(it.card.collectorNumber) }
                .thenBy { it.card.name }
        }
        return cards.sortedWith(comparator)
    }

    companion object {
        /** Favourites stay first, and cards without a price come last. */
        internal fun sortByPrice(cards: List<CardWithCollection>, prices: Map<String, CardPrice>, sort: CardSortOrder): List<CardWithCollection> {
            val byAmount: Comparator<Double> = when (sort) {
                CardSortOrder.PRICE_DESC -> reverseOrder()
                CardSortOrder.PRICE_ASC -> naturalOrder()
                else -> return cards
            }
            return cards.sortedWith(
                compareByDescending<CardWithCollection> { it.card.isFavorite }.thenBy(nullsLast(byAmount)) { prices[it.card.id]?.amount }
            )
        }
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
