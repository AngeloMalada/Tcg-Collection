package com.banishd.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.banishd.app.data.local.entity.CardListEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.model.CardListItem
import com.banishd.app.data.local.model.CardListWithCount
import com.banishd.app.data.local.model.CardOnList
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.ListedCard
import com.banishd.app.data.model.OwnedMetaDeck
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.TradeMatch
import com.banishd.app.data.model.listAsText
import com.banishd.app.data.remote.ApiCard
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.ApiException
import com.banishd.app.data.remote.ApiList
import com.banishd.app.data.remote.ApiListEntry
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.data.remote.OpenedList
import com.banishd.app.data.remote.OthersLists
import com.banishd.app.data.remote.PriceRequest
import com.banishd.app.data.repository.CardPrintingOption
import com.banishd.app.data.repository.TcgRepository
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncManager
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.UUID

/** The "Add card" sheet: search results, then the printings of the chosen card. */
data class AddCardUiState(
    val list: CardListEntity,
    val query: String = "",
    val isSearching: Boolean = false,
    val names: List<String> = emptyList(),
    /** The online search failed, so only cards already in the local catalog are shown. */
    val offline: Boolean = false,
    val selectedName: String? = null,
    val isLoadingPrintings: Boolean = false,
    val printings: List<CardPrintingOption> = emptyList()
)

/** Lists of other people. [lists] is null until they have been loaded once. */
data class OthersListsState(val lists: OthersLists? = null, val isLoading: Boolean = false, val error: String? = null)

/** A card on someone else's list, next to what the user has of it. */
data class TheirCard(val entry: ApiListEntry, val match: TradeMatch)

sealed interface OpenListState {
    val listId: String?
        get() = when (this) {
            is Own -> list.id
            is Theirs -> list.id
            else -> null
        }

    /** The name of the list and its cards as text, one per line. */
    fun asText(): Pair<String, String>? = when (this) {
        is Own -> list.name to listAsText(items.map { ListedCard(it.cardName, it.listQuantity) })
        is Theirs -> list.name to listAsText(cards.map { (it) -> ListedCard(it.cardName, it.quantity) })
        else -> null
    }

    data object Loading : OpenListState

    /** Works without a connection. */
    data class Own(val list: CardListEntity, val items: List<CardListItem>) : OpenListState
    data class Theirs(val list: ApiList, val cards: List<TheirCard>) : OpenListState
    data class Unavailable(val title: String, val message: String, val canSignIn: Boolean = false, val canRetry: Boolean = false) :
        OpenListState
}

/** A card in any version, and its [printings] once they are known. */
data class CardVersions(val name: String, val printings: List<CardPrintingOption>? = null)

/** The sheet that makes or changes a list. Who it is shared with is only known online. */
data class ListFormState(
    /** Null for a new list. */
    val list: CardListEntity?,
    val game: TcgGame,
    /** The tournament deck a new list is made from. */
    val deck: OwnedMetaDeck? = null,
    /** Whether it starts out with only the cards the user lacks. */
    val missingOnly: Boolean = false,
    val isSaving: Boolean = false,
    /** Null until known, and when that failed ([peopleError]). */
    val people: List<String>? = null,
    val peopleError: String? = null,
    val query: String = "",
    val found: List<String>? = null,
    val searchError: String? = null
)

