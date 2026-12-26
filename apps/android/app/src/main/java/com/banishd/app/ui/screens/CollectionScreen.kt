package com.banishd.app.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.local.model.CollectionStats
import com.banishd.app.data.model.CopyKind
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.ui.components.AnimatedCounterText
import com.banishd.app.ui.components.CardDetailBottomSheet
import com.banishd.app.ui.components.CardListActions
import com.banishd.app.ui.components.FavoriteStarButton
import com.banishd.app.ui.components.GameBadge
import com.banishd.app.ui.components.PriceText
import com.banishd.app.ui.components.QuantityStepButton
import com.banishd.app.ui.components.ScrollUpOnChange
import com.banishd.app.ui.components.SearchAndSort
import com.banishd.app.ui.components.rarityColor
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultGold
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.viewmodel.EntrySort

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun CollectionScreen(
    stats: CollectionStats,
    ownedCards: List<CardWithCollection>,
    /** By card id, as far as known. */
    prices: Map<String, CardPrice>,
    query: String,
    onQueryChange: (String) -> Unit,
    sort: EntrySort,
    onSortChange: (EntrySort) -> Unit,
    onAdjustQuantity: (String, Int, CopyKind?) -> Unit,
    onToggleCardFavorite: (String) -> Unit,
    cardLists: CardListActions,
    /** Copies of an entry that are not near mint and English, such as "2 EX"; empty if there are none. */
    unusualOf: (cardId: String) -> String,
    /** The cards that are chosen to be changed together; null while none can be. */
    chosen: Set<String>?,
    onChoose: (Set<String>?) -> Unit,
    /** Stands above the cards while some are chosen, and after they were changed. */
    bulkBar: @Composable (shown: Set<String>) -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    var selectedCardId by remember { mutableStateOf<String?>(null) }
    val activeDetail = ownedCards.firstOrNull { it.card.id == selectedCardId }

    val sortedCards = remember(ownedCards, prices, sort) {
        sort.sort(ownedCards) {
            EntrySort.Fields(it.card.name, prices[it.card.id], it.card, it.setName, it.ownedQuantity, it.card.isFavorite)
        }
    }
    val listState = rememberLazyListState()
    ScrollUpOnChange(sort) { listState.scrollToItem(0) }

    val animTotal by animateIntAsState(stats.totalCopies, tween(380), label = "statTotal")
    val animUnique by animateIntAsState(stats.uniqueCards, tween(380), label = "statUnique")
    val animPrecons by animateIntAsState(stats.ownedPrecons, tween(380), label = "statPrecons")

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp)
    ) {
        // Clean terminal-style 3-column metrics strip
        if (chosen == null) Surface(
            color = VaultSurface,
            shape = RoundedCornerShape(8.dp),
            border = BorderStroke(1.dp, SubtleBorder),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                MetricCell(
                    label = "TOTAL CARDS",
                    value = "$animTotal",
                    modifier = Modifier.weight(1f)
                )
                VerticalDivider(modifier = Modifier.height(28.dp), color = SubtleBorder)
                MetricCell(
                    label = "UNIQUE",
                    value = "$animUnique",
                    modifier = Modifier.weight(1f)
                )
                VerticalDivider(modifier = Modifier.height(28.dp), color = SubtleBorder)
                MetricCell(
                    label = "PRECONS",
                    value = "$animPrecons",
                    modifier = Modifier.weight(1f)
                )
            }
        }

        Spacer(modifier = Modifier.height(10.dp))
        SearchAndSort(
            query = query,
            onQueryChange = onQueryChange,
            placeholder = "Search collected cards or sets...",
            sort = sort,
            onSortChange = onSortChange
        )
        Spacer(modifier = Modifier.height(8.dp))
        // The server knows nothing of the cards of decks that were typed in.
        val choosable = remember(ownedCards) { ownedCards.map { it.card.id }.filterNot { it.startsWith("custom:") }.toSet() }
        bulkBar(choosable)
        if (chosen == null && choosable.isNotEmpty()) {
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "Hold a card to choose several",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted,
                    modifier = Modifier.weight(1f)
                )
                TextButton({ onChoose(emptySet()) }) { Text("Select") }
            }
        } else {
            Spacer(modifier = Modifier.height(8.dp))
        }

        if (ownedCards.isEmpty()) {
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
                        text = "No cards collected yet",
                        style = MaterialTheme.typography.titleMedium,
                        color = TextPrimary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Open any set and press + on a card to add it, or add a precon from the Precons category.",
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
                items(sortedCards, key = { it.card.id }) { item ->
                    OwnedCardRow(
                        item = item,
                        price = prices[item.card.id],
                        unusual = unusualOf(item.card.id),
                        isChosen = chosen?.contains(item.card.id),
                        onClick = {
                            val id = item.card.id
                            if (chosen == null) selectedCardId = id
                            else if (id in choosable) onChoose(if (id in chosen) chosen - id else chosen + id)
                        },
                        onLongClick = { if (item.card.id in choosable) onChoose(chosen.orEmpty() + item.card.id) },
                        onAdjust = { delta -> onAdjustQuantity(item.card.id, delta, null) },
                        onToggleFavorite = { onToggleCardFavorite(item.card.id) },
                        modifier = Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null)
                    )
                }
            }
        }
    }

    if (activeDetail != null) {
        CardDetailBottomSheet(
            item = activeDetail,
            onDismiss = { selectedCardId = null },
            onAdjustQuantity = { delta, kind -> onAdjustQuantity(activeDetail.card.id, delta, kind) },
            onToggleFavorite = { onToggleCardFavorite(activeDetail.card.id) },
            lists = cardLists
        )
    }
}

