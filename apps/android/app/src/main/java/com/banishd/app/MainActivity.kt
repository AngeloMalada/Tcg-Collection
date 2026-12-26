package com.banishd.app

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Style
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableIntStateOf
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.model.WEB_APP
import com.banishd.app.data.model.magicArchetype
import com.banishd.app.data.remote.Binder
import com.banishd.app.data.remote.DeckSettings
import com.banishd.app.data.remote.PublicPage
import com.banishd.app.data.remote.formatOfMetaDeck
import com.banishd.app.data.remote.unusualAsText
import com.banishd.app.ui.components.CardmarketSheet
import com.banishd.app.ui.components.ChoicePills
import com.banishd.app.ui.components.FloatingNavBar
import com.banishd.app.ui.components.FloatingNavBarBottomMargin
import com.banishd.app.ui.components.FloatingNavBarHeight
import com.banishd.app.ui.components.FloatingNavItem
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.filled.CollectionsBookmark
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.banishd.app.ui.components.CardDetailBottomSheet
import com.banishd.app.ui.components.CardListActions
import com.banishd.app.ui.components.LocalCardCopies
import com.banishd.app.ui.components.LocalCardPrices
import com.banishd.app.ui.components.LocalOpenOnCardmarket
import com.banishd.app.ui.screens.BinderScreen
import com.banishd.app.ui.screens.BindersScreen
import com.banishd.app.ui.screens.BuiltDeckScreen
import com.banishd.app.ui.screens.BulkBar
import com.banishd.app.ui.screens.CardCopiesSection
import com.banishd.app.ui.screens.CardTargetsSection
import com.banishd.app.ui.screens.CollectionPart
import com.banishd.app.ui.screens.DecksPart
import com.banishd.app.ui.screens.DecksScreen
import com.banishd.app.ui.screens.Hint
import com.banishd.app.ui.screens.ListActionButton
import com.banishd.app.ui.screens.Message
import com.banishd.app.ui.screens.MetaDecksPart
import com.banishd.app.ui.screens.NotificationsScreen
import com.banishd.app.ui.screens.PublicPageSettings
import com.banishd.app.ui.screens.SetProgressScreen
import com.banishd.app.ui.screens.TradeCardSheet
import com.banishd.app.ui.screens.TradeFormScreen
import com.banishd.app.ui.screens.TradesScreen
import com.banishd.app.ui.screens.Trouble
import com.banishd.app.ui.screens.TroubleDialog
import com.banishd.app.ui.screens.LocalPriceSource
import com.banishd.app.ui.components.TopLeftGameSelector
import com.banishd.app.data.remote.Portfolio
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.NewsNotifier
import com.banishd.app.data.sync.NewsTarget
import com.banishd.app.data.sync.SyncManager
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.ui.screens.AccountPicture
import com.banishd.app.ui.screens.AccountSettings
import com.banishd.app.ui.screens.AlertSettings
import com.banishd.app.ui.screens.CardPriceSection
import com.banishd.app.ui.screens.CardPurchasesSection
import com.banishd.app.ui.screens.DeleteAccountDialog
import com.banishd.app.ui.screens.ImportDialog
import com.banishd.app.ui.screens.TransferSettings
import com.banishd.app.ui.screens.ProfileScreen
import com.banishd.app.ui.screens.ArchetypeScreen
import com.banishd.app.ui.screens.ChatScreen
import com.banishd.app.ui.screens.NotificationSettings
import com.banishd.app.ui.screens.FriendScreen
import com.banishd.app.ui.screens.FriendsScreen
import com.banishd.app.ui.screens.ListsOrFriends
import com.banishd.app.ui.screens.CollectionScreen
import com.banishd.app.ui.screens.MetaDeckScreen
import com.banishd.app.ui.screens.PortfolioScreen
import com.banishd.app.ui.screens.SignInScreen
import com.banishd.app.ui.screens.SignOutAnywayDialog
import com.banishd.app.ui.screens.ListsScreen
import com.banishd.app.ui.screens.AddCardSheet
import com.banishd.app.ui.screens.ListDetailScreen
import com.banishd.app.ui.screens.ListFormSheet
import com.banishd.app.ui.screens.DuelScreen
import com.banishd.app.ui.screens.EnglishCardScanner
import com.banishd.app.ui.screens.ScanScreen
import com.banishd.app.ui.screens.ScanToAddScreen
import com.banishd.app.ui.screens.SetDetailScreen
import com.banishd.app.ui.screens.SetsScreen
import com.banishd.app.ui.screens.SettingsScreen
import com.banishd.app.ui.screens.UndoBar
import com.banishd.app.ui.screens.VersionsSheet
import com.banishd.app.ui.LocalTourTargets
import com.banishd.app.ui.TOUR
import com.banishd.app.ui.TourOverlay
import com.banishd.app.ui.openTab
import com.banishd.app.ui.theme.Look
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.tourTarget
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.BanishdTheme
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultBackground
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.viewmodel.CopiesViewModel
import com.banishd.app.ui.viewmodel.DecksViewModel
import com.banishd.app.ui.viewmodel.ListsViewModel
import com.banishd.app.ui.viewmodel.Load
import com.banishd.app.ui.viewmodel.MetaViewModel
import com.banishd.app.ui.viewmodel.NotificationsViewModel
import com.banishd.app.ui.viewmodel.OpenListState
import com.banishd.app.ui.viewmodel.PortfolioKey
import com.banishd.app.ui.viewmodel.PortfolioViewModel
import com.banishd.app.ui.viewmodel.PricesViewModel
import com.banishd.app.ui.viewmodel.ChatViewModel
import com.banishd.app.ui.viewmodel.FriendsViewModel
import com.banishd.app.ui.viewmodel.OpenChat
import com.banishd.app.ui.viewmodel.OpenFriend
import com.banishd.app.ui.viewmodel.CardmarketViewModel
import com.banishd.app.ui.viewmodel.DuelViewModel
import com.banishd.app.ui.viewmodel.ScanPurpose
import com.banishd.app.ui.viewmodel.ScanViewModel
import com.banishd.app.ui.viewmodel.TcgViewModel
import com.banishd.app.ui.viewmodel.TradesViewModel
import com.banishd.app.ui.viewmodel.TransferViewModel
import com.banishd.app.data.model.ListLink
import com.banishd.app.data.model.PortfolioRange
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.gameOfMeta
import com.banishd.app.data.model.cardCount
import java.net.URLDecoder
import kotlinx.coroutines.delay
import java.net.URLEncoder

class MainActivity : ComponentActivity() {
    /** The list whose link was tapped, waiting to be opened. */
    private val linkedListId: MutableState<String?> = mutableStateOf(null)

    /** What a tapped notification is about, waiting to be opened. */
    private val newsTarget: MutableState<NewsTarget?> = mutableStateOf(null)

