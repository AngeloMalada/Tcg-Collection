package com.banishd.app.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.local.entity.PreconDeckEntity
import com.banishd.app.data.local.model.PreconCardDetail
import com.banishd.app.data.local.model.PreconWithSummary
import com.banishd.app.data.local.model.SetWithProgress
import com.banishd.app.data.model.SetCategoryClassifier
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.magicArchetype
import com.banishd.app.data.model.TradeMatcher
import com.banishd.app.data.remote.FoundCard
import com.banishd.app.data.remote.MagicFormat
import com.banishd.app.data.remote.MetaRanking
import com.banishd.app.data.repository.CardSearch
import com.banishd.app.ui.components.FavoriteStarButton
import com.banishd.app.ui.components.VaultSearchBar
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultGold
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.tourTarget
import com.banishd.app.ui.viewmodel.Load

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun SetsScreen(
    selectedGame: TcgGame,
    selectedCategory: String?,
    sets: List<SetWithProgress>,
    precons: List<PreconWithSummary>,
    activePreconCards: List<PreconCardDetail>,
    isLoadingPreconCards: Boolean,
    addingPreconId: String?,
    cardSearch: CardSearch,
    /** Copies of any version, by [TradeMatcher.normalizeName]. */
    ownedByName: Map<String, Int>,
    onOpenCard: (name: String) -> Unit,
    onScanToAdd: () -> Unit,
    query: String,
    isSyncing: Boolean,
    onSelectCategory: (String?) -> Unit,
    onQueryChange: (String) -> Unit,
    onSetClick: (String) -> Unit,
    onInspectPrecon: (String?) -> Unit,
    onAddPreconToCollection: (String) -> Unit,
    onRemovePreconFromCollection: (String) -> Unit,
    onCreateCustomPrecon: (String, TcgGame, String, Int, String, Boolean) -> Unit,
    onChangeCustomPrecon: (id: String, name: String, category: String, year: Int, cardLines: String) -> Unit,
    onDeleteCustomPrecon: (String) -> Unit,
    onToggleSetFavorite: (String) -> Unit,
    onTogglePreconFavorite: (String) -> Unit,
    ranking: Load<MetaRanking>,
    /** The formats of Magic there are tournament decks for, and the one [ranking] is of. */
    formats: List<MagicFormat>,
    selectedFormat: String?,
    onSelectFormat: (String) -> Unit,
    onLoadRanking: () -> Unit,
    onOpenArchetype: (String) -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    val hasMeta = selectedGame == TcgGame.YUGIOH || formats.isNotEmpty()
    val isMeta = hasMeta && selectedCategory == SetCategoryClassifier.META_CATEGORY
    LaunchedEffect(isMeta, selectedGame) { if (isMeta) onLoadRanking() }
    var inspectedPrecon by remember { mutableStateOf<PreconWithSummary?>(null) }
    var showCreatePreconDialog by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()

    val setComparator = remember {
        compareByDescending<SetWithProgress> { it.set.isFavorite }
            .thenByDescending { it.set.releaseDate }
            .thenBy { it.set.name }
    }

    val groupedSets = remember(selectedGame, sets) {
        val byCategory = sets.groupBy { item ->
            SetCategoryClassifier.categoryFor(item.set.game, item.set.setType, item.set.name)
        }
        val orderedKeys = SetCategoryClassifier.categoryOrder(selectedGame)
            .filter { byCategory.containsKey(it) } +
            byCategory.keys.filterNot { it in SetCategoryClassifier.categoryOrder(selectedGame) }
        orderedKeys.map { category ->
            category to byCategory.getValue(category).sortedWith(setComparator)
        }
    }

    val universesBeyondSets = remember(selectedGame, sets) {
        if (selectedGame != TcgGame.MTG) emptyList()
        else sets.filter { SetCategoryClassifier.isUniversesBeyond(it.set.game, it.set.code, it.set.name) }
            .sortedWith(setComparator)
    }

    val universesBeyondPrecons = remember(selectedGame, precons) {
        if (selectedGame != TcgGame.MTG) emptyList()
        else precons.filter { SetCategoryClassifier.isUniversesBeyond(it.precon.game, it.precon.setCode, it.precon.name) }
    }

    val isUbSelected = selectedCategory == SetCategoryClassifier.UNIVERSES_BEYOND_CATEGORY
    val visiblePrecons = when (selectedCategory) {
        null, SetCategoryClassifier.PRECONS_CATEGORY -> precons
        SetCategoryClassifier.UNIVERSES_BEYOND_CATEGORY -> universesBeyondPrecons
        else -> emptyList()
    }
    val showPreconsSection = visiblePrecons.isNotEmpty() || selectedCategory == SetCategoryClassifier.PRECONS_CATEGORY

    val visibleSetGroups = remember(groupedSets, selectedCategory, universesBeyondSets) {
        when (selectedCategory) {
            null -> groupedSets
            SetCategoryClassifier.CARDS_CATEGORY, SetCategoryClassifier.PRECONS_CATEGORY -> emptyList()
            SetCategoryClassifier.UNIVERSES_BEYOND_CATEGORY ->
                if (universesBeyondSets.isNotEmpty()) {
                    listOf(SetCategoryClassifier.UNIVERSES_BEYOND_CATEGORY to universesBeyondSets)
                } else {
                    emptyList()
                }
            else -> groupedSets.filter { it.first == selectedCategory }
        }
    }

    val isCards = selectedCategory == SetCategoryClassifier.CARDS_CATEGORY
    // Below the sets with the same name, wherever sets are shown.
    val showsCards = !isMeta && selectedCategory != SetCategoryClassifier.PRECONS_CATEGORY
    val visibleCards = if (showsCards) cardSearch.cards else emptyList()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp)
    ) {
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.tourTarget("search"),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            VaultSearchBar(
                query = query,
                onQueryChange = onQueryChange,
                placeholder = "Search cards, sets, or precons...",
                modifier = Modifier.weight(1f)
            )
            Box(Modifier.tourTarget("scan-to-add")) {
                ListActionButton("Scan to add", onScanToAdd, icon = Icons.Default.PhotoCamera, sidePadding = 10.dp)
            }
        }

        if (groupedSets.isNotEmpty() || precons.isNotEmpty() || isMeta || isCards || query.isNotBlank()) {
            Spacer(modifier = Modifier.height(10.dp))
            val pills = rememberLazyListState()
            // The chosen pill may be past the edge of the screen.
            LaunchedEffect(selectedCategory) {
                val shown = pills.layoutInfo
                val pill = shown.visibleItemsInfo.find { it.key == (selectedCategory ?: "ALL") }
                if (pill != null && pill.offset >= 0 && pill.offset + pill.size <= shown.viewportEndOffset) return@LaunchedEffect
                val categories = buildList {
                    add(SetCategoryClassifier.CARDS_CATEGORY)
                    groupedSets.forEach { add(it.first) }
                    if (selectedGame == TcgGame.MTG) add(SetCategoryClassifier.UNIVERSES_BEYOND_CATEGORY)
                    add(SetCategoryClassifier.PRECONS_CATEGORY)
                    if (hasMeta) add(SetCategoryClassifier.META_CATEGORY)
                    add(null)
                }
                val index = categories.indexOf(selectedCategory)
                if (index >= 0) pills.animateScrollToItem(index)
            }
            LazyRow(
                state = pills,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .tourTarget("categories")
            ) {
                item(key = SetCategoryClassifier.CARDS_CATEGORY) {
                    CategoryPill(
                        label = "Cards",
                        count = cardSearch.cards.size.takeIf { cardSearch.query.isNotEmpty() },
                        selected = isCards,
                        onClick = { onSelectCategory(SetCategoryClassifier.CARDS_CATEGORY) }
                    )
                }

                items(groupedSets, key = { it.first }) { (category, itemsInCategory) ->
                    CategoryPill(
                        label = category,
                        count = itemsInCategory.size,
                        selected = selectedCategory == category,
                        onClick = { onSelectCategory(category) }
                    )
                }

                if (selectedGame == TcgGame.MTG) {
                    item(key = SetCategoryClassifier.UNIVERSES_BEYOND_CATEGORY) {
                        CategoryPill(
                            label = "Universes Beyond",
                            count = universesBeyondSets.size + universesBeyondPrecons.size,
                            selected = isUbSelected,
                            onClick = { onSelectCategory(SetCategoryClassifier.UNIVERSES_BEYOND_CATEGORY) }
                        )
                    }
                }

                item(key = SetCategoryClassifier.PRECONS_CATEGORY) {
                    CategoryPill(
                        label = "Precons",
                        count = precons.size,
                        selected = selectedCategory == SetCategoryClassifier.PRECONS_CATEGORY,
                        onClick = { onSelectCategory(SetCategoryClassifier.PRECONS_CATEGORY) }
                    )
                }

                if (hasMeta) {
                    item(key = SetCategoryClassifier.META_CATEGORY) {
                        CategoryPill(
                            label = "Meta",
                            count = (ranking as? Load.Ready)?.value?.archetypes?.size,
                            selected = isMeta,
                            onClick = { onSelectCategory(SetCategoryClassifier.META_CATEGORY) }
                        )
                    }
                }

                item(key = "ALL") {
                    CategoryPill(
                        label = "All",
                        count = sets.size + precons.size + cardSearch.cards.size,
                        selected = selectedCategory == null,
                        onClick = { onSelectCategory(null) }
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        if (isMeta) {
            if (selectedGame == TcgGame.MTG) {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp)
                ) {
                    items(formats, key = { it.id }) { format ->
                        CategoryPill(format.name, count = null, format.id == selectedFormat) { onSelectFormat(format.id) }
                    }
                }
            }
            MetaRankingList(
                game = selectedGame,
                ranking = ranking,
                query = query,
                onOpen = { onOpenArchetype(if (selectedGame == TcgGame.MTG) magicArchetype(selectedFormat.orEmpty(), it) else it) },
                onRetry = onLoadRanking,
                bottomContentPadding = bottomContentPadding
            )
        } else if (!showPreconsSection && visibleSetGroups.isEmpty() && visibleCards.isEmpty()) {
            val (title, note) = emptyMessage(selectedGame, isCards, showsCards, query, cardSearch, isSyncing)
            Surface(
                color = VaultSurface,
                shape = RoundedCornerShape(8.dp),
                border = BorderStroke(1.dp, SubtleBorder),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 20.dp)
            ) {
                Column(
                    modifier = Modifier.padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        color = TextPrimary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = note,
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextMuted
                    )
                }
            }
        } else {
            LazyColumn(
                state = listState,
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = bottomContentPadding)
            ) {
                visibleSetGroups.forEach { (category, categorySets) ->
                    item(key = "header:$category") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 4.dp, bottom = 2.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = category.uppercase(),
                                fontFamily = MonoFont,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = TextMuted
                            )
                            Text(
                                text = "${categorySets.size}",
                                fontFamily = MonoFont,
                                style = MaterialTheme.typography.labelMedium,
                                color = TextMuted
                            )
                        }
                    }
                    items(categorySets, key = { it.set.id }) { item ->
                        SetListCard(
                            item = item,
                            onClick = { onSetClick(item.set.id) },
                            onToggleFavorite = { onToggleSetFavorite(item.set.id) },
                            modifier = Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null)
                        )
                    }
                }

                if (showPreconsSection) {
                    item(key = "header:precons") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp, bottom = 2.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = if (isUbSelected) {
                                    "UNIVERSES BEYOND PRECONS · ${visiblePrecons.size}"
                                } else {
                                    "PRECONS & BOXED SETS · ${visiblePrecons.size}"
                                },
                                fontFamily = MonoFont,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = TextMuted
                            )
                            Surface(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable { showCreatePreconDialog = true },
                                color = VaultSurfaceElevated,
                                shape = RoundedCornerShape(6.dp),
                                border = BorderStroke(1.dp, SubtleBorder)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(
                                        Icons.Default.Add,
                                        contentDescription = null,
                                        tint = TextPrimary,
                                        modifier = Modifier.size(13.dp)
                                    )
                                    Text(
                                        text = "Custom",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = TextPrimary,
                                        fontWeight = FontWeight.Medium
                                    )
                                }
                            }
                        }
                    }
                    items(visiblePrecons, key = { it.precon.id }) { preconItem ->
                        PreconCard(
                            item = preconItem,
                            isAdding = addingPreconId == preconItem.precon.id,
                            onClick = {
                                inspectedPrecon = preconItem
                                onInspectPrecon(preconItem.precon.id)
                            },
                            onAdd = { onAddPreconToCollection(preconItem.precon.id) },
                            onRemove = { onRemovePreconFromCollection(preconItem.precon.id) },
                            onToggleFavorite = { onTogglePreconFavorite(preconItem.precon.id) },
                            modifier = Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null)
                        )
                    }
                }

                if (visibleCards.isNotEmpty()) {
                    item(key = "header:cards") { CardsHeader(visibleCards.size, cardSearch.offline) }
                    items(visibleCards, key = { "card:${it.name}" }) { card ->
                        FoundCardRow(
                            card = card,
                            game = selectedGame,
                            owned = ownedByName[TradeMatcher.normalizeName(card.name)] ?: 0,
                            onClick = { onOpenCard(card.name) },
                            modifier = Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null)
                        )
                    }
                }
            }
        }
    }

    var editedPrecon by remember { mutableStateOf<Pair<PreconDeckEntity, List<PreconCardDetail>>?>(null) }
    fun closePrecon() {
        inspectedPrecon = null
        onInspectPrecon(null)
    }
    if (inspectedPrecon != null) {
        val current = precons.firstOrNull { it.precon.id == inspectedPrecon?.precon?.id } ?: inspectedPrecon!!
        PreconDetailBottomSheet(
            current = current,
            cards = activePreconCards,
            isLoadingCards = isLoadingPreconCards,
            isAdding = addingPreconId == current.precon.id,
            onDismiss = ::closePrecon,
            onAddPrecon = { onAddPreconToCollection(current.precon.id) },
            onEdit = {
                editedPrecon = current.precon to activePreconCards
                closePrecon()
            },
            onDelete = {
                closePrecon()
                onDeleteCustomPrecon(current.precon.id)
            }
        )
    }

    editedPrecon?.let { deck ->
        CustomPreconDialog(
            initialGame = deck.first.game,
            deck = deck,
            onDismiss = { editedPrecon = null },
            onSave = { name, _, category, year, cardLines, _ ->
                onChangeCustomPrecon(deck.first.id, name, category, year, cardLines)
                editedPrecon = null
            }
        )
    }

    if (showCreatePreconDialog) {
        CustomPreconDialog(
            initialGame = selectedGame,
            onDismiss = { showCreatePreconDialog = false },
            onSave = { name, game, category, year, cardLines, addNow ->
                onCreateCustomPrecon(name, game, category, year, cardLines, addNow)
                showCreatePreconDialog = false
            }
        )
    }
}

