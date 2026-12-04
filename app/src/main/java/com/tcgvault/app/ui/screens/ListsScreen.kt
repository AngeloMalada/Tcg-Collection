package com.tcgvault.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.tcgvault.app.data.local.model.CardListItem
import com.tcgvault.app.data.local.model.CardListQuantities
import com.tcgvault.app.data.model.CardListType
import com.tcgvault.app.data.model.SharedCardListText
import com.tcgvault.app.data.model.SharedListLink
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.ui.components.AnimatedCounterText
import com.tcgvault.app.ui.components.CardDetailBottomSheet
import com.tcgvault.app.ui.components.GameBadge
import com.tcgvault.app.ui.components.QuantityStepButton
import com.tcgvault.app.ui.components.VaultSearchBar
import com.tcgvault.app.ui.components.cardListAccent
import com.tcgvault.app.ui.theme.MonoFont
import com.tcgvault.app.ui.theme.SubtleBorder
import com.tcgvault.app.ui.theme.TextMuted
import com.tcgvault.app.ui.theme.TextPrimary
import com.tcgvault.app.ui.theme.TextSecondary
import com.tcgvault.app.ui.theme.VaultAccentWhite
import com.tcgvault.app.ui.theme.VaultBackground
import com.tcgvault.app.ui.theme.VaultEmerald
import com.tcgvault.app.ui.theme.VaultGold
import com.tcgvault.app.ui.theme.VaultSurface
import com.tcgvault.app.ui.theme.VaultSurfaceElevated

