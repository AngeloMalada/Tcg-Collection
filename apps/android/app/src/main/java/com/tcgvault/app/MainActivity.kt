package com.tcgvault.app

import android.content.Intent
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
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import com.tcgvault.app.ui.components.FloatingNavBar
import com.tcgvault.app.ui.components.FloatingNavBarBottomMargin
import com.tcgvault.app.ui.components.FloatingNavBarHeight
import com.tcgvault.app.ui.components.FloatingNavItem
import com.tcgvault.app.ui.components.gameAccentColor
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CollectionsBookmark
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Settings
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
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
import com.tcgvault.app.ui.components.TopLeftGameSelector
import com.tcgvault.app.data.sync.AccountState
import com.tcgvault.app.ui.screens.AccountSettings
import com.tcgvault.app.ui.screens.AccountSheet
import com.tcgvault.app.ui.screens.CollectionScreen
import com.tcgvault.app.ui.screens.SignOutAnywayDialog
import com.tcgvault.app.ui.screens.ListsScreen
import com.tcgvault.app.ui.screens.AddCardSheet
import com.tcgvault.app.ui.screens.OpenSharedListSheet
import com.tcgvault.app.ui.screens.SharedListScreen
import com.tcgvault.app.ui.screens.SetDetailScreen
import com.tcgvault.app.ui.screens.SetsScreen
import com.tcgvault.app.ui.screens.SettingsScreen
import com.tcgvault.app.ui.theme.MonoFont
import com.tcgvault.app.ui.theme.SubtleBorder
import com.tcgvault.app.ui.theme.TcgVaultTheme
import com.tcgvault.app.ui.theme.TextMuted
import com.tcgvault.app.ui.theme.TextPrimary
import com.tcgvault.app.ui.theme.TextSecondary
import com.tcgvault.app.ui.theme.VaultAccentWhite
import com.tcgvault.app.ui.theme.VaultBackground
import com.tcgvault.app.ui.theme.VaultEmerald
import com.tcgvault.app.ui.theme.VaultSurface
import com.tcgvault.app.ui.theme.VaultSurfaceElevated
import com.tcgvault.app.ui.viewmodel.TcgViewModel
import com.tcgvault.app.data.model.SharedListLink
import java.net.URLDecoder
import java.net.URLEncoder

class MainActivity : ComponentActivity() {
    /** A friend's list that arrived as a tcgvault:// link or shared text, waiting to be opened. */
    private val sharedListText: MutableState<String?> = mutableStateOf(null)

