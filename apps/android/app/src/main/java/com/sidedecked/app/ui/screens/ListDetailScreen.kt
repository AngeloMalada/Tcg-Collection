package com.sidedecked.app.ui.screens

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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.sidedecked.app.data.local.model.CardListItem
import com.sidedecked.app.data.model.CardListType
import com.sidedecked.app.data.model.FuzzySearch
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.model.TotalPrice
import com.sidedecked.app.data.model.cardCount
import com.sidedecked.app.data.remote.ApiCard
import com.sidedecked.app.data.remote.ApiList
import com.sidedecked.app.data.remote.CardPrice
import com.sidedecked.app.data.remote.PriceRequest
import com.sidedecked.app.ui.components.AnimatedCounterText
import com.sidedecked.app.ui.components.FoilBadge
import com.sidedecked.app.ui.components.GameBadge
import com.sidedecked.app.ui.components.PriceText
import com.sidedecked.app.ui.components.QuantityStepButton
import com.sidedecked.app.ui.components.SearchAndSort
import com.sidedecked.app.ui.components.cardListAccent
import com.sidedecked.app.ui.components.euros
import com.sidedecked.app.ui.theme.MonoFont
import com.sidedecked.app.ui.theme.SubtleBorder
import com.sidedecked.app.ui.theme.TextMuted
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.theme.TextSecondary
import com.sidedecked.app.ui.theme.VaultEmerald
import com.sidedecked.app.ui.theme.VaultGold
import com.sidedecked.app.ui.theme.VaultSurface
import com.sidedecked.app.ui.theme.VaultSurfaceElevated
import com.sidedecked.app.ui.viewmodel.EntrySort
import com.sidedecked.app.ui.viewmodel.OpenListState
import com.sidedecked.app.ui.viewmodel.TheirCard

/** One list: the user's own, to edit, or someone else's, with possible trades first. */
@Composable
fun ListDetailScreen(
    state: OpenListState,
    /** Of the user's own cards, as far as known. */
    prices: Map<PriceRequest, CardPrice>,
    sort: EntrySort,
    onSortChange: (EntrySort) -> Unit,
    onBack: () -> Unit,
    onAddCard: () -> Unit,
    onEdit: () -> Unit,
    onAdjustItem: (CardListItem, Int) -> Unit,
    onShareLink: () -> Unit,
    onShareText: () -> Unit,
    onFollow: (ApiList, Boolean) -> Unit,
    /** A card of the user's own list. */
    onOpenOwnCard: (cardId: String) -> Unit,
    /** A card of someone else's. */
    onOpenCard: (ApiCard) -> Unit,
    /** A card in any version. */
    onOpenVersions: (TcgGame, name: String) -> Unit,
    onSignIn: () -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) {
    Column(modifier = Modifier.fillMaxSize()) {
        when (state) {
            OpenListState.Loading -> {
                Header("List", onBack)
                Row(
                    modifier = Modifier.padding(24.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = TextSecondary)
                    Text("Opening the list…", style = MaterialTheme.typography.bodyMedium, color = TextMuted)
                }
            }
            is OpenListState.Unavailable -> {
                Header("List", onBack)
                Box(modifier = Modifier.padding(16.dp)) {
                    ListMessage(
                        title = state.title,
                        body = state.message,
                        action = if (state.canSignIn) "Sign in" else if (state.canRetry) "Try again" else null,
                        onAction = if (state.canSignIn) onSignIn else onRetry
                    )
                }
            }
            is OpenListState.Own -> {
                val list = state.list
                Header(
                    list.name, onBack, list.type,
                    "${list.game.shortName} · ${cardCount(state.items.sumOf { it.listQuantity })} · " +
                        if (list.isPublic) "Public" else "Private"
                )
                ListBody(
                    entries = state.items,
                    keyOf = { "${it.entryKey}|${it.foil}" },
                    fieldsOf = {
                        EntrySort.Fields(it.cardName, prices[it.toPriceRequest()], it.card, it.setName ?: it.setCode, it.listQuantity)
                    },
                    sort = sort,
                    onSortChange = onSortChange,
                    canTrade = false,
                    textOf = { listOf(it.cardName, it.setCode.orEmpty(), it.setName.orEmpty()) },
                    bottomContentPadding = bottomContentPadding,
                    emptyText = if (list.missingOnly) "No cards are missing: every card of it is in your collection."
                    else "Tap Add card to search for any card, in any version or a specific printing.",
                    header = {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ListActionButton("Add card", onAddCard, Modifier.weight(1f), Icons.Default.Add, primary = true)
                            ShareButton(onShareLink, onShareText, Modifier.weight(1f))
                            ListActionButton("Edit list", onEdit, Modifier.weight(1f), Icons.Default.Edit)
                        }
                    }
                ) { item, modifier ->
                    OwnRow(
                        item = item,
                        price = prices[item.toPriceRequest()],
                        type = list.type,
                        onClick = {
                            item.card?.let { onOpenOwnCard(it.id) } ?: onOpenVersions(list.game, item.cardName)
                        },
                        onAdjust = { onAdjustItem(item, it) },
                        modifier = modifier
                    )
                }
            }
            is OpenListState.Theirs -> {
                val list = state.list
                Header(
                    list.name, onBack, list.type,
                    "${list.game.shortName} · ${cardCount(state.cards.sumOf { it.entry.quantity })} · by ${list.owner}"
                )
                ListBody(
                    entries = state.cards,
                    keyOf = { "${it.entry.entryKey}|${it.entry.foil}" },
                    fieldsOf = { (entry) ->
                        EntrySort.Fields(entry.cardName, entry.price, entry.card?.toEntity(), entry.card?.setName ?: entry.card?.setCode, entry.quantity)
                    },
                    sort = sort,
                    onSortChange = onSortChange,
                    canTrade = list.type != CardListType.OTHER,
                    textOf = { listOf(it.entry.cardName, it.entry.card?.setCode.orEmpty()) },
                    bottomContentPadding = bottomContentPadding,
                    emptyText = "There are no cards on it yet.",
                    header = {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ListActionButton(
                                label = if (list.following) "Following" else "Follow",
                                onClick = { onFollow(list, !list.following) },
                                modifier = Modifier.weight(1f),
                                icon = if (list.following) Icons.Default.Check else Icons.Default.Add,
                                primary = !list.following
                            )
                            ShareButton(onShareLink, onShareText, Modifier.weight(1f))
                        }
                        if (list.type != CardListType.OTHER && state.cards.isNotEmpty()) TradeSummary(list.type, state.cards)
                    }
                ) { card, modifier ->
                    TheirRow(
                        card = card,
                        type = list.type,
                        game = list.game,
                        // Cards of a deck someone typed in exist only in their account.
                        onClick = {
                            card.entry.card?.takeIf { !it.id.startsWith("custom:") }?.let(onOpenCard)
                                ?: onOpenVersions(list.game, card.entry.cardName)
                        },
                        modifier = modifier
                    )
                }
            }
        }
    }
}