/**
 * Want and trade lists. Everything stays on the device: lists are shared as plain text
 * through any app, and a friend's list is pasted (or shared into the app) to find trades.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ListsScreen(
    game: TcgGame,
    listType: CardListType,
    items: List<CardListItem>,
    listQuantities: Map<String, CardListQuantities>,
    onSelectListType: (CardListType) -> Unit,
    onAdjustList: (String, CardListType, Int) -> Unit,
    onAdjustQuantity: (String, Int) -> Unit,
    onToggleCardFavorite: (String) -> Unit,
    onShareLink: () -> Unit,
    onShareText: () -> Unit,
    onOpenFriendList: () -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    var query by remember { mutableStateOf("") }
    var selectedCardId by remember { mutableStateOf<String?>(null) }
    val activeDetail = items.firstOrNull { it.card.id == selectedCardId }

    val visible = remember(items, query) {
        val q = query.trim()
        if (q.isEmpty()) items
        else items.filter {
            it.card.name.contains(q, ignoreCase = true) ||
                it.setCode.contains(q, ignoreCase = true) ||
                it.setName.contains(q, ignoreCase = true)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp)
    ) {
        Spacer(modifier = Modifier.height(10.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            CardListType.entries.forEach { type ->
                ListTypeTab(
                    type = type,
                    selected = type == listType,
                    count = if (type == listType) items.sumOf { it.listQuantity } else null,
                    onClick = { onSelectListType(type) },
                    modifier = Modifier.weight(1f)
                )
            }
        }

        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Box(modifier = Modifier.weight(1f)) {
                var shareMenuOpen by remember { mutableStateOf(false) }
                ListActionButton(
                    icon = Icons.Default.Share,
                    label = "Share list",
                    enabled = items.isNotEmpty(),
                    onClick = { shareMenuOpen = true },
                    modifier = Modifier.fillMaxWidth()
                )
                DropdownMenu(
                    expanded = shareMenuOpen,
                    onDismissRequest = { shareMenuOpen = false },
                    modifier = Modifier.background(VaultSurface)
                ) {
                    DropdownMenuItem(
                        text = { Text("Share link", color = TextPrimary) },
                        onClick = {
                            shareMenuOpen = false
                            onShareLink()
                        }
                    )
                    DropdownMenuItem(
                        text = { Text("Share as text", color = TextPrimary) },
                        onClick = {
                            shareMenuOpen = false
                            onShareText()
                        }
                    )
                }
            }
            ListActionButton(
                icon = Icons.Default.SwapHoriz,
                label = "Friend's list",
                enabled = true,
                onClick = onOpenFriendList,
                modifier = Modifier.weight(1f)
            )
        }

        Spacer(modifier = Modifier.height(10.dp))
        VaultSearchBar(
            query = query,
            onQueryChange = { query = it },
            placeholder = "Search your ${listType.label.lowercase()}..."
        )
        Spacer(modifier = Modifier.height(10.dp))

        if (visible.isEmpty()) {
            EmptyListMessage(
                title = if (items.isEmpty()) "Your ${listType.label.lowercase()} is empty" else "No matching cards",
                body = if (items.isEmpty()) {
                    when (listType) {
                        CardListType.WANT -> "Open any card in the Catalog and tap + next to WANT to track cards you're looking for."
                        CardListType.TRADE -> "Open any card in your Collection and tap + next to TRADE to offer it to friends."
                    } + " Lists are kept on this device for ${game.displayName}."
                } else {
                    "Nothing on this list matches \"${query.trim()}\"."
                }
            )
        } else {
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = bottomContentPadding)
            ) {
                items(visible, key = { it.card.id }) { item ->
                    ListCardRow(
                        item = item,
                        onClick = { selectedCardId = item.card.id },
                        onAdjust = { delta -> onAdjustList(item.card.id, item.listType, delta) },
                        modifier = Modifier.animateItemPlacement()
                    )
                }
            }
        }
    }

    if (activeDetail != null) {
        CardDetailBottomSheet(
            item = activeDetail.asCardWithCollection(),
            onDismiss = { selectedCardId = null },
            onAdjustQuantity = { delta -> onAdjustQuantity(activeDetail.card.id, delta) },
            onToggleFavorite = { onToggleCardFavorite(activeDetail.card.id) },
            listQuantities = listQuantities[activeDetail.card.id] ?: CardListQuantities(),
            onAdjustList = { type, delta -> onAdjustList(activeDetail.card.id, type, delta) }
        )
    }
}

@Composable
private fun ListTypeTab(
    type: CardListType,
    selected: Boolean,
    count: Int?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val accent = cardListAccent(type)
    Surface(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        color = if (selected) VaultSurfaceElevated else VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, if (selected) accent.copy(alpha = 0.7f) else SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(vertical = 10.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = type.label,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                color = if (selected) TextPrimary else TextSecondary
            )
            if (count != null) {
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "$count",
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = accent
                )
            }
        }
    }
}

@Composable
private fun ListActionButton(
    icon: ImageVector,
    label: String,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(enabled = enabled, onClick = onClick),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(vertical = 9.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            val tint = if (enabled) TextPrimary else TextMuted.copy(alpha = 0.5f)
            Icon(imageVector = icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(6.dp))
            Text(text = label, style = MaterialTheme.typography.labelLarge, color = tint)
        }
    }
}

@Composable
private fun EmptyListMessage(title: String, body: String) {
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
            Text(text = title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
            Spacer(modifier = Modifier.height(4.dp))
            Text(text = body, style = MaterialTheme.typography.bodyMedium, color = TextMuted)
        }
    }
}

@Composable
private fun ListCardRow(
    item: CardListItem,
    onClick: () -> Unit,
    onAdjust: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val card = item.card
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder)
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
                    text = "${item.setCode} · #${card.collectorNumber}",
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                val (ownedText, ownedColor) = when {
                    item.listType == CardListType.TRADE && item.listQuantity > item.ownedQuantity ->
                        "Own ${item.ownedQuantity} · listing more than you own" to VaultGold
                    item.ownedQuantity > 0 -> "Own ${item.ownedQuantity}" to VaultEmerald
                    else -> "Not owned" to TextMuted
                }
                Text(
                    text = ownedText,
                    style = MaterialTheme.typography.labelMedium,
                    color = ownedColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                QuantityStepButton(
                    icon = Icons.Default.Remove,
                    contentDescription = "Remove one",
                    onClick = { onAdjust(-1) },
                    sizeDp = 28
                )
                AnimatedCounterText(
                    count = item.listQuantity,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = cardListAccent(item.listType)
                )
                QuantityStepButton(
                    icon = Icons.Default.Add,
                    contentDescription = "Add one",
                    onClick = { onAdjust(1) },
                    isPrimary = true,
                    sizeDp = 28
                )
            }
        }
    }
}

/**
 * Opens a friend's list that arrived as a link the chat app didn't make tappable, or as text:
 * paste it here and the Shared list screen opens.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OpenSharedListSheet(
    onOpen: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val clipboard = LocalClipboardManager.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var text by remember { mutableStateOf("") }
    val cardCount = remember(text) {
        SharedCardListText.parse(SharedListLink.decodeFirstIn(text) ?: text).lines.size
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Open a friend's list",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary
            )
            Text(
                text = "Paste the tcgvault:// link or the list your friend sent. Nothing is uploaded: it opens right here on this device.",
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary
            )
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                label = { Text("Link or list") },
                placeholder = { Text("tcgvault://list?d=…\nor 2x Lightning Bolt") },
                minLines = 3,
                maxLines = 6,
                modifier = Modifier.fillMaxWidth()
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                TextButton(onClick = { clipboard.getText()?.text?.let { text = it } }) {
                    Icon(Icons.Default.ContentPaste, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Paste")
                }
                Spacer(modifier = Modifier.weight(1f))
                Button(
                    onClick = { onOpen(text) },
                    enabled = cardCount > 0,
                    shape = RoundedCornerShape(8.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = VaultAccentWhite,
                        contentColor = VaultBackground
                    )
                ) {
                    Text(
                        text = if (cardCount > 0) "Open $cardCount card${if (cardCount == 1) "" else "s"}" else "Open",
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
            if (text.isNotBlank() && cardCount == 0) {
                Text(
                    text = "No cards found. Paste the whole link, or one card per line like \"2x Sol Ring\".",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted
                )
            }
        }
    }
}