    override fun onStart() {
        super.onStart()
        // Pick up what changed on other devices whenever the app comes to the front.
        (application as BanishdApp).syncManager.requestSync()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) {
            linkedListId.value = intent.linkedListId()
            newsTarget.value = intent.newsTarget()
        }
        val app = application as BanishdApp
        applySystemBars(app.getSavedLook())
        setContent {
            var look by remember { mutableStateOf(app.getSavedLook()) }
            LaunchedEffect(look.theme) { applySystemBars(look) }
            BanishdTheme(look) {
                val vm: TcgViewModel = viewModel(
                    factory = TcgViewModel.Factory(
                        repository = app.repository,
                        syncManager = app.syncManager,
                        initialGame = app.getLastSelectedGame(),
                        onGamePersisted = app::saveLastSelectedGame,
                        initialUniqueCardsOnly = app.isUniqueCardsOnly(),
                        onUniqueCardsOnlyPersisted = app::saveUniqueCardsOnly
                    )
                )
                val cardmarket: CardmarketViewModel = viewModel(factory = CardmarketViewModel.Factory(app))
                val prices: PricesViewModel = viewModel(factory = PricesViewModel.Factory(app))
                val copies: CopiesViewModel = viewModel(factory = CopiesViewModel.Factory(app))
                val trades: TradesViewModel = viewModel(factory = TradesViewModel.Factory(app))
                CompositionLocalProvider(
                    LocalOpenOnCardmarket provides { cardmarket.find(it) },
                    LocalPriceSource provides app.repository.prices,
                    LocalTourTargets provides remember { mutableStateMapOf() },
                    LocalCardPrices provides { card, owned -> CardPrices(card, owned, app.syncManager, prices, vm::showBanner) },
                    LocalCardCopies provides { CardCopies(it, app.syncManager, copies, prices, trades, vm::showAccountSheet, vm::showBanner) }
                ) {
                    BanishdRoot(
                        viewModel = vm,
                        listsViewModel = viewModel(
                            factory = ListsViewModel.Factory(app.repository, app.syncManager, app.api)
                        ),
                        scanViewModel = viewModel(factory = ScanViewModel.Factory(app)),
                        cardmarketViewModel = cardmarket,
                        metaViewModel = viewModel(factory = MetaViewModel.Factory(app)),
                        portfolioViewModel = viewModel(factory = PortfolioViewModel.Factory(app)),
                        transferViewModel = viewModel(factory = TransferViewModel.Factory(app)),
                        pricesViewModel = prices,
                        friendsViewModel = viewModel(factory = FriendsViewModel.Factory(app)),
                        chatViewModel = viewModel(factory = ChatViewModel.Factory(app)),
                        copiesViewModel = copies,
                        tradesViewModel = trades,
                        decksViewModel = viewModel(factory = DecksViewModel.Factory(app)),
                        notificationsViewModel = viewModel(factory = NotificationsViewModel.Factory(app)),
                        linkedListId = linkedListId.value,
                        onLinkedListOpened = { linkedListId.value = null },
                        newsTarget = newsTarget.value,
                        onNewsOpened = { newsTarget.value = null },
                        look = look,
                        onLookChange = {
                            look = it
                            app.saveLook(it)
                        },
                        takeAccountInvitation = app::takeAccountInvitation,
                        isTourSeen = app::isTourSeen,
                        onTourSeen = app::saveTourSeen
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.linkedListId()?.let { linkedListId.value = it }
        intent.newsTarget()?.let { newsTarget.value = it }
    }

    private fun Intent.newsTarget(): NewsTarget? = getStringExtra(NewsNotifier.EXTRA_URL)?.let(NewsTarget::of)

    private fun Intent.linkedListId(): String? =
        if (action == Intent.ACTION_VIEW) dataString?.let(ListLink::listIdIn) else null

    /** Status/navigation bar icons must be dark on a light theme and light on the dark ones. */
    private fun applySystemBars(look: Look) {
        val style = if (look.palette.isLight) {
            SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT)
        } else {
            SystemBarStyle.dark(AndroidColor.TRANSPARENT)
        }
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }
}

@Composable
private fun CardPrices(
    card: TcgCardEntity,
    owned: Int,
    syncManager: SyncManager,
    viewModel: PricesViewModel,
    onProblem: (String) -> Unit
) {
    val account by syncManager.account.collectAsState()
    // The server knows nothing of the cards of decks that were typed in.
    if (account !is AccountState.SignedIn || card.id.startsWith("custom:")) return
    val history by viewModel.history.collectAsState()
    LaunchedEffect(card.id) { viewModel.loadHistory(card.id) }
    CardPriceSection(card.game, history?.takeIf { it.first == card.id }?.second ?: Load.Loading)

    val purchases by viewModel.purchases.collectAsState()
    val sync by syncManager.status.collectAsState()
    // The profit depends on how many copies the server knows of.
    LaunchedEffect(card.id, sync.lastSyncedAt) { viewModel.loadPurchases(card.id) }
    CardPurchasesSection(
        state = purchases?.takeIf { it.first == card.id }?.second ?: Load.Loading,
        owned = owned,
        onAdd = { copies, price -> viewModel.addPurchase(card.id, copies, price, onProblem) },
        onRemove = { viewModel.removePurchase(card.id, it, onProblem) }
    )
}

/** Condition, language and binder of the copies of a card, selling or trading it, and prices to wait for. */
@Composable
private fun CardCopies(
    item: CardWithCollection,
    syncManager: SyncManager,
    copiesViewModel: CopiesViewModel,
    pricesViewModel: PricesViewModel,
    tradesViewModel: TradesViewModel,
    onSignIn: () -> Unit,
    tell: (String) -> Unit
) {
    val card = item.card
    val account by syncManager.account.collectAsState()
    if (account == AccountState.Loading || card.id.startsWith("custom:")) return
    if (account !is AccountState.SignedIn) {
        Column {
            Hint("Sign in to note the condition and language of your copies, put them in binders, record trades and wait for a price.")
            TextButton(onClick = onSignIn) { Text("Sign in") }
        }
        return
    }
    val sync by syncManager.status.collectAsState()
    val copies by copiesViewModel.copies.collectAsState()
    val binders by copiesViewModel.binders.collectAsState()
    val isBusy by copiesViewModel.isBusy.collectAsState()
    val targets by pricesViewModel.targets.collectAsState()
    // Again when the server knows of copies that were added here.
    LaunchedEffect(card.id, sync.lastSyncedAt) { copiesViewModel.loadCopies(card.id) }
    LaunchedEffect(card.game) {
        copiesViewModel.loadPlaces(card.game)
        pricesViewModel.loadTargets(card.game)
    }
    CardCopiesSection(
        game = card.game,
        state = copies?.takeIf { it.first == card.id }?.second ?: Load.Loading,
        binders = (binders.of(card.game) as? Load.Ready)?.value.orEmpty(),
        isBusy = isBusy,
        onAdd = { kind, count -> copiesViewModel.addCopies(card.id, kind, count, tell) },
        onMove = { from, to, count -> copiesViewModel.moveCopies(card.id, from, to, count, tell) },
        onRemove = { copiesViewModel.removeCopies(card.id, it, tell) }
    )
    if (item.ownedQuantity > 0) {
        ListActionButton(
            label = "Sell or trade",
            onClick = {
                tradesViewModel.start(card.game)
                tradesViewModel.add(isGiven = true, card, item.setCode, foil = item.toPriceRequest().foil)
            },
            modifier = Modifier.fillMaxWidth(),
            icon = Icons.Default.SwapHoriz
        )
    }
    CardTargetsSection(
        cardId = card.id,
        game = card.game,
        state = targets.of(card.game),
        onAdd = { pricesViewModel.addTarget(card.game, it, tell) },
        onRemove = { pricesViewModel.removeTarget(card.game, it, tell) }
    )
}

/** What was loaded, if it is for this [game]. */
private fun <T> Pair<TcgGame, Load<T>>?.of(game: TcgGame): Load<T> = this?.takeIf { it.first == game }?.second ?: Load.Loading

private enum class TopLevelTab(val route: String, val label: String, val icon: ImageVector) {
    SETS("sets", "Catalog", Icons.Default.Layers),
    COLLECTION("collection", "Collection", Icons.Default.CollectionsBookmark),
    SCAN("scan", "Scan", Icons.Default.PhotoCamera),
    DECKS("decks", "Decks", Icons.Default.Style),
    LISTS("lists", "Lists", Icons.Default.SwapHoriz),
    /** Opened from the top, so that scanning is in the middle of the bar. */
    SETTINGS("settings", "Settings", Icons.Default.Person);

    companion object {
        /** The tab with this screen on it. */
        fun of(route: String?): TopLevelTab =
            entries.find { it.route == route } ?: when (route?.substringBefore('/')) {
                "list", "friend", "chat" -> LISTS
                "built", "archetype", "deck" -> DECKS
                "binder", "trade" -> COLLECTION
                else -> SETS
            }
    }
}

@Composable
private fun BanishdRoot(
    viewModel: TcgViewModel,
    listsViewModel: ListsViewModel,
    scanViewModel: ScanViewModel,
    cardmarketViewModel: CardmarketViewModel,
    metaViewModel: MetaViewModel,
    portfolioViewModel: PortfolioViewModel,
    transferViewModel: TransferViewModel,
    pricesViewModel: PricesViewModel,
    friendsViewModel: FriendsViewModel,
    chatViewModel: ChatViewModel,
    copiesViewModel: CopiesViewModel,
    tradesViewModel: TradesViewModel,
    decksViewModel: DecksViewModel,
    notificationsViewModel: NotificationsViewModel,
    linkedListId: String?,
    onLinkedListOpened: () -> Unit,
    newsTarget: NewsTarget?,
    onNewsOpened: () -> Unit,
    look: Look,
    onLookChange: (Look) -> Unit,
    takeAccountInvitation: () -> Boolean,
    isTourSeen: () -> Boolean,
    onTourSeen: () -> Unit
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val snackbarHostState = remember { SnackbarHostState() }

    val selectedGame by viewModel.selectedGame.collectAsState()
    val selectedCategory by viewModel.selectedCategory.collectAsState()
    val setsQuery by viewModel.setsQuery.collectAsState()
    val sets by viewModel.sets.collectAsState()
    val cardSearch by viewModel.cardSearch.collectAsState()
    val ownedByName by viewModel.ownedByName.collectAsState()
    val isSyncing by viewModel.isSyncingCatalog.collectAsState()

    val precons by viewModel.precons.collectAsState()
    val activePreconCards by viewModel.activePreconCards.collectAsState()
    val isLoadingPreconCards by viewModel.isLoadingPreconCards.collectAsState()
    val addingPreconId by viewModel.isAddingPreconId.collectAsState()

    val collectionQuery by viewModel.collectionQuery.collectAsState()
    val ownedCards by viewModel.ownedCards.collectAsState()
    val collectionSort by viewModel.collectionSort.collectAsState()
    val ownedPrices by viewModel.ownedPrices.collectAsState()
    val stats by viewModel.stats.collectAsState()
    val uniqueCardsOnly by viewModel.uniqueCardsOnly.collectAsState()

    val activeSet by viewModel.activeSet.collectAsState()
    val activeSetPrices by viewModel.activeSetPrices.collectAsState()
    val activeSetCards by viewModel.activeSetCards.collectAsState()
    val setCardQuery by viewModel.setCardQuery.collectAsState()
    val setCardFilter by viewModel.setCardFilter.collectAsState()
    val setCardSort by viewModel.setCardSort.collectAsState()
    val isLoadingSetCards by viewModel.isLoadingSetCards.collectAsState()
    val setLoadError by viewModel.setLoadError.collectAsState()

    val ownLists by remember(selectedGame) { listsViewModel.ownLists(selectedGame) }.collectAsState(null)
    val othersLists by listsViewModel.others.collectAsState()
    val openList by listsViewModel.openList.collectAsState()
    val listSort by listsViewModel.sort.collectAsState()
    val listPrices by listsViewModel.prices.collectAsState()
    val versions by listsViewModel.versions.collectAsState()
    val detailCard by listsViewModel.detailCard.collectAsState()
    val listForm by listsViewModel.form.collectAsState()
    val addCard by listsViewModel.addCard.collectAsState()
    val listsMessage by listsViewModel.message.collectAsState()
    val cardLists = remember { CardListActions(listsViewModel::listsOf, listsViewModel::adjustCardOnList) }

    val ranking by metaViewModel.ranking.collectAsState()
    val magicRanking by metaViewModel.magicRanking.collectAsState()
    val formats by metaViewModel.formats.collectAsState()
    val format by metaViewModel.format.collectAsState()
    LaunchedEffect(selectedGame) { if (selectedGame == TcgGame.MTG) metaViewModel.loadFormats() }
    val metaFilters by metaViewModel.filters.collectAsState()
    val metaResults by metaViewModel.results.collectAsState()
    val banlists by metaViewModel.banlists.collectAsState()
    val archetypeFilters by metaViewModel.archetypeFilters.collectAsState()
    val archetypeResults by metaViewModel.archetypeResults.collectAsState()
    val metaDeck by metaViewModel.deck.collectAsState()

    val portfolios by portfolioViewModel.portfolios.collectAsState()
    val portfolioRange by portfolioViewModel.range.collectAsState()

    val priceAlerts by pricesViewModel.alerts.collectAsState()
    val notifies by pricesViewModel.notifies.collectAsState()

    val friends by friendsViewModel.friends.collectAsState()
    val peopleSearch by friendsViewModel.search.collectAsState()
    val openFriend by friendsViewModel.open.collectAsState()
    val isChangingFriends by friendsViewModel.isBusy.collectAsState()
    var showsFriends by rememberSaveable { mutableStateOf(false) }
    var collectionPart by rememberSaveable { mutableStateOf(CollectionPart.CARDS) }
    var decksPart by rememberSaveable { mutableStateOf(DecksPart.OWN) }

    val binders by copiesViewModel.binders.collectAsState()
    val isChangingCopies by copiesViewModel.isBusy.collectAsState()
    /** The cards that are chosen to be changed together, and the binder they are for if there is one. */
    var chosenCards by remember { mutableStateOf<Set<String>?>(null) }
    var chosenFor by remember { mutableStateOf<Binder?>(null) }
    LaunchedEffect(selectedGame) { chosenCards = null }

    val unseen by notificationsViewModel.unseen.collectAsState()
    val isStartingTrade by tradesViewModel.isStarting.collectAsState()
    val cardForTrade by tradesViewModel.picker.collectAsState()
    val isChangingDecks by decksViewModel.isBusy.collectAsState()
    /** Whom the user is about to block or report. */
    var trouble by remember { mutableStateOf<Pair<String, Trouble>?>(null) }

    val importPreview by transferViewModel.preview.collectAsState()
    val lastImport by transferViewModel.lastImport.collectAsState()

    val market by cardmarketViewModel.state.collectAsState()

    val scanState by scanViewModel.state.collectAsState()
    val cardToOpen by scanViewModel.cardToOpen.collectAsState()

    val account by viewModel.account.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val accountForm by viewModel.accountForm.collectAsState()
    val isAccountSheetVisible by viewModel.isAccountSheetVisible.collectAsState()
    val isProfileVisible by viewModel.isProfileVisible.collectAsState()
    val signOutProblem by viewModel.signOutProblem.collectAsState()
    val accountDeletion by viewModel.accountDeletion.collectAsState()

    val statusBanner by viewModel.statusBanner.collectAsState()
    val availableUpdate by viewModel.availableUpdate.collectAsState()
    val context = LocalContext.current

    LaunchedEffect(statusBanner) {
        statusBanner?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            viewModel.dismissBanner()
        }
    }

    LaunchedEffect(listsMessage) {
        listsMessage?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            listsViewModel.dismissMessage()
        }
    }