/** What to say, and a hint, when there is nothing to show. */
private fun emptyMessage(
    game: TcgGame,
    isCards: Boolean,
    showsCards: Boolean,
    query: String,
    search: CardSearch,
    isSyncing: Boolean
): Pair<String, String> = when {
    isCards && query.trim().length < 2 -> "Search every ${game.displayName} card" to "Type at least two letters of its name."
    showsCards && search.isSearching -> "Searching cards…" to "In every set, also those you have not opened."
    showsCards && search.offline -> "Nothing found on this device" to "Connect to the internet to search every card."
    isCards -> "No matching cards" to "Try a different search or category."
    isSyncing -> "Syncing catalog…" to "Try a different search or category."
    else -> "No matching cards or sets" to "Try a different search or category."
}

@Composable
private fun CardsHeader(count: Int, offline: Boolean) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 4.dp, bottom = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = if (offline) "CARDS ON THIS DEVICE" else "CARDS",
            fontFamily = MonoFont,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = TextMuted
        )
        Text("$count", fontFamily = MonoFont, style = MaterialTheme.typography.labelMedium, color = TextMuted)
    }
}

/** A card in any version. */
@Composable
private fun FoundCardRow(card: FoundCard, game: TcgGame, owned: Int, onClick: () -> Unit, modifier: Modifier) {
    Panel(modifier, onClick) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Art(card.imageUrl, game)
            Column(modifier = Modifier.weight(1f)) {
                Title(card.name)
                Detail(card.cardType, TextMuted)
            }
            if (owned > 0) {
                Text("Own $owned", style = MaterialTheme.typography.labelMedium, color = VaultEmerald)
            }
        }
    }
}

