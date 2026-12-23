package com.tcgvault.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.tcgvault.app.data.local.model.CardListQuantities
import com.tcgvault.app.data.local.model.CardWithCollection
import com.tcgvault.app.data.model.CardListType
import com.tcgvault.app.data.model.SharedListEntry
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.model.TradeMatcher
import com.tcgvault.app.ui.components.CardDetailBottomSheet
import com.tcgvault.app.ui.components.FoilBadge
import com.tcgvault.app.ui.components.GameBadge
import com.tcgvault.app.ui.components.cardListAccent
import com.tcgvault.app.ui.theme.MonoFont
import com.tcgvault.app.ui.theme.SubtleBorder
import com.tcgvault.app.ui.theme.TextMuted
import com.tcgvault.app.ui.theme.TextPrimary
import com.tcgvault.app.ui.theme.TextSecondary
import com.tcgvault.app.ui.theme.VaultGold
import com.tcgvault.app.ui.theme.VaultSurface
import com.tcgvault.app.ui.theme.VaultSurfaceElevated
import com.tcgvault.app.ui.viewmodel.SharedListState

/**
 * A friend's want or trade list, opened from a tcgvault:// link, the share menu or a paste.
 * Cards that make a trade possible come first; tapping a card the local catalog knows opens
 * its details, where it can be added to the user's own lists.
 */
@Composable
fun SharedListScreen(
    state: SharedListState?,
    fallbackGame: TcgGame,
    isResolving: Boolean,
    listQuantities: Map<String, CardListQuantities>,
    onBack: () -> Unit,
    onTheirListTypeChange: (CardListType) -> Unit,
    onAdjustQuantity: (String, Int) -> Unit,
    onToggleCardFavorite: (String) -> Unit,
    onAdjustList: (String, CardListType, Int) -> Unit
) {
    var selectedCardId by remember { mutableStateOf<String?>(null) }
    val activeDetail = selectedCardId?.let { state?.cardsById?.get(it) }
    val view = state?.view
    val theirType = view?.theirListType ?: CardListType.TRADE

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (view == null) "Shared list" else "Friend's ${theirType.label.lowercase()}",
                    style = MaterialTheme.typography.titleLarge,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (view != null) {
                    Text(
                        text = "${(view.game ?: fallbackGame).shortName} · ${view.totalQuantity} card${if (view.totalQuantity == 1) "" else "s"}",
                        fontFamily = MonoFont,
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted
                    )
                }
            }
        }
        HorizontalDivider(color = SubtleBorder)

        if (isResolving) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = TextSecondary)
                Text(
                    text = "Looking up the cards on this list...",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted
                )
            }
        } else if (view == null) {
            Surface(
                color = VaultSurface,
                shape = RoundedCornerShape(8.dp),
                border = BorderStroke(1.dp, SubtleBorder),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            ) {
                Text(
                    text = "This list couldn't be opened. Ask your friend to share it again.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted,
                    modifier = Modifier.padding(24.dp)
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(top = 12.dp, bottom = 24.dp)
            ) {
                item(key = "summary") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (view.detectedListType == null) {
                            Text(
                                text = "Is this their want list or their trade list?",
                                style = MaterialTheme.typography.labelMedium,
                                color = TextMuted
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                CardListType.entries.forEach { type ->
                                    FilterChip(
                                        selected = theirType == type,
                                        onClick = { onTheirListTypeChange(type) },
                                        label = { Text(type.label) }
                                    )
                                }
                            }
                        }
                        TradeSummary(
                            theirType = theirType,
                            matchCount = view.matchCount,
                            ownedNotListedCount = view.ownedNotListedCount
                        )
                    }
                }
                itemsIndexed(view.entries, key = { index, entry -> "$index:${entry.line.name}" }) { _, entry ->
                    val localCard = entry.localCardId?.let { state?.cardsById?.get(it) }
                    SharedEntryRow(
                        entry = entry,
                        theirType = theirType,
                        localCard = localCard,
                        game = view.game ?: fallbackGame,
                        onClick = localCard?.let { card -> { selectedCardId = card.card.id } }
                    )
                }
            }
        }
    }

    if (activeDetail != null) {
        CardDetailBottomSheet(
            item = activeDetail,
            onDismiss = { selectedCardId = null },
            onAdjustQuantity = { delta -> onAdjustQuantity(activeDetail.card.id, delta) },
            onToggleFavorite = { onToggleCardFavorite(activeDetail.card.id) },
            listQuantities = listQuantities[activeDetail.card.id] ?: CardListQuantities(),
            onAdjustList = { type, delta -> onAdjustList(activeDetail.card.id, type, delta) }
        )
    }
}