@Composable
private fun Header(title: String, onBack: () -> Unit, type: CardListType? = null, details: String = "") {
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
                text = title,
                style = MaterialTheme.typography.titleLarge,
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (type != null) ListFacts(type, details)
        }
    }
    HorizontalDivider(color = SubtleBorder)
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun <T> ListBody(
    entries: List<T>,
    keyOf: (T) -> String,
    fieldsOf: (T) -> EntrySort.Fields,
    sort: EntrySort,
    onSortChange: (EntrySort) -> Unit,
    /** Whether [entries] start with possible trades; otherwise they are in order of name. */
    canTrade: Boolean,
    textOf: (T) -> List<String>,
    bottomContentPadding: Dp,
    emptyText: String,
    header: @Composable () -> Unit,
    row: @Composable (T, Modifier) -> Unit
) {
    var query by remember { mutableStateOf("") }
    val found = remember(entries, query) { FuzzySearch.filter(entries, query, textOf) }
    val shownSort = if (sort == EntrySort.DEFAULT && !canTrade) EntrySort.NAME else sort
    // While searching, the best matches come first unless another order was chosen.
    val visible = if (shownSort == EntrySort.NAME && query.isNotBlank()) found else shownSort.sort(found, fieldsOf)
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(top = 12.dp, bottom = bottomContentPadding)
    ) {
        item(key = "header") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                header()
                if (entries.isEmpty()) {
                    ListMessage("This list is empty", emptyText)
                } else {
                    TotalPrice.of(entries.map(fieldsOf).map { it.quantity to it.price })?.let { TotalPanel(it) }
                    SearchAndSort(
                        query = query,
                        onQueryChange = { query = it },
                        placeholder = "Search this list...",
                        sort = shownSort,
                        onSortChange = onSortChange,
                        options = EntrySort.entries.filter { canTrade || it != EntrySort.DEFAULT },
                        labelOf = {
                            if (it == EntrySort.DEFAULT) "Possible trades first" to "Trades" else it.label to it.shortLabel
                        }
                    )
                    if (visible.isEmpty()) {
                        ListMessage("No matching cards", "Nothing on this list matches \"${query.trim()}\".")
                    }
                }
            }
        }
        items(visible, key = keyOf) { row(it, Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null)) }
    }
}

@Composable
private fun ShareButton(onShareLink: () -> Unit, onShareText: () -> Unit, modifier: Modifier) {
    var isOpen by remember { mutableStateOf(false) }
    Box(modifier = modifier) {
        ListActionButton("Share", { isOpen = true }, Modifier.fillMaxWidth(), Icons.Default.Share)
        DropdownMenu(
            expanded = isOpen,
            onDismissRequest = { isOpen = false },
            modifier = Modifier.background(VaultSurface)
        ) {
            for ((label, action) in listOf("Share link" to onShareLink, "Share as text" to onShareText)) {
                DropdownMenuItem(
                    text = { Text(label, color = TextPrimary) },
                    onClick = {
                        isOpen = false
                        action()
                    }
                )
            }
        }
    }
}