    LaunchedEffect(cardToOpen) {
        cardToOpen?.let { id ->
            cardmarketViewModel.find(id, exact = false)
            scanViewModel.cardOpened()
        }
    }

    fun openList(id: String) = navController.navigate("list/$id") { launchSingleTop = true }

    LaunchedEffect(linkedListId) {
        val id = linkedListId ?: return@LaunchedEffect
        openList(id)
        onLinkedListOpened()
    }

    val isTopLevel = TopLevelTab.entries.any { it.route == currentRoute }
    fun openChat(name: String) = navController.navigate("chat/${Uri.encode(name)}") { launchSingleTop = true }

    /** The card may not be on this device. */
    fun openCard(id: String) = notificationsViewModel.findCard(id, viewModel::showBanner, listsViewModel::showDetails)

    fun openNews(target: NewsTarget) {
        when (target) {
            is NewsTarget.Value -> {
                viewModel.selectGame(target.game)
                collectionPart = CollectionPart.VALUE
                navController.openTab(TopLevelTab.COLLECTION.route, TopLevelTab.SETS.route, atTab = isTopLevel)
            }
            is NewsTarget.Card -> {
                viewModel.selectGame(target.game)
                openCard(target.id)
            }
            is NewsTarget.Chat -> openChat(target.name)
            NewsTarget.Friends -> {
                showsFriends = true
                navController.openTab(TopLevelTab.LISTS.route, TopLevelTab.SETS.route, atTab = isTopLevel)
            }
        }
    }

    LaunchedEffect(newsTarget) {
        if (newsTarget != null) {
            openNews(newsTarget)
            onNewsOpened()
        }
    }

    LaunchedEffect(isStartingTrade) {
        if (isStartingTrade) {
            listsViewModel.hideDetails()
            navController.navigate("trade") { launchSingleTop = true }
            tradesViewModel.started()
        }
    }

    fun openSet(id: String) {
        viewModel.openSet(id)
        navController.navigate("set/${URLEncoder.encode(id, "UTF-8")}")
    }

    fun openBuiltDeck(id: String) = navController.navigate("built/${Uri.encode(id)}") { launchSingleTop = true }

    // For the dots on the tab with the friends and on the bell.
    LifecycleResumeEffect(account) {
        if (account is AccountState.SignedIn) {
            friendsViewModel.refresh()
            notificationsViewModel.countUnseen()
        }
        onPauseOrDispose {}
    }

    /** Null when signed out. */
    fun portfolioStateOf(range: PortfolioRange): Load<Portfolio>? =
        if (account is AccountState.SignedIn) portfolios[PortfolioKey(selectedGame, range)] ?: Load.Loading else null

    fun explainRefusal() = viewModel.showBanner("Allow notifications for this app in your phone's settings first.")