    override fun onStart() {
        super.onStart()
        // Pick up what changed on other devices whenever the app comes to the front.
        (application as TcgVaultApp).syncManager.requestSync()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) sharedListText.value = intent.sharedText()
        val app = application as TcgVaultApp
        applySystemBars(app.isLightMode())
        setContent {
            var lightMode by remember { mutableStateOf(app.isLightMode()) }
            LaunchedEffect(lightMode) { applySystemBars(lightMode) }
            TcgVaultTheme(lightMode = lightMode) {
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
                TcgVaultRoot(
                    viewModel = vm,
                    sharedListText = sharedListText.value,
                    onSharedListTextHandled = { sharedListText.value = null },
                    lightMode = lightMode,
                    onToggleLightMode = {
                        lightMode = !lightMode
                        app.saveLightMode(lightMode)
                    },
                    takeAccountInvitation = app::takeAccountInvitation
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.sharedText()?.let { sharedListText.value = it }
    }

    /** A tcgvault://list link that was tapped, or text shared into the app from another one. */
    private fun Intent?.sharedText(): String? {
        val intent = this ?: return null
        return when (intent.action) {
            Intent.ACTION_VIEW -> intent.dataString?.takeIf {
                intent.data?.scheme == SharedListLink.SCHEME || intent.data?.host == SharedListLink.WEB_HOST
            }
            Intent.ACTION_SEND -> if (intent.type?.startsWith("text/") == true) {
                intent.getStringExtra(Intent.EXTRA_TEXT)?.takeIf { it.isNotBlank() }
            } else {
                null
            }
            else -> null
        }
    }

    /** Status/navigation bar icons must be dark on the light theme and light on the dark one. */
    private fun applySystemBars(lightMode: Boolean) {
        val style = if (lightMode) {
            SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT)
        } else {
            SystemBarStyle.dark(AndroidColor.TRANSPARENT)
        }
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }
}

private const val SHARED_LIST_ROUTE = "shared-list"

private enum class TopLevelTab(val route: String, val label: String, val icon: ImageVector) {
    SETS("sets", "Catalog", Icons.Default.Layers),
    COLLECTION("collection", "Collection", Icons.Default.CollectionsBookmark),
    LISTS("lists", "Lists", Icons.Default.SwapHoriz),
    SETTINGS("settings", "Settings", Icons.Default.Settings)
}

@Composable
private fun TcgVaultRoot(
    viewModel: TcgViewModel,
    sharedListText: String?,
    onSharedListTextHandled: () -> Unit,
    lightMode: Boolean,
    onToggleLightMode: () -> Unit,
    takeAccountInvitation: () -> Boolean
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val snackbarHostState = remember { SnackbarHostState() }

    val selectedGame by viewModel.selectedGame.collectAsState()
    val selectedCategory by viewModel.selectedCategory.collectAsState()
    val setsQuery by viewModel.setsQuery.collectAsState()
    val sets by viewModel.sets.collectAsState()
    val isSyncing by viewModel.isSyncingCatalog.collectAsState()

    val precons by viewModel.precons.collectAsState()
    val activePreconCards by viewModel.activePreconCards.collectAsState()
    val isLoadingPreconCards by viewModel.isLoadingPreconCards.collectAsState()
    val addingPreconId by viewModel.isAddingPreconId.collectAsState()

    val collectionQuery by viewModel.collectionQuery.collectAsState()
    val ownedCards by viewModel.ownedCards.collectAsState()
    val stats by viewModel.stats.collectAsState()
    val uniqueCardsOnly by viewModel.uniqueCardsOnly.collectAsState()

    val activeSet by viewModel.activeSet.collectAsState()
    val activeSetCards by viewModel.activeSetCards.collectAsState()
    val setCardQuery by viewModel.setCardQuery.collectAsState()
    val setCardFilter by viewModel.setCardFilter.collectAsState()
    val setCardSort by viewModel.setCardSort.collectAsState()
    val isLoadingSetCards by viewModel.isLoadingSetCards.collectAsState()
    val setLoadError by viewModel.setLoadError.collectAsState()

    val listType by viewModel.selectedListType.collectAsState()
    val listItems by viewModel.listItems.collectAsState()
    val listQuantities by viewModel.listQuantities.collectAsState()
    val isOpenSharedListSheetVisible by viewModel.isOpenSharedListSheetVisible.collectAsState()
    val sharedList by viewModel.sharedList.collectAsState()
    val isResolvingSharedList by viewModel.isResolvingSharedList.collectAsState()
    val addCard by viewModel.addCard.collectAsState()

    val account by viewModel.account.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val accountForm by viewModel.accountForm.collectAsState()
    val isAccountSheetVisible by viewModel.isAccountSheetVisible.collectAsState()
    val signOutProblem by viewModel.signOutProblem.collectAsState()

    val statusBanner by viewModel.statusBanner.collectAsState()
    val availableUpdate by viewModel.availableUpdate.collectAsState()
    val context = LocalContext.current

    LaunchedEffect(statusBanner) {
        statusBanner?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            viewModel.dismissBanner()
        }
    }

    fun openSharedList(raw: String) {
        if (viewModel.openSharedList(raw)) {
            navController.navigate(SHARED_LIST_ROUTE) { launchSingleTop = true }
        }
    }

    // A tapped tcgvault:// link, or a list shared in from another app, opens the Shared list screen.
    LaunchedEffect(sharedListText) {
        val text = sharedListText ?: return@LaunchedEffect
        openSharedList(text)
        onSharedListTextHandled()
    }