@Composable
private fun CategoryPill(
    label: String,
    /** Null when it is not known yet. */
    count: Int?,
    selected: Boolean,
    onClick: () -> Unit
) {
    val bgColor by animateColorAsState(
        targetValue = if (selected) VaultPrimary else VaultSurface,
        animationSpec = tween(180),
        label = "catBg"
    )
    val textColor by animateColorAsState(
        targetValue = if (selected) VaultOnPrimary else TextSecondary,
        animationSpec = tween(180),
        label = "catText"
    )
    val borderColor by animateColorAsState(
        targetValue = if (selected) VaultPrimary else SubtleBorder,
        animationSpec = tween(180),
        label = "catBorder"
    )

    Surface(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        color = bgColor,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, borderColor)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                color = textColor
            )
            if (count != null) {
                Text(
                    text = "$count",
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (selected) VaultOnPrimary.copy(alpha = 0.8f) else TextMuted
                )
            }
        }
    }
}

@Composable
private fun SetListCard(
    item: SetWithProgress,
    onClick: () -> Unit,
    onToggleFavorite: () -> Unit,
    modifier: Modifier = Modifier
) {
    val set = item.set
    val percent = (item.progressFraction * 100).toInt()
    val animatedProgress by animateFloatAsState(
        targetValue = item.progressFraction,
        animationSpec = tween(380),
        label = "setProgress"
    )
    val borderColor by animateColorAsState(
        targetValue = if (set.isFavorite) VaultGold.copy(alpha = 0.55f) else SubtleBorder,
        animationSpec = tween(220),
        label = "setCardBorder"
    )

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, borderColor)
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 11.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Surface(
                        color = VaultSurfaceElevated,
                        shape = RoundedCornerShape(4.dp),
                        border = BorderStroke(1.dp, SubtleBorder)
                    ) {
                        Text(
                            text = set.code,
                            fontFamily = MonoFont,
                            style = MaterialTheme.typography.labelMedium,
                            color = TextPrimary,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                        )
                    }
                    Text(
                        text = set.releaseDate.take(4),
                        fontFamily = MonoFont,
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted
                    )
                    Text(
                        text = "· ${set.setType.replace("_", " ").replaceFirstChar { it.uppercase() }}",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                FavoriteStarButton(
                    isFavorite = set.isFavorite,
                    onClick = onToggleFavorite,
                    sizeDp = 24
                )
            }

            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = set.name,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )

            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                LinearProgressIndicator(
                    progress = { animatedProgress },
                    modifier = Modifier
                        .weight(1f)
                        .height(3.dp)
                        .clip(RoundedCornerShape(2.dp)),
                    color = if (item.collectedUniqueCount > 0) VaultEmerald else SubtleBorder,
                    trackColor = VaultSurfaceElevated
                )
                Spacer(modifier = Modifier.width(12.dp))
                Text(
                    text = "${item.collectedUniqueCount}/${item.displayTotalCards}",
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (item.collectedUniqueCount > 0) VaultEmerald else TextMuted
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "$percent%",
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (percent >= 100) VaultEmerald else TextSecondary
                )
            }
        }
    }
}