@Composable
private fun TradeSummary(theirType: CardListType, matchCount: Int, ownedNotListedCount: Int) {
    val myList = if (theirType == CardListType.TRADE) CardListType.WANT else CardListType.TRADE
    val accent = cardListAccent(myList)
    Surface(
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, if (matchCount > 0) accent.copy(alpha = 0.6f) else SubtleBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
            Text(
                text = when {
                    matchCount == 0 && theirType == CardListType.TRADE -> "None of their cards are on your want list"
                    matchCount == 0 -> "None of their wants are on your trade list"
                    theirType == CardListType.TRADE -> "$matchCount card${if (matchCount == 1) "" else "s"} you want"
                    else -> "$matchCount card${if (matchCount == 1) "" else "s"} you're trading"
                },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = if (matchCount > 0) accent else TextPrimary
            )
            Text(
                text = when {
                    theirType == CardListType.WANT && ownedNotListedCount > 0 ->
                        "You also own $ownedNotListedCount more they're looking for."
                    theirType == CardListType.TRADE -> "Cards on your want list are shown first."
                    else -> "Cards on your trade list are shown first."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary
            )
        }
    }
}

@Composable
private fun SharedEntryRow(
    entry: SharedListEntry,
    theirType: CardListType,
    localCard: CardWithCollection?,
    game: TcgGame,
    onClick: (() -> Unit)?
) {
    val line = entry.line
    val isMatch = entry.isMatch(theirType)
    val matchAccent = cardListAccent(if (theirType == CardListType.TRADE) CardListType.WANT else CardListType.TRADE)

    val (status, statusColor) = statusFor(entry, theirType, isMatch, matchAccent)

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .let { if (onClick != null) it.clickable(onClick = onClick) else it },
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, if (isMatch) matchAccent.copy(alpha = 0.6f) else SubtleBorder)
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
                val imageUrl = localCard?.card?.imageUrl
                if (!imageUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = imageUrl,
                        contentDescription = line.name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.matchParentSize()
                    )
                } else {
                    GameBadge(game = game)
                }
            }

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = line.name,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                val printing = TradeMatcher.printingLabel(line.setCode, line.collectorNumber)
                if (printing != null || line.foil) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = printing ?: "Any version",
                            fontFamily = MonoFont,
                            style = MaterialTheme.typography.labelMedium,
                            color = TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false)
                        )
                        if (line.foil) {
                            Spacer(modifier = Modifier.width(6.dp))
                            FoilBadge(game = game)
                        }
                    }
                }
                Text(
                    text = status,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (isMatch) FontWeight.SemiBold else FontWeight.Normal,
                    color = statusColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Text(
                text = "${line.quantity}x",
                fontFamily = MonoFont,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary
            )
        }
    }
}

@Composable
private fun statusFor(
    entry: SharedListEntry,
    theirType: CardListType,
    isMatch: Boolean,
    matchAccent: Color
): Pair<String, Color> = when (theirType) {
    CardListType.TRADE -> when {
        isMatch -> "On your want list (${entry.myWantQuantity})" to matchAccent
        entry.myOwnedQuantity == 0 -> "Missing from your collection" to TextSecondary
        else -> "You own ${entry.myOwnedQuantity}" to TextMuted
    }
    CardListType.WANT -> when {
        isMatch -> "On your trade list (${entry.myTradeQuantity})" to matchAccent
        entry.myOwnedQuantity > 0 -> "You own ${entry.myOwnedQuantity}" to VaultGold
        else -> "Not in your collection" to TextMuted
    }
}
