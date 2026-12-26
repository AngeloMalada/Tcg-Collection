package com.banishd.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.local.model.SetWithProgress
import com.banishd.app.data.model.CopyKind
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.ui.components.AnimatedCounterText
import com.banishd.app.ui.components.CardDetailBottomSheet
import com.banishd.app.ui.components.CardListActions
import com.banishd.app.ui.components.FavoriteStarButton
import com.banishd.app.ui.components.GameBadge
import com.banishd.app.ui.components.QuantityStepButton
import com.banishd.app.ui.components.ScrollUpOnChange
import com.banishd.app.ui.components.SortMenu
import com.banishd.app.ui.components.VaultSearchBar
import com.banishd.app.ui.components.euros
import com.banishd.app.ui.components.rarityColor
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultBackground
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultGold
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.viewmodel.CardOwnershipFilter
import com.banishd.app.ui.viewmodel.CardSortOrder

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun SetDetailScreen(
    setProgress: SetWithProgress?,
    cards: List<CardWithCollection>,
    prices: Map<String, CardPrice>,
    query: String,
    ownershipFilter: CardOwnershipFilter,
    sortOrder: CardSortOrder,
    isLoadingCards: Boolean,
    loadError: String?,
    onBack: () -> Unit,
    onQueryChange: (String) -> Unit,
    onFilterChange: (CardOwnershipFilter) -> Unit,
    onSortChange: (CardSortOrder) -> Unit,
    onCardQuickAdd: (String) -> Unit,
    onAdjustQuantity: (String, Int, CopyKind?) -> Unit,
    onToggleCardFavorite: (String) -> Unit,
    cardLists: CardListActions,
    bottomContentPadding: Dp
) {
    var detailCardId by remember { mutableStateOf<String?>(null) }
    val gridState = rememberLazyGridState()
    ScrollUpOnChange(sortOrder) { gridState.scrollToItem(0) }
    val activeDetailCard = cards.firstOrNull { it.card.id == detailCardId }

    Column(modifier = Modifier.fillMaxSize()) {
        // Minimal header bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Back",
                    tint = TextPrimary
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = setProgress?.set?.name ?: "Loading…",
                    style = MaterialTheme.typography.titleLarge,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (setProgress != null) {
                    Text(
                        text = "${setProgress.set.code} · ${setProgress.collectedUniqueCount}/${setProgress.displayTotalCards} collected",
                        fontFamily = MonoFont,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (setProgress.collectedUniqueCount > 0) VaultEmerald else TextMuted
                    )
                }
            }
        }

        if (setProgress != null) {
            val animatedHeaderProgress by animateFloatAsState(
                targetValue = setProgress.progressFraction,
                animationSpec = tween(380),
                label = "setDetailProgress"
            )
            LinearProgressIndicator(
                progress = { animatedHeaderProgress },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(2.dp),
                color = VaultEmerald,
                trackColor = SubtleBorder
            )
        } else {
            HorizontalDivider(color = SubtleBorder)
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 16.dp)
        ) {
            Spacer(modifier = Modifier.height(10.dp))
            VaultSearchBar(
                query = query,
                onQueryChange = onQueryChange,
                placeholder = "Search cards in set..."
            )

            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CardOwnershipFilter.entries.forEach { filter ->
                        val selected = filter == ownershipFilter
                        Surface(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable { onFilterChange(filter) },
                            color = if (selected) VaultPrimary else VaultSurface,
                            shape = RoundedCornerShape(6.dp),
                            border = BorderStroke(1.dp, if (selected) VaultPrimary else SubtleBorder)
                        ) {
                            Text(
                                text = filter.label,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                color = if (selected) VaultOnPrimary else TextSecondary,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                            )
                        }
                    }
                }
                SortMenu(CardSortOrder.entries, sortOrder, onSortChange)
            }

            Spacer(modifier = Modifier.height(10.dp))

            when {
                isLoadingCards && cards.isEmpty() -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            CircularProgressIndicator(color = VaultAccent, strokeWidth = 2.dp)
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "Loading set cards…",
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextMuted
                            )
                        }
                    }
                }

                loadError != null && cards.isEmpty() -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text(
                            text = loadError,
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextMuted
                        )
                    }
                }

                cards.isEmpty() -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text(
                            text = "No cards match this filter.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextMuted
                        )
                    }
                }

                else -> {
                    LazyVerticalGrid(
                        state = gridState,
                        columns = GridCells.Adaptive(minSize = 156.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(bottom = bottomContentPadding)
                    ) {
                        items(cards, key = { it.card.id }) { item ->
                            SetCardTile(
                                item = item,
                                price = prices[item.card.id],
                                onTapAdd = { onCardQuickAdd(item.card.id) },
                                onAdjust = { delta -> onAdjustQuantity(item.card.id, delta, null) },
                                onInspect = { detailCardId = item.card.id },
                                onToggleFavorite = { onToggleCardFavorite(item.card.id) },
                                modifier = Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null)
                            )
                        }
                    }
                }
            }
        }
    }

    if (activeDetailCard != null) {
        CardDetailBottomSheet(
            item = activeDetailCard,
            onDismiss = { detailCardId = null },
            onAdjustQuantity = { delta, kind -> onAdjustQuantity(activeDetailCard.card.id, delta, kind) },
            onToggleFavorite = { onToggleCardFavorite(activeDetailCard.card.id) },
            lists = cardLists
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun SetCardTile(
    item: CardWithCollection,
    price: CardPrice?,
    onTapAdd: () -> Unit,
    onAdjust: (Int) -> Unit,
    onInspect: () -> Unit,
    onToggleFavorite: () -> Unit,
    modifier: Modifier = Modifier
) {
    val card = item.card
    val collected = item.isCollected
    val cardBorderColor by animateColorAsState(
        targetValue = when {
            card.isFavorite -> VaultGold.copy(alpha = 0.7f)
            collected -> VaultEmerald.copy(alpha = 0.7f)
            else -> SubtleBorder
        },
        animationSpec = tween(220),
        label = "tileBorder"
    )
    val artworkAlpha by animateFloatAsState(
        targetValue = if (collected) 1f else 0.78f,
        animationSpec = tween(220),
        label = "artAlpha"
    )

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .combinedClickable(
                onClick = onTapAdd,
                onLongClick = onInspect
            ),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, cardBorderColor)
    ) {
        Column(modifier = Modifier.padding(7.dp)) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(0.72f)
                    .clip(RoundedCornerShape(6.dp))
                    .background(VaultSurfaceElevated)
                    .alpha(artworkAlpha),
                contentAlignment = Alignment.Center
            ) {
                if (!card.imageUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = card.imageUrl,
                        contentDescription = card.name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.matchParentSize()
                    )
                } else {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                        modifier = Modifier.padding(10.dp)
                    ) {
                        GameBadge(game = card.game)
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = card.name,
                            style = MaterialTheme.typography.labelMedium,
                            color = TextPrimary,
                            maxLines = 3,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                androidx.compose.animation.AnimatedVisibility(
                    visible = collected,
                    enter = scaleIn(tween(160)) + fadeIn(tween(160)),
                    exit = scaleOut(tween(120)) + fadeOut(tween(120)),
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(5.dp)
                ) {
                    Surface(
                        color = VaultEmerald,
                        shape = RoundedCornerShape(5.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp)
                        ) {
                            Icon(
                                Icons.Default.Check,
                                contentDescription = "Collected",
                                tint = Color(0xFF042617),
                                modifier = Modifier.size(12.dp)
                            )
                            Spacer(modifier = Modifier.width(2.dp))
                            Text(
                                text = "×${item.ownedQuantity}",
                                fontFamily = MonoFont,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF042617)
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(7.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = card.name,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Medium,
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = if (item.variantCount > 1) {
                            "${card.collectorNumber} +${item.variantCount - 1}"
                        } else {
                            card.collectorNumber
                        },
                        fontFamily = MonoFont,
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        maxLines = 1
                    )
                }
                FavoriteStarButton(
                    isFavorite = card.isFavorite,
                    onClick = onToggleFavorite,
                    sizeDp = 24
                )
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .clickable(onClick = onInspect),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Default.Info,
                        contentDescription = "Card Details",
                        tint = TextMuted,
                        modifier = Modifier.size(15.dp)
                    )
                }
            }
            // Its own line, as it can be all that tells two versions apart.
            Text(
                text = card.rarity,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Medium,
                color = rarityColor(card.game, card.rarity),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )

            // Keeps its place while the price is not known.
            Text(
                text = price?.let { (if (it.from) "from " else "") + euros(it.amount) }.orEmpty(),
                fontFamily = MonoFont,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary,
                maxLines = 1,
                modifier = Modifier.padding(top = 2.dp)
            )

            Spacer(modifier = Modifier.height(7.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(6.dp))
                    .background(VaultBackground)
                    .padding(horizontal = 4.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                QuantityStepButton(
                    icon = Icons.Default.Remove,
                    contentDescription = "Remove one",
                    onClick = { onAdjust(-1) },
                    enabled = item.ownedQuantity > 0,
                    isPrimary = false,
                    sizeDp = 26
                )
                AnimatedCounterText(
                    count = item.ownedQuantity,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = if (collected) VaultEmerald else TextMuted
                )
                QuantityStepButton(
                    icon = Icons.Default.Add,
                    contentDescription = "Add one",
                    onClick = { onAdjust(1) },
                    enabled = true,
                    isPrimary = true,
                    sizeDp = 26
                )
            }
        }
    }
}