    fun shareText(subject: String, text: String) {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, text)
        }
        context.startActivity(Intent.createChooser(send, "Share ${listType.label.lowercase()}"))
    }

    val showChrome = TopLevelTab.entries.any { it.route == currentRoute }
    val navItems = remember {
        TopLevelTab.entries.map { FloatingNavItem(key = it.route, label = it.label, icon = it.icon) }
    }

    Scaffold(
        containerColor = VaultBackground,
        topBar = {
            if (showChrome) {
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
                            TopLeftGameSelector(
                                selected = selectedGame,
                                onSelect = viewModel::selectGame
                            )
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                AnimatedVisibility(
                                    visible = isSyncing,
                                    enter = fadeIn(tween(200)),
                                    exit = fadeOut(tween(250))
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(12.dp),
                                            strokeWidth = 1.6.dp,
                                            color = TextMuted
                                        )
                                        Text(
                                            text = "SYNC",
                                            fontFamily = MonoFont,
                                            style = MaterialTheme.typography.labelMedium,
                                            color = TextMuted
                                        )
                                    }
                                }
                                IconButton(onClick = onToggleLightMode) {
                                    Icon(
                                        imageVector = if (lightMode) Icons.Default.DarkMode else Icons.Default.LightMode,
                                        contentDescription = if (lightMode) "Switch to dark mode" else "Switch to light mode",
                                        tint = TextSecondary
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
        // The floating nav bar overlays content, so top-level screens extend to the
        // bottom edge and pad their lists instead; detail screens keep the system inset.
        val navInsetBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
        val floatingBarClearance = FloatingNavBarHeight + FloatingNavBarBottomMargin + navInsetBottom + 16.dp
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(VaultBackground)
                .padding(
                    top = innerPadding.calculateTopPadding(),
                    bottom = if (showChrome) 0.dp else innerPadding.calculateBottomPadding()
                )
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
                        selectedCategory = selectedCategory,
                        sets = sets,
                        precons = precons,
                        activePreconCards = activePreconCards,
                        isLoadingPreconCards = isLoadingPreconCards,
                        addingPreconId = addingPreconId,
                        query = setsQuery,
                        isSyncing = isSyncing,
                        onSelectCategory = viewModel::selectCategory,
                        onQueryChange = viewModel::updateSetsQuery,
                        onSetClick = { setId ->
                            viewModel.openSet(setId)
                            val encoded = URLEncoder.encode(setId, "UTF-8")
                            navController.navigate("set/$encoded")
                        },
                        onInspectPrecon = viewModel::selectPreconForDetail,
                        onAddPreconToCollection = viewModel::addPreconToCollection,
                        onRemovePreconFromCollection = viewModel::removePreconFromCollection,
                        onCreateCustomPrecon = viewModel::createCustomPrecon,
                        onToggleSetFavorite = viewModel::toggleSetFavorite,
                        onTogglePreconFavorite = viewModel::togglePreconFavorite,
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
                        query = setCardQuery,
                        ownershipFilter = setCardFilter,
                        sortOrder = setCardSort,
                        isLoadingCards = isLoadingSetCards,
                        loadError = setLoadError,
                        onBack = { navController.popBackStack() },
                        onQueryChange = viewModel::updateSetCardQuery,
                        onFilterChange = viewModel::updateSetCardFilter,
                        onSortChange = viewModel::updateSetCardSort,
                        onCardQuickAdd = viewModel::onCardQuickAdd,
                        onAdjustQuantity = viewModel::adjustCardQuantity,
                        onToggleCardFavorite = viewModel::toggleCardFavorite,
                        listQuantities = listQuantities,
                        onAdjustList = viewModel::adjustListQuantity
                    )
                }

                composable(TopLevelTab.COLLECTION.route) {
                    CollectionScreen(
                        stats = stats,
                        ownedCards = ownedCards,
                        query = collectionQuery,
                        onQueryChange = viewModel::updateCollectionQuery,
                        onAdjustQuantity = viewModel::adjustCardQuantity,
                        onToggleCardFavorite = viewModel::toggleCardFavorite,
                        listQuantities = listQuantities,
                        onAdjustList = viewModel::adjustListQuantity,
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(TopLevelTab.LISTS.route) {
                    ListsScreen(
                        game = selectedGame,
                        listType = listType,
                        items = listItems,
                        listQuantities = listQuantities,
                        onSelectListType = viewModel::selectListType,
                        onAdjustList = viewModel::adjustListQuantity,
                        onAdjustItem = viewModel::adjustListItem,
                        onAdjustQuantity = viewModel::adjustCardQuantity,
                        onToggleCardFavorite = viewModel::toggleCardFavorite,
                        onAddCard = viewModel::openAddCard,
                        onShareLink = {
                            viewModel.linkMessageForCurrentList()?.let { text ->
                                shareText("My ${listType.label.lowercase()} (${selectedGame.displayName})", text)
                            }
                        },
                        onShareText = {
                            viewModel.listTextForCurrentList()?.let { text ->
                                shareText("My ${listType.label.lowercase()} (${selectedGame.displayName})", text)
                            }
                        },
                        onOpenFriendList = viewModel::showOpenSharedListSheet,
                        bottomContentPadding = floatingBarClearance
                    )
                }

                composable(SHARED_LIST_ROUTE) {
                    SharedListScreen(
                        state = sharedList,
                        fallbackGame = selectedGame,
                        isResolving = isResolvingSharedList,
                        listQuantities = listQuantities,
                        onBack = { navController.popBackStack() },
                        onTheirListTypeChange = viewModel::setSharedListType,
                        onAdjustQuantity = viewModel::adjustCardQuantity,
                        onToggleCardFavorite = viewModel::toggleCardFavorite,
                        onAdjustList = viewModel::adjustListQuantity
                    )
                }

                composable(TopLevelTab.SETTINGS.route) {
                    SettingsScreen(
                        uniqueCardsOnly = uniqueCardsOnly,
                        onUniqueCardsOnlyChange = viewModel::setUniqueCardsOnly,
                        lightMode = lightMode,
                        onLightModeChange = { enabled -> if (enabled != lightMode) onToggleLightMode() },
                        accountSettings = {
                            AccountSettings(
                                account = account,
                                sync = syncStatus,
                                onSignIn = viewModel::showAccountSheet,
                                onSyncNow = viewModel::syncNow,
                                onSignOut = { viewModel.signOut() }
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
                AnimatedVisibility(
                    visible = showChrome,
                    enter = fadeIn(tween(200)) + slideInVertically(tween(260)) { it },
                    exit = fadeOut(tween(150)) + slideOutVertically(tween(200)) { it }
                ) {
                    Box(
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
                            selectedKey = currentRoute,
                            accent = gameAccentColor(selectedGame),
                            onSelect = { item ->
                                if (item.key != currentRoute) {
                                    navController.navigate(item.key) {
                                        popUpTo(TopLevelTab.SETS.route) { saveState = true }
                                        launchSingleTop = true
                                        restoreState = true
                                    }
                                }
                            }
                        )
                    }
                }
            }
        }
    }

    addCard?.let { state ->
        AddCardSheet(
            state = state,
            game = selectedGame,
            listType = listType,
            onQueryChange = viewModel::updateAddCardQuery,
            onSelectName = viewModel::selectAddCardName,
            onBack = viewModel::backToAddCardResults,
            onAdd = viewModel::addCardToList,
            onDismiss = viewModel::closeAddCard
        )
    }

    if (isOpenSharedListSheetVisible) {
        OpenSharedListSheet(
            onOpen = { text -> openSharedList(text) },
            onDismiss = viewModel::hideOpenSharedListSheet
        )
    }

    LaunchedEffect(account) {
        if (account == AccountState.SignedOut && takeAccountInvitation()) viewModel.showAccountSheet()
    }

    if (isAccountSheetVisible) {
        AccountSheet(
            form = accountForm,
            knownUsername = (account as? AccountState.SignInAgain)?.username,
            onSubmit = viewModel::submitAccount,
            onDismiss = viewModel::hideAccountSheet
        )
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
                        containerColor = VaultAccentWhite,
                        contentColor = VaultBackground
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