@Composable
private fun MetricCell(
    label: String,
    value: String,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier.padding(horizontal = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = label,
            fontFamily = MonoFont,
            style = MaterialTheme.typography.labelMedium,
            color = TextMuted
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = value,
            fontFamily = MonoFont,
            style = MaterialTheme.typography.headlineSmall,
            color = TextPrimary,
            fontWeight = FontWeight.SemiBold
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun OwnedCardRow(
    item: CardWithCollection,
    price: CardPrice?,
    unusual: String,
    /** Null while cards are not being chosen. */
    isChosen: Boolean?,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
    onAdjust: (Int) -> Unit,
    onToggleFavorite: () -> Unit,
    modifier: Modifier = Modifier
) {
    val card = item.card
    val rowBorder by animateColorAsState(
        targetValue = if (isChosen == true) VaultAccent else if (card.isFavorite) VaultGold.copy(alpha = 0.55f) else SubtleBorder,
        animationSpec = tween(220),
        label = "ownedBorder"
    )

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .combinedClickable(onLongClickLabel = "Choose", onLongClick = onLongClick, onClick = onClick),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, rowBorder)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(
                modifier = Modifier
                    .width(42.dp)
                    .height(58.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .background(VaultSurfaceElevated),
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
                    GameBadge(game = card.game)
                }
            }

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = card.name,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = buildString {
                        append("${item.setCode} · #${card.collectorNumber}")
                        if (item.variantCount > 1) append(" · ${item.variantCount} versions")
                    },
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    price?.let { PriceText(it, Modifier.alignByBaseline()) }
                    Text(
                        text = card.rarity,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Medium,
                        color = rarityColor(card.game, card.rarity),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.alignByBaseline().weight(1f, fill = false)
                    )
                    if (item.foilQuantity > 0) {
                        Text(
                            text = "${item.foilQuantity} foil",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Medium,
                            color = VaultAccent,
                            maxLines = 1,
                            modifier = Modifier.alignByBaseline()
                        )
                    }
                }
                if (unusual.isNotEmpty()) {
                    Text(
                        text = unusual,
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            if (isChosen != null) {
                Text(
                    text = "×${item.ownedQuantity}",
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = TextMuted
                )
                Checkbox(checked = isChosen, onCheckedChange = null, modifier = Modifier.padding(horizontal = 8.dp))
                return@Row
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                FavoriteStarButton(
                    isFavorite = card.isFavorite,
                    onClick = onToggleFavorite,
                    sizeDp = 26
                )
                QuantityStepButton(
                    icon = Icons.Default.Remove,
                    contentDescription = "Decrease",
                    onClick = { onAdjust(-1) },
                    enabled = item.ownedQuantity > 0,
                    isPrimary = false,
                    sizeDp = 28
                )
                AnimatedCounterText(
                    count = item.ownedQuantity,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = VaultEmerald
                )
                QuantityStepButton(
                    icon = Icons.Default.Add,
                    contentDescription = "Increase",
                    onClick = { onAdjust(1) },
                    enabled = true,
                    isPrimary = true,
                    sizeDp = 28
                )
            }
        }
    }
}