    fun shareText(subject: String, text: String) {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, text)
        }
        context.startActivity(Intent.createChooser(send, "Share"))
    }

    fun shareLink(name: String, cards: Int, id: String) =
        shareText(name, "$name (${cardCount(cards)}): ${ListLink.to(id)}")

    val news = if (account is AccountState.SignedIn) (friends as? Load.Ready)?.value?.news ?: 0 else 0
    val navItems = remember(news > 0) {
        (TopLevelTab.entries - TopLevelTab.SETTINGS).map {
            FloatingNavItem(it.route, it.label, it.icon, prominent = it == TopLevelTab.SCAN, hasNews = it == TopLevelTab.LISTS && news > 0)
        }
    }

    /** The step of the guided tour that is shown. */
    var tourStep by rememberSaveable { mutableStateOf<Int?>(null) }
    fun showTourStep(index: Int) {
        tourStep = index
        TOUR[index].tab?.let { navController.openTab(it, TopLevelTab.SETS.route, atTab = isTopLevel) }
    }

    Scaffold(
        // Screen readers do not get to what the tour covers.
        modifier = if (tourStep == null) Modifier else Modifier.clearAndSetSemantics {},
        containerColor = VaultBackground,
        topBar = {
            if (isTopLevel) {
                Surface(color = VaultBackground) {
                    Column {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .statusBarsPadding()
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                // The picture has a margin of its own.
                                Image(
                                    painter = painterResource(R.drawable.ic_banishd),
                                    contentDescription = "Banishd",
                                    modifier = Modifier.padding(end = 6.dp).size(36.dp)
                                )
                                TopLeftGameSelector(
                                    selected = selectedGame,
                                    onSelect = viewModel::selectGame,
                                    modifier = Modifier.tourTarget("game")
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                AnimatedVisibility(
                                    visible = isSyncing,
                                    enter = fadeIn(tween(200)),
                                    exit = fadeOut(tween(250))
                                ) {
                                    CircularProgressIndicator(
                                        modifier = Modifier
                                            .padding(end = 4.dp)
                                            .size(12.dp)
                                            .semantics { contentDescription = "Updating the catalog" },
                                        strokeWidth = 1.6.dp,
                                        color = TextMuted
                                    )
                                }
                                // A little closer together than usual, to fit beside the game on small phones.
                                IconButton(
                                    onClick = { showTourStep(0) },
                                    modifier = Modifier.size(40.dp).tourTarget("help")
                                ) {
                                    Icon(Icons.AutoMirrored.Filled.HelpOutline, contentDescription = "Guided tour", tint = VaultAccent)
                                }
                                IconButton(
                                    onClick = { navController.navigate("duel") { launchSingleTop = true } },
                                    modifier = Modifier.size(40.dp).tourTarget("duel")
                                ) {
                                    Icon(painterResource(R.drawable.ic_swords), contentDescription = "Duel mode", tint = VaultAccent)
                                }
                                IconButton(
                                    onClick = { navController.navigate("notifications") { launchSingleTop = true } },
                                    modifier = Modifier.size(40.dp).tourTarget("notifications")
                                ) {
                                    val hasNews = unseen > 0 && account is AccountState.SignedIn
                                    BadgedBox(badge = { if (hasNews) Badge(containerColor = VaultAccent) }) {
                                        Icon(
                                            imageVector = Icons.Default.Notifications,
                                            contentDescription = if (hasNews) "Notifications, $unseen new" else "Notifications",
                                            tint = VaultAccent
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = { navController.openTab(TopLevelTab.SETTINGS.route, TopLevelTab.SETS.route, atTab = isTopLevel) },
                                    modifier = Modifier.size(40.dp).tourTarget("settings")
                                ) {
                                    AccountPicture(
                                        size = 32.dp,
                                        contentDescription = "Account and settings",
                                        ring = if (currentRoute == TopLevelTab.SETTINGS.route) VaultAccent else SubtleBorder
                                    )
                                }
                            }
                        }
                        HorizontalDivider(color = SubtleBorder)
                    }
                }
            }
        }
    ) { innerPadding ->
        // The floating nav bar overlays content, so screens extend to the bottom edge and pad
        // their lists instead.
        val navInsetBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
        val floatingBarClearance = FloatingNavBarHeight + FloatingNavBarBottomMargin + navInsetBottom + 16.dp
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(VaultBackground)
                .padding(top = innerPadding.calculateTopPadding())
        ) {
            NavHost(
                navController = navController,
                startDestination = TopLevelTab.SETS.route,
                enterTransition = { fadeIn(tween(200)) + slideInHorizontally(tween(200)) { it / 14 } },
                exitTransition = { fadeOut(tween(150)) },
                popEnterTransition = { fadeIn(tween(200)) + slideInHorizontally(tween(200)) { -it / 14 } },
                popExitTransition = { fadeOut(tween(150)) + slideOutHorizontally(tween(150)) { it / 12 } }
            ) {
                composable(TopLevelTab.SETS.route) {
                    SetsScreen(
                        selectedGame = selectedGame,
                        selectedCategory = tourStep?.let { TOUR[it].category } ?: selectedCategory,
                        sets = sets,
                        precons = precons,
                        activePreconCards = activePreconCards,
                        isLoadingPreconCards = isLoadingPreconCards,
                        addingPreconId = addingPreconId,
                        cardSearch = cardSearch,
                        ownedByName = ownedByName,
                        onOpenCard = { listsViewModel.showVersions(selectedGame, it) },
                        onScanToAdd = { navController.navigate("scan-to-add") { launchSingleTop = true } },
                        query = setsQuery,
                        isSyncing = isSyncing,
                        onSelectCategory = viewModel::selectCategory,
                        onQueryChange = viewModel::updateSetsQuery,
                        onSetClick = ::openSet,
                        onInspectPrecon = viewModel::selectPreconForDetail,
                        onAddPreconToCollection = viewModel::addPreconToCollection,
                        onRemovePreconFromCollection = viewModel::removePreconFromCollection,
                        onCreateCustomPrecon = viewModel::createCustomPrecon,
                        onChangeCustomPrecon = viewModel::changeCustomPrecon,
                        onDeleteCustomPrecon = viewModel::deleteCustomPrecon,
                        onToggleSetFavorite = viewModel::toggleSetFavorite,
                        onTogglePreconFavorite = viewModel::togglePreconFavorite,
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable("duel") {
                    val app = context.applicationContext as BanishdApp
                    val counter: DuelViewModel = viewModel(factory = DuelViewModel.Factory(app, selectedGame))
                    val duel by counter.duel.collectAsState()
                    val scanner: ScanViewModel = viewModel(factory = ScanViewModel.Factory(app, ScanPurpose.ENGLISH))
                    val scan by scanner.state.collectAsState()
                    val englishScanner = @Composable {
                        EnglishCardScanner(
                            state = scan,
                            onStart = scanner::start,
                            onStop = { scanner.stop() },
                            wantsPicture = { scanner.wantsPicture },
                            onPicture = { scanner.look(TcgGame.YUGIOH, it) },
                            onPhoto = { scanner.read(TcgGame.YUGIOH, it) },
                            onClear = { scanner.clearEnglish() }
                        )
                    }
                    DuelScreen(
                        game = selectedGame,
                        duel = duel,
                        update = counter::update,
                        onBack = { navController.popBackStack() },
                        asksFormat = counter.asksFormat,
                        englishScanner = englishScanner.takeIf { selectedGame == TcgGame.YUGIOH }
                    )
                }

                composable("scan-to-add") {
                    val app = context.applicationContext as BanishdApp
                    val scanner: ScanViewModel = viewModel(factory = ScanViewModel.Factory(app, ScanPurpose.ADD)) // as long as this screen
                    val state by scanner.state.collectAsState()
                    val added by scanner.addedCards.collectAsState(emptyList())
                    ScanToAddScreen(
                        game = selectedGame,
                        state = state,
                        added = added,
                        onBack = { navController.popBackStack() },
                        onStart = scanner::start,
                        onStop = { scanner.stop() },
                        wantsPicture = { scanner.wantsPicture },
                        onPicture = { scanner.look(selectedGame, it) },
                        onPhoto = { scanner.read(selectedGame, it) },
                        onRarity = scanner::choose,
                        onAdjust = scanner::adjust,
                        onOpenCard = listsViewModel::showDetails,
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(
                    route = "archetype/{name}",
                    arguments = listOf(navArgument("name") { type = NavType.StringType })
                ) { entry ->
                    val name = entry.arguments?.getString("name").orEmpty()
                    LaunchedEffect(name) { metaViewModel.openArchetype(name) }
                    ArchetypeScreen(
                        archetype = name,
                        results = archetypeResults,
                        filters = archetypeFilters,
                        onFilter = metaViewModel::filterArchetype,
                        banlists = banlists,
                        onBack = { navController.popBackStack() },
                        onOpen = { navController.navigate("deck/${Uri.encode(it.id)}") { launchSingleTop = true } },
                        onMore = metaViewModel::loadMoreOfArchetype,
                        onRetry = { metaViewModel.openArchetype(name) },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(
                    route = "deck/{deckId}",
                    arguments = listOf(navArgument("deckId") { type = NavType.StringType })
                ) { entry ->
                    val deckId = entry.arguments?.getString("deckId").orEmpty()
                    LaunchedEffect(deckId) { metaViewModel.openDeck(deckId) }
                    // Until the deck that was open before has made way for this one.
                    val state = metaDeck.takeUnless { it is Load.Ready && it.value.deck.id != deckId } ?: Load.Loading
                    MetaDeckScreen(
                        state = state,
                        onBack = { navController.popBackStack() },
                        onBuild = { found ->
                            if (account is AccountState.SignedIn) {
                                val settings = DeckSettings(found.deck.name.take(80), formatOfMetaDeck(deckId, found.game), isPublic = false)
                                decksViewModel.create(found.game, settings, copyOf = deckId, tell = viewModel::showBanner, onCreated = ::openBuiltDeck)
                            } else {
                                viewModel.showAccountSheet()
                            }
                        },
                        isBuilding = isChangingDecks,
                        onCreateList = { listsViewModel.openForm(it) },
                        onOpenCard = { listsViewModel.showVersions(gameOfMeta(deckId), it) },
                        onRetry = { metaViewModel.openDeck(deckId) },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(
                    route = "set/{setId}",
                    arguments = listOf(navArgument("setId") { type = NavType.StringType })
                ) { entry ->
                    val encodedId = entry.arguments?.getString("setId").orEmpty()
                    val decodedId = remember(encodedId) { URLDecoder.decode(encodedId, "UTF-8") }
                    LaunchedEffect(decodedId) {
                        if (activeSet?.set?.id != decodedId) {
                            viewModel.openSet(decodedId)
                        }
                    }
                    SetDetailScreen(
                        setProgress = activeSet,
                        cards = activeSetCards,
                        prices = activeSetPrices,
                        query = setCardQuery,
                        ownershipFilter = setCardFilter,
                        sortOrder = setCardSort,
                        isLoadingCards = isLoadingSetCards,
                        loadError = setLoadError,
                        onBack = { navController.popBackStack() },
                        onQueryChange = viewModel::updateSetCardQuery,
                        onFilterChange = viewModel::updateSetCardFilter,
                        onSortChange = viewModel::updateSetCardSort,
                        onAdjustQuantity = viewModel::adjustCardQuantity,
                        onToggleCardFavorite = viewModel::toggleCardFavorite,
                        cardLists = cardLists,
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(TopLevelTab.COLLECTION.route) {
                    val isSignedIn = account is AccountState.SignedIn
                    val part = if (tourStep?.let { TOUR[it].target } == "collection") CollectionPart.VALUE else collectionPart
                    // Again after each sync, which is when the server knows of new cards.
                    LaunchedEffect(part, selectedGame, isSignedIn, syncStatus.lastSyncedAt) {
                        if (isSignedIn) when (part) {
                            CollectionPart.CARDS, CollectionPart.BINDERS -> copiesViewModel.loadPlaces(selectedGame)
                            CollectionPart.TRADES -> tradesViewModel.load(selectedGame)
                            else -> Unit
                        }
                    }
                    Column {
                        ChoicePills(
                            options = CollectionPart.entries.map { it to it.label },
                            selected = part,
                            onSelect = {
                                collectionPart = it
                                chosenCards = null
                            },
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).tourTarget("collection")
                        )
                        when (part) {
                            CollectionPart.CARDS -> {
                                val unusual by copiesViewModel.unusual.collectAsState()
                                val lastEdit by copiesViewModel.lastEdit.collectAsState()
                                BackHandler(enabled = chosenCards != null) { chosenCards = null }
                                CollectionScreen(
                                    stats = stats,
                                    ownedCards = ownedCards,
                                    prices = ownedPrices,
                                    sort = collectionSort,
                                    onSortChange = viewModel::updateCollectionSort,
                                    query = collectionQuery,
                                    onQueryChange = viewModel::updateCollectionQuery,
                                    onAdjustQuantity = viewModel::adjustCardQuantity,
                                    onToggleCardFavorite = viewModel::toggleCardFavorite,
                                    cardLists = cardLists,
                                    unusualOf = { id -> viewModel.membersOf(id).flatMap { unusual[it].orEmpty() }.unusualAsText() },
                                    chosen = chosenCards,
                                    onChoose = {
                                        if (chosenCards == null) chosenFor = null
                                        if (isSignedIn) chosenCards = it else viewModel.showAccountSheet()
                                    },
                                    bulkBar = { shown ->
                                        val chosen = chosenCards
                                        val done = lastEdit
                                        if (chosen != null) {
                                            BulkBar(
                                                chosen = chosen.size,
                                                all = shown.size,
                                                binders = (binders.of(selectedGame) as? Load.Ready)?.value.orEmpty(),
                                                into = chosenFor,
                                                isBusy = isChangingCopies,
                                                onAll = { chosenCards = shown },
                                                onNone = { chosenCards = emptySet() },
                                                onClose = { chosenCards = null },
                                                onDo = { action, text ->
                                                    copiesViewModel.editMany(chosen.flatMap(viewModel::membersOf), action, text, viewModel::showBanner) {
                                                        chosenCards = null
                                                    }
                                                }
                                            )
                                        } else if (done != null) {
                                            UndoBar(done, isChangingCopies, { copiesViewModel.undoEdit(viewModel::showBanner) }, copiesViewModel::forgetEdit)
                                        }
                                    },
                                    bottomContentPadding = floatingBarClearance
                                )
                            }
                            CollectionPart.SETS -> {
                                val startedSets by viewModel.startedSets.collectAsState()
                                SetProgressScreen(
                                    sets = startedSets,
                                    lists = ownLists.orEmpty(),
                                    isSignedIn = isSignedIn,
                                    isBusy = isChangingCopies,
                                    onOpen = ::openSet,
                                    onToggleFavorite = viewModel::toggleSetFavorite,
                                    onWantMissing = { set, list -> copiesViewModel.wantMissing(set, list, uniqueCardsOnly, viewModel::showBanner) },
                                    onSignIn = viewModel::showAccountSheet,
                                    bottomContentPadding = floatingBarClearance
                                )
                            }
                            CollectionPart.BINDERS -> if (isSignedIn) {
                                BindersScreen(
                                    game = selectedGame,
                                    state = binders.of(selectedGame),
                                    isBusy = isChangingCopies,
                                    onOpen = { navController.navigate("binder/${Uri.encode(it.id)}") { launchSingleTop = true } },
                                    onSave = { name, kind, onDone -> copiesViewModel.saveBinder(null, name, kind, viewModel::showBanner, onDone) },
                                    onRetry = { copiesViewModel.loadPlaces(selectedGame) },
                                    bottomContentPadding = floatingBarClearance
                                )
                            } else {
                                Message("Sign in to see this", "Note which binder or box each of your cards is in.", "Sign in", viewModel::showAccountSheet)
                            }
                            CollectionPart.TRADES -> if (isSignedIn) {
                                val trades by tradesViewModel.trades.collectAsState()
                                val isChangingTrades by tradesViewModel.isBusy.collectAsState()
                                TradesScreen(
                                    game = selectedGame,
                                    state = trades.of(selectedGame),
                                    isBusy = isChangingTrades,
                                    onRecord = { tradesViewModel.start(selectedGame) },
                                    onDelete = { id, undo, onDone -> tradesViewModel.delete(id, undo, viewModel::showBanner, onDone) },
                                    onRetry = { tradesViewModel.load(selectedGame) },
                                    bottomContentPadding = floatingBarClearance
                                )
                            } else {
                                Message(
                                    "Sign in to see this",
                                    "Write down trades and sales, and see how much you gained or lost with each one.",
                                    "Sign in",
                                    viewModel::showAccountSheet
                                )
                            }
                            CollectionPart.VALUE -> {
                                val targets by pricesViewModel.targets.collectAsState()
                                LaunchedEffect(selectedGame, portfolioRange, isSignedIn, syncStatus.lastSyncedAt) {
                                    if (isSignedIn) portfolioViewModel.load(selectedGame, portfolioRange)
                                }
                                LaunchedEffect(isSignedIn, selectedGame) {
                                    if (isSignedIn) {
                                        pricesViewModel.loadAlerts()
                                        pricesViewModel.loadTargets(selectedGame)
                                    }
                                }
                                PortfolioScreen(
                                    game = selectedGame,
                                    state = portfolioStateOf(portfolioRange),
                                    alerts = (priceAlerts as? Load.Ready)?.value?.alerts.orEmpty().filter { it.game == selectedGame },
                                    onOpenAlert = { alert ->
                                        val card = alert.card
                                        if (card != null) listsViewModel.showDetails(card)
                                        else listsViewModel.showVersions(alert.game, alert.cardName)
                                    },
                                    targets = (targets.of(selectedGame) as? Load.Ready)?.value.orEmpty(),
                                    onOpenTarget = { openCard(it.cardId) },
                                    range = portfolioRange,
                                    onSelectRange = portfolioViewModel::selectRange,
                                    onOpenCard = listsViewModel::showDetails,
                                    onShowAll = { portfolioViewModel.showAll(selectedGame) },
                                    onRetry = { portfolioViewModel.load(selectedGame, portfolioRange) },
                                    onSignIn = viewModel::showAccountSheet,
                                    bottomContentPadding = floatingBarClearance
                                )
                            }
                        }
                    }
                }

                composable(
                    route = "binder/{binderId}",
                    arguments = listOf(navArgument("binderId") { type = NavType.StringType })
                ) { entry ->
                    val binderId = entry.arguments?.getString("binderId").orEmpty()
                    val unusual by copiesViewModel.unusual.collectAsState()
                    val owned by remember(selectedGame) { copiesViewModel.owned(selectedGame) }.collectAsState(emptyList())
                    LaunchedEffect(selectedGame, syncStatus.lastSyncedAt) { copiesViewModel.loadPlaces(selectedGame) }
                    BinderScreen(
                        binder = (binders.of(selectedGame) as? Load.Ready)?.value?.find { it.id == binderId },
                        cards = owned,
                        copies = unusual,
                        isBusy = isChangingCopies,
                        onBack = { navController.popBackStack() },
                        onPutIn = {
                            collectionPart = CollectionPart.CARDS
                            chosenFor = it
                            chosenCards = emptySet()
                            navController.openTab(TopLevelTab.COLLECTION.route, TopLevelTab.SETS.route, atTab = false)
                        },
                        onTakeOut = { card, inside -> copiesViewModel.takeOut(card, inside, viewModel::showBanner) },
                        onOpenCard = { listsViewModel.showDetails(it) },
                        onSave = { name, kind, onDone -> copiesViewModel.saveBinder(binderId, name, kind, viewModel::showBanner, onDone) },
                        onDelete = { copiesViewModel.deleteBinder(binderId, viewModel::showBanner) { navController.popBackStack() } },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable("trade") {
                    val draft by tradesViewModel.draft.collectAsState()
                    val prices by tradesViewModel.prices.collectAsState()
                    val isSaving by tradesViewModel.isBusy.collectAsState()
                    TradeFormScreen(
                        draft = draft,
                        prices = prices,
                        isBusy = isSaving,
                        onChange = tradesViewModel::update,
                        onChangeCard = tradesViewModel::changeCard,
                        onAddCard = tradesViewModel::openPicker,
                        onSave = { moneyIn, moneyOut ->
                            tradesViewModel.save(moneyIn, moneyOut, viewModel::showBanner) {
                                viewModel.selectGame(draft.game)
                                tradesViewModel.load(draft.game)
                                collectionPart = CollectionPart.TRADES
                                navController.popBackStack()
                                if (navController.currentDestination?.route != TopLevelTab.COLLECTION.route) {
                                    navController.openTab(TopLevelTab.COLLECTION.route, TopLevelTab.SETS.route, atTab = false)
                                }
                            }
                        },
                        onBack = { navController.popBackStack() },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable("notifications") {
                    val isSignedIn = account is AccountState.SignedIn
                    val notifications by notificationsViewModel.notifications.collectAsState()
                    LaunchedEffect(isSignedIn) { if (isSignedIn) notificationsViewModel.open() }
                    NotificationsScreen(
                        state = notifications.takeIf { isSignedIn },
                        settings = {
                            NotificationSettings(
                                isSignedIn = isSignedIn,
                                notifies = notifies,
                                onNotify = pricesViewModel::setNotifies,
                                onRefused = ::explainRefusal,
                                onSignIn = viewModel::showAccountSheet
                            )
                        },
                        onOpen = { openNews(NewsTarget.of(it.url)) },
                        onClear = { notificationsViewModel.clear(viewModel::showBanner) },
                        onRetry = notificationsViewModel::open,
                        onSignIn = viewModel::showAccountSheet,
                        onBack = { navController.popBackStack() },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(TopLevelTab.DECKS.route) {
                    val isSignedIn = account is AccountState.SignedIn
                    val decks by decksViewModel.decks.collectAsState()
                    val part = if (tourStep?.let { TOUR[it].target } == "nav-decks") DecksPart.OWN else decksPart
                    LaunchedEffect(part, selectedGame, isSignedIn, format) {
                        if (part == DecksPart.META) {
                            metaViewModel.loadRanking(selectedGame)
                            metaViewModel.loadBanlists()
                        } else if (isSignedIn) {
                            decksViewModel.load(selectedGame)
                        }
                    }
                    Column {
                        ChoicePills(
                            options = DecksPart.entries.map { it to it.label },
                            selected = part,
                            onSelect = { decksPart = it },
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                        )
                        if (part == DecksPart.META) {
                            MetaDecksPart(
                                game = selectedGame,
                                ranking = if (selectedGame == TcgGame.MTG) magicRanking else ranking,
                                formats = formats,
                                selectedFormat = format,
                                onSelectFormat = metaViewModel::selectFormat,
                                filters = metaFilters.of(selectedGame),
                                onFilter = metaViewModel::setFilters,
                                banlists = banlists,
                                results = metaResults,
                                onLoadResults = { metaViewModel.loadResults(selectedGame, it) },
                                onMoreResults = metaViewModel::loadMoreResults,
                                onOpenDeck = { navController.navigate("deck/${Uri.encode(it)}") { launchSingleTop = true } },
                                onOpen = {
                                    val archetype = if (selectedGame == TcgGame.MTG) magicArchetype(format.orEmpty(), it) else it
                                    metaViewModel.showArchetype(archetype) // before the screen could show the previous one's decks
                                    navController.navigate("archetype/${Uri.encode(archetype)}") { launchSingleTop = true }
                                },
                                onRetry = {
                                    if (selectedGame == TcgGame.MTG) metaViewModel.loadFormats()
                                    metaViewModel.loadRanking(selectedGame)
                                },
                                bottomContentPadding = floatingBarClearance
                            )
                        } else {
                            DecksScreen(
                                game = selectedGame,
                                isCommunity = part == DecksPart.COMMUNITY,
                                state = decks.of(selectedGame).takeIf { isSignedIn },
                                isBusy = isChangingDecks,
                                onOpen = ::openBuiltDeck,
                                onCreate = { settings, text ->
                                    decksViewModel.create(selectedGame, settings, text = text, tell = viewModel::showBanner, onCreated = ::openBuiltDeck)
                                },
                                onRetry = { decksViewModel.load(selectedGame) },
                                onSignIn = viewModel::showAccountSheet,
                                bottomContentPadding = floatingBarClearance
                            )
                        }
                    }
                }

                composable(
                    route = "built/{deckId}",
                    arguments = listOf(navArgument("deckId") { type = NavType.StringType })
                ) { entry ->
                    val deckId = entry.arguments?.getString("deckId").orEmpty()
                    val open by decksViewModel.open.collectAsState()
                    val search by decksViewModel.search.collectAsState()
                    LaunchedEffect(deckId, syncStatus.lastSyncedAt) { decksViewModel.openDeck(deckId) }
                    val state = open?.takeIf { it.first == deckId }?.second ?: Load.Loading
                    val deckGame = (state as? Load.Ready)?.value?.game ?: selectedGame
                    BuiltDeckScreen(
                        state = state,
                        search = search,
                        ownedByName = ownedByName,
                        isBusy = isChangingDecks,
                        onBack = { navController.popBackStack() },
                        onSearch = { decksViewModel.search(deckGame, it) },
                        onChangeCard = { section, name, delta -> decksViewModel.changeCard(section, name, delta, viewModel::showBanner) },
                        onMoveCard = { card, to -> decksViewModel.moveCard(card, to, viewModel::showBanner) },
                        onOpenCard = { listsViewModel.showVersions(deckGame, it) },
                        onWantMissing = { listsViewModel.openForm(it.toOwnedDeck(), missingOnly = true) },
                        onShareLink = { deck ->
                            if (!deck.isPublic) viewModel.showBanner("Make the deck public so that others can open the link.")
                            shareText(deck.name, "${deck.name}: $WEB_APP/decks/${deck.id}")
                        },
                        onShareText = { deck -> shareText(deck.name, deck.asText()) },
                        onSave = { settings, onDone -> decksViewModel.save(deckId, settings, viewModel::showBanner, onDone) },
                        onDelete = { decksViewModel.delete(deckId, viewModel::showBanner) { navController.popBackStack() } },
                        onCopy = { deck ->
                            val settings = DeckSettings(deck.name, deck.format, isPublic = false)
                            decksViewModel.create(deck.game, settings, copyOf = deck.id, tell = viewModel::showBanner, onCreated = ::openBuiltDeck)
                        },
                        onRetry = { decksViewModel.openDeck(deckId) },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(TopLevelTab.SCAN.route) {
                    ScanScreen(
                        game = selectedGame,
                        state = scanState,
                        onStart = scanViewModel::start,
                        onStop = { scanViewModel.stop() },
                        wantsPicture = { scanViewModel.wantsPicture },
                        onPicture = { scanViewModel.look(selectedGame, it) },
                        onPhoto = { scanViewModel.read(selectedGame, it) },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(TopLevelTab.LISTS.route) {
                    val isSignedIn = account is AccountState.SignedIn
                    LaunchedEffect(account) {
                        listsViewModel.refreshOthers()
                        friendsViewModel.refresh()
                    }
                    val isFriendsOpen = showsFriends || tourStep?.let { TOUR[it].target } == "friends"
                    Column {
                        ListsOrFriends(
                            showsFriends = isFriendsOpen,
                            news = news,
                            onSelect = { showsFriends = it }
                        )
                        if (isFriendsOpen) {
                            FriendsScreen(
                                state = friends.takeIf { isSignedIn },
                                search = peopleSearch,
                                isBusy = isChangingFriends,
                                onSearch = friendsViewModel::search,
                                onAdd = { friendsViewModel.add(it, viewModel::showBanner) },
                                onRemove = { friendsViewModel.remove(it, viewModel::showBanner) },
                                onOpen = { navController.navigate("friend/${Uri.encode(it)}") { launchSingleTop = true } },
                                onChat = ::openChat,
                                onTrouble = { name, kind -> trouble = name to kind },
                                onUnblock = { friendsViewModel.unblock(it, viewModel::showBanner) },
                                onSignIn = viewModel::showAccountSheet,
                                onRetry = friendsViewModel::refresh,
                                bottomContentPadding = floatingBarClearance
                            )
                        } else {
                            ListsScreen(
                                game = selectedGame,
                                ownLists = ownLists,
                                others = othersLists,
                                isSignedIn = isSignedIn,
                                onNewList = { listsViewModel.openForm(selectedGame) },
                                onOpenList = ::openList,
                                onSignIn = viewModel::showAccountSheet,
                                onRetryOthers = listsViewModel::refreshOthers,
                                bottomContentPadding = floatingBarClearance
                            )
                        }
                    }
                }

                composable(
                    route = "friend/{name}",
                    arguments = listOf(navArgument("name") { type = NavType.StringType })
                ) { entry ->
                    val name = entry.arguments?.getString("name").orEmpty()
                    var game by rememberSaveable { mutableStateOf(selectedGame) }
                    LaunchedEffect(name, game) { friendsViewModel.openFriend(name, game) }
                    FriendScreen(
                        // Until the friend that was open before has made way for this one.
                        friend = openFriend?.takeIf { it.name == name && it.game == game } ?: OpenFriend(name, game),
                        isBusy = isChangingFriends,
                        onBack = { navController.popBackStack() },
                        onSelectGame = { game = it },
                        onOpenList = ::openList,
                        onOpenCard = { card ->
                            val printing = card.card
                            if (printing != null) listsViewModel.showDetails(printing)
                            else listsViewModel.showVersions(game, card.cardName)
                        },
                        onChat = { offer ->
                            if (offer != null) chatViewModel.write(name, offer)
                            openChat(name)
                        },
                        onRecord = { given, received ->
                            tradesViewModel.start(game, name)
                            for ((cards, isGiven) in listOf(given to true, received to false)) {
                                for ((card, count) in cards) {
                                    card.card?.let { tradesViewModel.add(isGiven, it.toEntity(), it.setCode.orEmpty(), card.foil, count) }
                                }
                            }
                        },
                        onRemove = {
                            friendsViewModel.remove(name, viewModel::showBanner, onDone = { navController.popBackStack() })
                        },
                        onTrouble = { trouble = name to it },
                        onRetry = { friendsViewModel.openFriend(name, game) },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(
                    route = "chat/{name}",
                    arguments = listOf(navArgument("name") { type = NavType.StringType })
                ) { entry ->
                    val name = entry.arguments?.getString("name").orEmpty()
                    val chat by chatViewModel.chat.collectAsState()
                    val drafts by chatViewModel.drafts.collectAsState()
                    val lifecycle = LocalLifecycleOwner.current.lifecycle
                    var attempt by remember { mutableIntStateOf(0) }
                    LaunchedEffect(name, account, attempt) {
                        if (account is AccountState.SignedIn) lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) { chatViewModel.watch(name) }
                    }
                    // What was read there no longer counts as new.
                    DisposableEffect(name) { onDispose(friendsViewModel::refresh) }
                    ChatScreen(
                        chat = chat?.takeIf { it.name == name } ?: OpenChat(name),
                        draft = drafts[name].orEmpty(),
                        accent = VaultAccent,
                        onBack = { navController.popBackStack() },
                        onWrite = { chatViewModel.write(name, it) },
                        onSend = { chatViewModel.send(name, viewModel::showBanner) },
                        onDelete = { chatViewModel.delete(name, it, viewModel::showBanner) },
                        onOlder = { chatViewModel.loadOlder(name, viewModel::showBanner) },
                        onRetry = { attempt++ },
                        onTrouble = { trouble = name to it },
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(
                    route = "list/{listId}",
                    arguments = listOf(navArgument("listId") { type = NavType.StringType })
                ) { entry ->
                    val listId = entry.arguments?.getString("listId").orEmpty()
                    LaunchedEffect(listId) { listsViewModel.open(listId) }
                    // Until the list that was open before has made way for this one.
                    val state = openList.takeIf { it.listId == null || it.listId == listId } ?: OpenListState.Loading
                    ListDetailScreen(
                        state = state,
                        prices = listPrices,
                        sort = listSort,
                        onSortChange = listsViewModel::updateSort,
                        onBack = { navController.popBackStack() },
                        onAddCard = { if (state is OpenListState.Own) listsViewModel.openAddCard(state.list) },
                        onEdit = { if (state is OpenListState.Own) listsViewModel.openForm(state.list.game, state.list) },
                        onAdjustItem = { item, delta -> listsViewModel.adjustListItem(listId, item, delta) },
                        onShareLink = {
                            when (state) {
                                is OpenListState.Own -> if (account is AccountState.SignedIn) {
                                    listsViewModel.prepareSharing(state.list)
                                    shareLink(state.list.name, state.items.sumOf { it.listQuantity }, listId)
                                } else {
                                    viewModel.showAccountSheet()
                                }
                                is OpenListState.Theirs ->
                                    shareLink(state.list.name, state.cards.sumOf { it.entry.quantity }, listId)
                                else -> Unit
                            }
                        },
                        onShareText = { state.asText()?.let { (name, text) -> shareText(name, text) } },
                        onFollow = { list, following ->
                            if (account is AccountState.SignedIn) listsViewModel.setFollowing(list, following)
                            else viewModel.showAccountSheet()
                        },
                        onOpenOwnCard = listsViewModel::showDetails,
                        onOpenCard = listsViewModel::showDetails,
                        onOpenVersions = listsViewModel::showVersions,
                        onSignIn = viewModel::showAccountSheet,
                        onRetry = listsViewModel::retry,
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(TopLevelTab.SETTINGS.route) {
                    val isSignedIn = account is AccountState.SignedIn
                    LaunchedEffect(isSignedIn) { if (isSignedIn) pricesViewModel.loadAlerts() }
                    SettingsScreen(
                        uniqueCardsOnly = uniqueCardsOnly,
                        onUniqueCardsOnlyChange = viewModel::setUniqueCardsOnly,
                        look = look,
                        onLookChange = onLookChange,
                        accountSettings = {
                            AccountSettings(
                                account = account,
                                sync = syncStatus,
                                onSignIn = viewModel::showAccountSheet,
                                onManage = viewModel::showProfile,
                                onSyncNow = viewModel::syncNow,
                                onSignOut = { viewModel.signOut() },
                                onDelete = viewModel::askToDeleteAccount
                            )
                        },
                        notificationSettings = {
                            NotificationSettings(
                                isSignedIn = isSignedIn,
                                notifies = notifies,
                                onNotify = pricesViewModel::setNotifies,
                                onRefused = ::explainRefusal,
                                onSignIn = viewModel::showAccountSheet
                            )
                        },
                        alertSettings = {
                            AlertSettings(
                                state = priceAlerts.takeIf { isSignedIn },
                                notifies = notifies,
                                onChange = { pricesViewModel.setPercentages(it, viewModel::showBanner) },
                                onNotify = pricesViewModel::setNotifies,
                                onRefused = ::explainRefusal,
                                onRetry = pricesViewModel::loadAlerts,
                                onSignIn = viewModel::showAccountSheet
                            )
                        },
                        pageSettings = {
                            val page by friendsViewModel.page.collectAsState()
                            val linkTo = { shown: PublicPage -> "$WEB_APP/people/${Uri.encode(shown.username)}" }
                            LaunchedEffect(isSignedIn) { if (isSignedIn) friendsViewModel.loadPage() }
                            PublicPageSettings(
                                state = page.takeIf { isSignedIn },
                                isBusy = isChangingFriends,
                                onSave = { friendsViewModel.savePage(it, viewModel::showBanner) },
                                onShare = { shareText("${it.username} on Banishd", linkTo(it)) },
                                onOpen = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(linkTo(it)))) },
                                onRetry = friendsViewModel::loadPage,
                                onSignIn = viewModel::showAccountSheet
                            )
                        },
                        transferSettings = {
                            TransferSettings(
                                game = selectedGame,
                                lastImport = lastImport,
                                onExport = { transferViewModel.export(selectedGame, it, viewModel::showBanner) },
                                onImport = { transferViewModel.read(selectedGame, it) },
                                onUndoImport = { transferViewModel.undoImport(viewModel::showBanner) }
                            )
                        },
                        bottomContentPadding = floatingBarClearance
                    )
                }
            }

            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
            ) {
                SnackbarHost(
                    hostState = snackbarHostState,
                    modifier = Modifier.align(Alignment.CenterHorizontally)
                )
                if (currentRoute != "duel") Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(
                                0f to Color.Transparent,
                                0.55f to VaultBackground.copy(alpha = 0.85f),
                                1f to VaultBackground
                            )
                        )
                        .navigationBarsPadding()
                        .padding(top = 28.dp, bottom = FloatingNavBarBottomMargin),
                    contentAlignment = Alignment.Center
                ) {
                    FloatingNavBar(
                        items = navItems,
                        selectedKey = TopLevelTab.of(currentRoute).route,
                        accent = VaultAccent,
                        onSelect = { navController.openTab(it.key, TopLevelTab.SETS.route, atTab = isTopLevel) }
                    )
                }
            }
        }
    }

    addCard?.let { state ->
        AddCardSheet(
            state = state,
            onQueryChange = listsViewModel::updateAddCardQuery,
            onSelectName = listsViewModel::selectAddCardName,
            onBack = listsViewModel::backToAddCardResults,
            onAdd = listsViewModel::addCardToList,
            onDismiss = listsViewModel::closeAddCard
        )
    }

    versions?.let {
        VersionsSheet(
            it,
            onSelect = listsViewModel::chooseVersion,
            onAdd = listsViewModel::addVersion,
            onDismiss = listsViewModel::closeVersions
        )
    }

    cardForTrade?.let {
        TradeCardSheet(
            picker = it,
            onQueryChange = tradesViewModel::search,
            onSelectName = tradesViewModel::chooseName,
            onSelect = tradesViewModel::choosePrinting,
            onDismiss = tradesViewModel::closePicker
        )
    }

    detailCard?.let { item ->
        CardDetailBottomSheet(
            item = item,
            onDismiss = listsViewModel::hideDetails,
            onAdjustQuantity = { delta, kind -> viewModel.adjustCardQuantity(item.card.id, delta, kind) },
            onToggleFavorite = { viewModel.toggleCardFavorite(item.card.id) },
            lists = cardLists
        )
    }

    trouble?.let { (name, kind) ->
        // Away from the screens of someone who is no friend any more.
        val leave = {
            trouble = null
            if (!isTopLevel && !navController.popBackStack(TopLevelTab.LISTS.route, inclusive = false)) navController.popBackStack()
        }
        TroubleDialog(
            name = name,
            trouble = kind,
            isBusy = isChangingFriends,
            onBlock = { friendsViewModel.block(name, viewModel::showBanner, onDone = { leave() }) },
            onReport = { reason, blocks ->
                friendsViewModel.report(name, reason, blocks, viewModel::showBanner, onDone = { if (blocks) leave() else trouble = null })
            },
            onDismiss = { trouble = null }
        )
    }

    market?.let { CardmarketSheet(it, onDismiss = cardmarketViewModel::close) }

    listForm?.let { form ->
        ListFormSheet(
            form = form,
            isSignedIn = account is AccountState.SignedIn,
            onLoadPeople = listsViewModel::loadPeople,
            onSearchPeople = listsViewModel::searchPeople,
            onTogglePerson = listsViewModel::togglePerson,
            onSignIn = viewModel::showAccountSheet,
            onSave = { name, type, isPublic, missingOnly ->
                listsViewModel.saveList(name, type, isPublic, missingOnly, ::openList)
            },
            onDelete = {
                navController.popBackStack()
                form.list?.let { listsViewModel.deleteList(it.id) }
            },
            onDismiss = listsViewModel::closeForm
        )
    }

    tourStep?.let { index ->
        TourOverlay(
            index = index,
            look = look,
            onLookChange = onLookChange,
            onGoTo = ::showTourStep,
            onEnd = {
                tourStep = null
                onTourSeen()
            }
        )
    }

    // The first time the app is opened: an invitation to sign in, and after that the tour.
    var isTourDue by rememberSaveable { mutableStateOf(!isTourSeen()) }
    val isCovered = isAccountSheetVisible || isProfileVisible || availableUpdate != null
    LaunchedEffect(account, isCovered, isTopLevel, isTourDue) {
        if (account == AccountState.SignedOut && takeAccountInvitation()) {
            viewModel.showAccountSheet()
        } else if (isTourDue && isTopLevel && !isCovered && account != AccountState.Loading) {
            delay(500) // so that the first screen is seen first
            isTourDue = false
            showTourStep(0)
        }
    }

    if (isAccountSheetVisible) {
        SignInScreen(
            form = accountForm,
            knownUsername = (account as? AccountState.SignInAgain)?.username,
            onSignedIn = viewModel::joinAccount,
            onRetry = viewModel::showAccountSheet,
            onDismiss = viewModel::hideAccountSheet
        )
    }

    if (isProfileVisible) ProfileScreen(onDismiss = viewModel::hideProfile)

    importPreview?.let { preview ->
        ImportDialog(
            preview = preview,
            onImport = { replace -> transferViewModel.import(replace, viewModel::showBanner) },
            onDismiss = transferViewModel::dismiss
        )
    }

    accountDeletion?.let { form ->
        DeleteAccountDialog(form, onDelete = viewModel::deleteAccount, onCancel = viewModel::cancelAccountDeletion)
    }

    signOutProblem?.let { problem ->
        SignOutAnywayDialog(
            problem = problem,
            onSignOut = { viewModel.signOut(discardUnsaved = true) },
            onCancel = viewModel::cancelSignOut
        )
    }

    availableUpdate?.let { update ->
        AlertDialog(
            onDismissRequest = viewModel::dismissUpdateDialog,
            containerColor = VaultSurface,
            shape = RoundedCornerShape(10.dp),
            title = {
                Text(
                    text = "Update Available",
                    color = TextPrimary,
                    fontWeight = FontWeight.SemiBold
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(
                        color = VaultSurfaceElevated,
                        shape = RoundedCornerShape(6.dp)
                    ) {
                        Text(
                            text = "v${update.currentVersion} → v${update.latestVersion}",
                            fontFamily = MonoFont,
                            style = MaterialTheme.typography.labelMedium,
                            color = VaultEmerald,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                    Text(
                        text = update.releaseTitle,
                        style = MaterialTheme.typography.titleMedium,
                        color = TextPrimary
                    )
                    if (update.releaseNotes.isNotBlank()) {
                        Text(
                            text = update.releaseNotes,
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextSecondary,
                            maxLines = 6,
                            overflow = TextOverflow.Ellipsis
                        )
                    } else {
                        Text(
                            text = "A newer version has been published on GitHub.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextSecondary
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(update.downloadUrl))
                        context.startActivity(intent)
                        viewModel.dismissUpdateDialog()
                    },
                    shape = RoundedCornerShape(8.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = VaultPrimary,
                        contentColor = VaultOnPrimary
                    )
                ) {
                    Text(
                        text = if (update.hasDirectApk) "Download Update" else "View Release",
                        fontWeight = FontWeight.SemiBold
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = viewModel::dismissUpdateDialog) {
                    Text("Later", color = TextSecondary)
                }
            }
        )
    }
}