@OptIn(ExperimentalCoroutinesApi::class)
class ListsViewModel(
    private val repository: TcgRepository,
    private val syncManager: SyncManager,
    private val api: ApiClient
) : ViewModel() {

    val account: StateFlow<AccountState> = syncManager.account
    private val isSignedIn get() = account.value is AccountState.SignedIn

    private val _message = MutableStateFlow<String?>(null)
    /** Something to tell the user in passing. */
    val message: StateFlow<String?> = _message.asStateFlow()

    fun dismissMessage() {
        _message.value = null
    }

    // --- Overview ---

    fun ownLists(game: TcgGame): Flow<List<CardListWithCount>?> = repository.observeLists(game)

    private val _others = MutableStateFlow(OthersListsState())
    val others: StateFlow<OthersListsState> = _others.asStateFlow()

    fun refreshOthers() {
        if (!isSignedIn) {
            _others.value = OthersListsState()
            return
        }
        viewModelScope.launch {
            _others.value = _others.value.copy(isLoading = true)
            _others.value = syncManager.asUser { api.othersLists(it) }.fold(
                onSuccess = { OthersListsState(it) },
                onFailure = { _others.value.copy(isLoading = false, error = it.message) }
            )
        }
    }

    // --- The open list ---

    private sealed interface Fetched {
        data object Waiting : Fetched
        data class Found(val opened: OpenedList) : Fetched
        data class Failed(val state: OpenListState.Unavailable) : Fetched
    }

    private val openId = MutableStateFlow<String?>(null)
    private val fetched = MutableStateFlow<Fetched>(Fetched.Waiting)
    private var openJob: Job? = null

    val openList: StateFlow<OpenListState> = openId.flatMapLatest { id ->
        if (id == null) return@flatMapLatest flowOf(OpenListState.Loading)
        repository.observeList(id).flatMapLatest { own ->
            if (own != null) repository.observeListItems(id).map { OpenListState.Own(own, it) } else notOwn()
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), OpenListState.Loading)

    private val _sort = MutableStateFlow(EntrySort.DEFAULT)
    /** How the cards on every list are sorted. */
    val sort: StateFlow<EntrySort> = _sort.asStateFlow()

    fun updateSort(sort: EntrySort) {
        _sort.value = sort
    }

    /** What the cards on an open list of the user cost. Those of others come with their price. */
    val prices: StateFlow<Map<PriceRequest, CardPrice>> = openList
        .map { state -> (state as? OpenListState.Own)?.let { own -> own.list.game to own.items.map { it.toPriceRequest() }.toSet() } }
        .distinctUntilChanged()
        .flatMapLatest { wanted ->
            if (wanted == null) flowOf(emptyMap()) else repository.prices.observe(wanted.first, wanted.second)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyMap())

    private fun notOwn(): Flow<OpenListState> = fetched.flatMapLatest { state ->
        when (state) {
            Fetched.Waiting -> flowOf(OpenListState.Loading)
            is Fetched.Failed -> flowOf(state.state)
            is Fetched.Found -> {
                val (list, entries) = state.opened
                repository.observeMyCards(list.game).map { mine ->
                    val cards = entries.map { TheirCard(it, mine.compare(list.type, it.cardName)) }
                    OpenListState.Theirs(list, cards.sortedWith(compareBy(TradeMatch.bestFirst) { it.match }))
                }
            }
        }
    }

    /** Shows a list from this device, or asks the server for it: again when the user signs in. */
    fun open(id: String) {
        openJob?.cancel()
        fetched.value = Fetched.Waiting
        openId.value = id
        openJob = viewModelScope.launch {
            combine(repository.observeList(id).map { it != null }, account) { isOwn, account -> isOwn to account }
                .distinctUntilChanged()
                .collectLatest { (isOwn, account) -> if (!isOwn && account != AccountState.Loading) fetch(id) }
        }
    }

    fun retry() {
        openId.value?.let(::open)
    }

    private suspend fun fetch(id: String) {
        fetched.value = Fetched.Waiting
        val result = syncManager.withToken { api.openList(it, id) }
        val opened = result.getOrNull()
        if (opened?.list?.mine == true) {
            // Made on another device just now: it shows up as an own list once it is here.
            syncManager.syncNow().onFailure { fetched.value = Fetched.Failed(couldNotLoad(it)) }
            return
        }
        fetched.value = if (opened != null) Fetched.Found(opened) else Fetched.Failed(explain(result.exceptionOrNull()))
    }

    private fun explain(error: Throwable?): OpenListState.Unavailable = when ((error as? ApiException)?.status) {
        403 -> OpenListState.Unavailable(
            title = "This is a private list",
            message = if (isSignedIn) "Only people its owner chose can see it. Ask them to share it with you."
            else "Only people its owner chose can see it. If it was shared with you, sign in to open it.",
            canSignIn = !isSignedIn
        )
        404 -> OpenListState.Unavailable("List not found", "This list does not exist any more.")
        else -> couldNotLoad(error)
    }

    private fun couldNotLoad(error: Throwable?) =
        OpenListState.Unavailable("Could not open the list", error?.message ?: "Please try again.", canRetry = true)

    fun setFollowing(list: ApiList, following: Boolean) {
        val before = fetched.value as? Fetched.Found ?: return
        fetched.value = Fetched.Found(before.opened.copy(list = list.copy(following = following)))
        viewModelScope.launch {
            syncManager.asUser { if (following) api.follow(it, list.id) else api.unfollow(it, list.id) }
                .onSuccess { if (following) _message.value = "You follow ${list.name} now. Find it on the Lists tab." }
                .onFailure {
                    if (openId.value == list.id) fetched.value = before
                    _message.value = it.message
                }
        }
    }

    fun adjustListItem(listId: String, item: CardListItem, delta: Int) {
        viewModelScope.launch { repository.adjustListItem(listId, item, delta) }
    }

    /** Uploads the latest changes, so whoever gets the link sees them. */
    fun prepareSharing(list: CardListEntity) {
        syncManager.requestSync()
        if (!list.isPublic) _message.value = "Only people the list is shared with can open the link."
    }

    // --- Card details ---

    fun listsOf(card: TcgCardEntity): Flow<List<CardOnList>> = repository.observeListsOfCard(card)

    fun adjustCardOnList(card: TcgCardEntity, listId: String, delta: Int) {
        viewModelScope.launch { repository.adjustCardOnList(card, listId, delta) }
    }

    private val detailCardId = MutableStateFlow<String?>(null)
    /** The card whose details are open. */
    val detailCard: StateFlow<CardWithCollection?> = detailCardId
        .flatMapLatest { id -> if (id == null) flowOf(null) else repository.observeCard(id) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun showDetails(card: ApiCard) {
        viewModelScope.launch {
            repository.saveCard(card.toEntity())
            detailCardId.value = card.id
        }
    }

    /** Shows the details of a card from this device. */
    fun showDetails(cardId: String) {
        detailCardId.value = cardId
    }

    private val _versions = MutableStateFlow<CardVersions?>(null)
    /** The printings to choose from after opening a card in any version. */
    val versions: StateFlow<CardVersions?> = _versions.asStateFlow()
    private var versionsJob: Job? = null

    fun showVersions(game: TcgGame, name: String) {
        versionsJob?.cancel()
        _versions.value = CardVersions(name)
        versionsJob = viewModelScope.launch {
            val printings = repository.findPrintings(game, name)
            val only = printings.singleOrNull()
            if (only != null) chooseVersion(only) else _versions.value = CardVersions(name, printings)
        }
    }

    fun chooseVersion(printing: CardPrintingOption) {
        closeVersions()
        viewModelScope.launch {
            repository.saveCard(printing.card)
            showDetails(printing.card.id)
        }
    }

    /** Adds a copy of a version to the collection. The versions stay open, for more. */
    fun addVersion(printing: CardPrintingOption) {
        viewModelScope.launch {
            repository.addFoundCard(printing.card)
            _versions.value = _versions.value?.let { open ->
                open.copy(printings = open.printings?.map { if (it.card.id == printing.card.id) it.copy(ownedQuantity = it.ownedQuantity + 1) else it })
            }
        }
    }

    fun closeVersions() {
        versionsJob?.cancel()
        _versions.value = null
    }

    fun hideDetails() {
        detailCardId.value = null
    }

    // --- Making and changing lists ---

    private val _form = MutableStateFlow<ListFormState?>(null)
    val form: StateFlow<ListFormState?> = _form.asStateFlow()

    private var savedPeople: List<String> = emptyList()
    private var peopleJob: Job? = null

    fun openForm(game: TcgGame, list: CardListEntity? = null) {
        savedPeople = emptyList()
        _form.value = ListFormState(list, list?.game ?: game, people = if (list == null) emptyList() else null)
    }

    /** For a new list with the cards of a deck. */
    fun openForm(deck: OwnedMetaDeck, missingOnly: Boolean = false) {
        openForm(deck.game)
        _form.value = _form.value?.copy(deck = deck, missingOnly = missingOnly)
    }

    fun closeForm() {
        peopleJob?.cancel()
        _form.value = null
    }

    /** Loads who the list is shared with and whom it could be. Call when the form opens signed in. */
    fun loadPeople() {
        val form = _form.value ?: return
        searchPeople(form.query)
        if (form.list == null || form.people != null) return
        viewModelScope.launch {
            _form.value = _form.value?.copy(peopleError = null)
            syncManager.syncNow() // the server has to know the list
            val result = syncManager.asUser { api.sharedWith(it, form.list.id) }
            if (_form.value?.list?.id != form.list.id) return@launch
            result.onSuccess { savedPeople = it }
            _form.value = _form.value?.copy(people = result.getOrNull(), peopleError = result.exceptionOrNull()?.message)
        }
    }

    fun searchPeople(query: String) {
        _form.value = _form.value?.copy(query = query)
        peopleJob?.cancel()
        peopleJob = viewModelScope.launch {
            if (query.isNotBlank()) delay(250)
            val result = syncManager.asUser { api.findPeople(it, query.trim()) }
            _form.value = _form.value?.copy(found = result.getOrNull(), searchError = result.exceptionOrNull()?.message)
        }
    }

    fun togglePerson(name: String) {
        val people = _form.value?.people ?: return
        _form.value = _form.value?.copy(people = if (name in people) people - name else people + name)
    }

    /**
     * Saves the list on this device at once; whom it is shared with needs a connection. A list made
     * from a deck gets its cards. With [missingOnly] it shows those the user lacks, now and later.
     */
    fun saveList(
        name: String,
        type: CardListType,
        isPublic: Boolean,
        missingOnly: Boolean,
        onCreated: (String) -> Unit
    ) {
        val form = _form.value ?: return
        if (form.isSaving || name.isBlank()) return
        _form.value = form.copy(isSaving = true)
        viewModelScope.launch {
            val list = (form.list ?: CardListEntity(UUID.randomUUID().toString(), "", form.game, type))
                .copy(name = name.trim(), type = type, isPublic = isPublic)
            if (form.deck == null) {
                repository.saveList(list)
            } else {
                val printings = form.deck.deck.cards.mapNotNull { it.card?.toEntity() }
                repository.createList(list.copy(missingOnly = missingOnly), form.deck.forList(), printings)
            }
            val people = form.people
            if (isSignedIn && people != null && people.toSet() != savedPeople.toSet()) {
                syncManager.syncNow()
                    .mapCatching { syncManager.asUser { api.shareWith(it, list.id, people) }.getOrThrow() }
                    .onFailure { _message.value = "The list is saved, but not shared: ${it.message}" }
            } else {
                syncManager.requestSync()
            }
            closeForm()
            if (form.list == null) onCreated(list.id)
        }
    }

    fun deleteList(id: String) {
        closeForm()
        viewModelScope.launch {
            repository.deleteList(id)
            syncManager.requestSync()
        }
    }

    // --- Adding a card to a list from search ---

    private val _addCard = MutableStateFlow<AddCardUiState?>(null)
    /** The "Add card" sheet's state, or null while it is closed. */
    val addCard: StateFlow<AddCardUiState?> = _addCard.asStateFlow()

    private var addCardJob: Job? = null

    fun openAddCard(list: CardListEntity) {
        _addCard.value = AddCardUiState(list)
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
        addCardJob = viewModelScope.launch {
            delay(300) // wait for typing to pause before searching online
            _addCard.value = _addCard.value?.copy(isSearching = true)
            val result = repository.searchCardNames(current.list.game, query)
            _addCard.value = _addCard.value?.copy(isSearching = false, names = result.names, offline = !result.online)
        }
    }

    fun selectAddCardName(name: String) {
        val current = _addCard.value ?: return
        _addCard.value = current.copy(selectedName = name, isLoadingPrintings = true, printings = emptyList())
        addCardJob?.cancel()
        addCardJob = viewModelScope.launch {
            val printings = repository.findPrintings(current.list.game, name)
            _addCard.value = _addCard.value?.copy(isLoadingPrintings = false, printings = printings)
        }
    }

    fun backToAddCardResults() {
        addCardJob?.cancel()
        _addCard.value = _addCard.value?.copy(selectedName = null, printings = emptyList(), isLoadingPrintings = false)
    }

    /** Adds the selected card: [printing] null means any version. */
    fun addCardToList(printing: CardPrintingOption?, foil: Boolean, quantity: Int) {
        val state = _addCard.value ?: return
        val name = state.selectedName ?: return
        viewModelScope.launch {
            repository.addToList(state.list, name, printing?.card, foil, quantity)
            val version = printing?.let { " (${it.setCode} #${it.card.collectorNumber})" } ?: ""
            _message.value = "Added $quantity× $name$version to ${state.list.name}."
        }
        closeAddCard()
    }

    class Factory(
        private val repository: TcgRepository,
        private val syncManager: SyncManager,
        private val api: ApiClient
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = ListsViewModel(repository, syncManager, api) as T
    }
}