/** What to ask for the whole list, or to expect when buying it. */
@Composable
internal fun TotalPanel(total: TotalPrice) {
    Surface(
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("Total price", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = TextPrimary)
                if (total.unpriced > 0) {
                    Text(
                        text = "Without ${cardCount(total.unpriced)} of unknown price",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted
                    )
                }
            }
            Text(
                text = euros(total.amount),
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold,
                color = TextPrimary
            )
        }
    }
}

/** Which of the cards on someone's want or trade list could change hands. */
@Composable
private fun TradeSummary(theirType: CardListType, cards: List<TheirCard>) {
    val wants = theirType == CardListType.WANT
    val matches = cards.count { it.match.isMatch }
    val offers = cards.count { it.match.canOffer && !it.match.isMatch }
    val accent = cardListAccent(if (wants) CardListType.TRADE else CardListType.WANT)
    Surface(
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, if (matches > 0) accent.copy(alpha = 0.6f) else SubtleBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
            Text(
                text = when {
                    matches == 0 -> "None of these cards are on your ${if (wants) "trade" else "want"} lists"
                    wants -> "${cardCount(matches)} you're trading"
                    else -> "${cardCount(matches)} you want"
                },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = if (matches > 0) accent else TextPrimary
            )
            if (matches > 0 || offers > 0) {
                Text(
                    text = when {
                        offers == 0 -> "They are shown first."
                        matches > 0 -> "You also own $offers more they're looking for."
                        else -> "You own $offers they're looking for."
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextSecondary
                )
            }
        }
    }
}

@Composable
private fun OwnRow(
    item: CardListItem,
    price: CardPrice?,
    type: CardListType,
    onClick: () -> Unit,
    onAdjust: (Int) -> Unit,
    modifier: Modifier
) {
    val card = item.card
    val (status, color) = when {
        type == CardListType.TRADE && item.listQuantity > item.ownedQuantity ->
            (if (item.ownedQuantity > 0) "Own only ${item.ownedQuantity}" else "Not owned") to VaultGold
        item.ownedQuantity > 0 -> "Own ${item.ownedQuantity}" to VaultEmerald
        else -> "Not owned" to TextMuted
    }
    EntryRow(
        name = item.cardName,
        imageUrl = item.imageUrl,
        game = item.game,
        printing = if (card == null) "Any version" else "${item.setCode.orEmpty()} · #${card.collectorNumber} · ${card.rarity}",
        foil = item.foil,
        price = price,
        status = status,
        statusColor = color,
        onClick = onClick,
        modifier = modifier
    ) {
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
                color = cardListAccent(type)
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

@Composable
private fun TheirRow(card: TheirCard, type: CardListType, game: TcgGame, onClick: () -> Unit, modifier: Modifier) {
    val (entry, match) = card
    val myType = if (type == CardListType.TRADE) CardListType.WANT else CardListType.TRADE
    val accent = cardListAccent(myType)
    val (status, color) = when {
        match.isMatch -> "On your ${myType.shortLabel.lowercase()} lists (${match.listed})" to accent
        match.canOffer -> "You own ${match.owned}" to VaultGold
        match.owned > 0 -> "You own ${match.owned}" to TextMuted
        else -> "Not in your collection" to TextMuted
    }
    EntryRow(
        name = entry.cardName,
        imageUrl = entry.imageUrl,
        game = game,
        printing = when {
            entry.card != null -> "${entry.card.setCode.orEmpty()} · #${entry.card.collectorNumber} · ${entry.card.rarity}"
            entry.cardId != null -> "Details are being downloaded"
            else -> "Any version"
        },
        foil = entry.foil,
        price = entry.price,
        status = status,
        statusColor = color,
        highlight = accent.takeIf { match.isMatch },
        onClick = onClick,
        modifier = modifier
    ) {
        Text(
            text = "${entry.quantity}x",
            fontFamily = MonoFont,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            color = TextPrimary
        )
    }
}

@Composable
private fun EntryRow(
    name: String,
    imageUrl: String?,
    game: TcgGame,
    printing: String,
    foil: Boolean,
    price: CardPrice?,
    status: String,
    statusColor: Color,
    onClick: () -> Unit,
    modifier: Modifier,
    highlight: Color? = null,
    trailing: @Composable () -> Unit
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, highlight?.copy(alpha = 0.6f) ?: SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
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
                if (!imageUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = imageUrl,
                        contentDescription = name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.matchParentSize()
                    )
                } else {
                    GameBadge(game = game)
                }
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = name,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(modifier = Modifier.height(2.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = printing,
                        fontFamily = MonoFont,
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                    if (foil) {
                        Spacer(modifier = Modifier.width(6.dp))
                        FoilBadge(game = game)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    price?.let { PriceText(it, Modifier.alignByBaseline()) }
                    Text(
                        text = status,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = if (highlight != null) FontWeight.SemiBold else FontWeight.Normal,
                        color = statusColor,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.alignByBaseline()
                    )
                }
            }
            trailing()
        }
    }
}
