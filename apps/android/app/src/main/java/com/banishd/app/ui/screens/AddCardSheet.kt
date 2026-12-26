package com.banishd.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.data.remote.PriceRequest
import com.banishd.app.data.repository.CardPrices
import com.banishd.app.data.repository.CardPrintingOption
import com.banishd.app.ui.components.GameBadge
import com.banishd.app.ui.components.PriceText
import com.banishd.app.ui.components.QuantityStepButton
import com.banishd.app.ui.components.VaultSearchBar
import com.banishd.app.ui.components.cardListAccent
import com.banishd.app.ui.components.foilLabel
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultOnAccent
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.viewmodel.AddCardUiState

/**
 * Adds a card to a list without going through the catalog: search any card by
 * name (fuzzy, online when possible), then pick any version or one specific printing, holo/foil
 * or not, and how many.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddCardSheet(
    state: AddCardUiState,
    onQueryChange: (String) -> Unit,
    onSelectName: (String) -> Unit,
    onBack: () -> Unit,
    onAdd: (printing: CardPrintingOption?, foil: Boolean, quantity: Int) -> Unit,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp)
        ) {
            val selectedName = state.selectedName
            if (selectedName == null) {
                SearchStep(state = state, onQueryChange = onQueryChange, onSelectName = onSelectName)
            } else {
                VersionStep(
                    name = selectedName,
                    state = state,
                    onBack = onBack,
                    onAdd = onAdd
                )
            }
        }
    }
}

@Composable
private fun SearchStep(
    state: AddCardUiState,
    onQueryChange: (String) -> Unit,
    onSelectName: (String) -> Unit
) {
    Text(
        text = "Add to ${state.list.name}",
        style = MaterialTheme.typography.titleLarge,
        fontWeight = FontWeight.SemiBold,
        color = TextPrimary
    )
    Spacer(modifier = Modifier.height(4.dp))
    Text(
        text = "Search any ${state.list.game.displayName} card. Typos and partial names are fine.",
        style = MaterialTheme.typography.bodyMedium,
        color = TextMuted
    )
    Spacer(modifier = Modifier.height(12.dp))
    CardNameSearchResults(state.query, state.names, state.isSearching, state.offline, onQueryChange, onSelectName)
}

/** A search field for card names and what it found. */
@Composable
internal fun CardNameSearchResults(
    query: String,
    names: List<String>,
    isSearching: Boolean,
    offline: Boolean,
    onQueryChange: (String) -> Unit,
    onSelectName: (String) -> Unit
) {
    VaultSearchBar(
        query = query,
        onQueryChange = onQueryChange,
        placeholder = "Card name..."
    )
    Spacer(modifier = Modifier.height(8.dp))

    when {
        query.trim().length < 2 -> SheetNote("Type at least two letters.")
        isSearching && names.isEmpty() -> SheetLoading("Searching...")
        names.isEmpty() -> SheetNote(
            if (offline) "No cards found offline. Connect to the internet to search every card."
            else "No cards match \"${query.trim()}\"."
        )
        else -> {
            if (offline) SheetNote("Offline: showing cards from sets you've opened.")
            LazyColumn(
                modifier = Modifier.heightIn(max = 460.dp),
                contentPadding = PaddingValues(vertical = 4.dp)
            ) {
                items(names, key = { it }) { name ->
                    Text(
                        text = name,
                        style = MaterialTheme.typography.bodyLarge,
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(6.dp))
                            .clickable { onSelectName(name) }
                            .padding(horizontal = 8.dp, vertical = 12.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun VersionStep(
    name: String,
    state: AddCardUiState,
    onBack: () -> Unit,
    onAdd: (CardPrintingOption?, Boolean, Int) -> Unit
) {
    val game = state.list.game
    // null = any version
    var selectedId by remember(name) { mutableStateOf<String?>(null) }
    var foil by remember(name) { mutableStateOf(false) }
    var quantity by remember(name) { mutableIntStateOf(1) }
    val selected = state.printings.firstOrNull { it.card.id == selectedId }
    val prices = rememberPrices(state.printings, foil)

    Row(verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back to results", tint = TextPrimary)
        }
        Text(
            text = name,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            color = TextPrimary,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis
        )
    }
    Spacer(modifier = Modifier.height(8.dp))
    Text("Version", style = MaterialTheme.typography.labelLarge, color = TextSecondary)
    Spacer(modifier = Modifier.height(6.dp))

    LazyColumn(
        modifier = Modifier.heightIn(max = 340.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        item(key = "any") {
            VersionRow(
                selected = selectedId == null,
                imageUrl = state.printings.firstOrNull { !it.card.imageUrl.isNullOrBlank() }?.card?.imageUrl,
                game = game,
                title = "Any version",
                subtitle = "Any printing from any set will do",
                owned = state.printings.sumOf { it.ownedQuantity },
                onClick = { selectedId = null }
            )
        }
        if (state.isLoadingPrintings) {
            item(key = "loading") { SheetLoading("Finding printings...") }
        } else if (state.printings.isEmpty()) {
            item(key = "none") { SheetNote("No printings found. You can still add it as any version.") }
        }
        items(state.printings, key = { it.card.id }) { printing ->
            PrintingRow(printing, prices[printing.card.id], selected = selectedId == printing.card.id, onClick = { selectedId = printing.card.id })
        }
    }

    Spacer(modifier = Modifier.height(12.dp))
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(foilLabel(game), style = MaterialTheme.typography.titleMedium, color = TextPrimary)
            Text(
                text = if (game == TcgGame.YUGIOH) "Only a holographic copy" else "Only a foil copy",
                style = MaterialTheme.typography.labelMedium,
                color = TextMuted
            )
        }
        Switch(
            checked = foil,
            onCheckedChange = { foil = it },
            colors = SwitchDefaults.colors(
                checkedThumbColor = VaultOnAccent,
                checkedTrackColor = VaultAccent
            )
        )
    }

    Spacer(modifier = Modifier.height(12.dp))
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        QuantityStepButton(
            icon = Icons.Default.Remove,
            contentDescription = "One less",
            onClick = { if (quantity > 1) quantity-- },
            enabled = quantity > 1,
            sizeDp = 34
        )
        Text(
            text = quantity.toString(),
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            color = cardListAccent(state.list.type),
            modifier = Modifier.width(28.dp)
        )
        QuantityStepButton(
            icon = Icons.Default.Add,
            contentDescription = "One more",
            onClick = { if (quantity < 99) quantity++ },
            isPrimary = true,
            sizeDp = 34
        )
        Button(
            onClick = { onAdd(selected, foil, quantity) },
            modifier = Modifier
                .weight(1f)
                .height(46.dp),
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = VaultPrimary,
                contentColor = VaultOnPrimary
            )
        ) {
            Text("Add to list", fontWeight = FontWeight.SemiBold)
        }
    }
}

/** Where the versions to choose from have their prices from. */
val LocalPriceSource = staticCompositionLocalOf<CardPrices?> { null }

/** What each of [printings] costs, by card id, as far as known. */
@Composable
internal fun rememberPrices(printings: List<CardPrintingOption>?, foil: Boolean = false): Map<String, CardPrice> {
    val source = LocalPriceSource.current
    // Not again when only the user's copies change.
    val cards = printings.orEmpty().map { PriceRequest(it.card.id, it.card.name, foil) }
    val game = printings?.firstOrNull()?.card?.game
    val prices by produceState(emptyMap<String, CardPrice>(), source, game, cards) {
        if (source == null || game == null) return@produceState
        source.observe(game, cards).collect { found -> value = found.entries.associate { (card, price) -> card.cardId!! to price } }
    }
    return prices
}

/** One printing to choose from. */
@Composable
internal fun PrintingRow(
    printing: CardPrintingOption,
    price: CardPrice?,
    selected: Boolean,
    onClick: () -> Unit,
    /** For a button that adds a copy to the collection. */
    onAdd: (() -> Unit)? = null
) {
    val card = printing.card
    VersionRow(
        selected = selected,
        imageUrl = card.imageUrl,
        game = card.game,
        title = printing.setName,
        subtitle = listOf("${printing.setCode} #${card.collectorNumber}", card.rarity, printing.releaseDate.take(4))
            .filter { it.isNotBlank() }
            .joinToString(" · "),
        owned = printing.ownedQuantity,
        price = price,
        onAdd = onAdd,
        onClick = onClick
    )
}

@Composable
private fun VersionRow(
    selected: Boolean,
    imageUrl: String?,
    game: TcgGame,
    title: String,
    subtitle: String,
    owned: Int,
    price: CardPrice? = null,
    onAdd: (() -> Unit)? = null,
    onClick: () -> Unit
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        color = if (selected) VaultSurfaceElevated else VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) VaultAccent else SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(
                modifier = Modifier
                    .width(36.dp)
                    .height(50.dp)
                    .clip(RoundedCornerShape(4.dp))
                    .background(VaultSurfaceElevated),
                contentAlignment = Alignment.Center
            ) {
                if (!imageUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = imageUrl,
                        contentDescription = title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.matchParentSize()
                    )
                } else {
                    GameBadge(game = game)
                }
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Medium,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = subtitle,
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = TextMuted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                price?.let { PriceText(it) }
                if (owned > 0) {
                    Text(
                        text = "Own $owned",
                        style = MaterialTheme.typography.labelMedium,
                        color = VaultEmerald
                    )
                }
            }
            if (onAdd != null) QuantityStepButton(Icons.Default.Add, "Add $title to your collection", onAdd, isPrimary = true, sizeDp = 32)
        }
    }
}

@Composable
internal fun SheetNote(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodyMedium,
        color = TextMuted,
        modifier = Modifier.padding(vertical = 10.dp)
    )
}

@Composable
internal fun SheetLoading(text: String) {
    Row(
        modifier = Modifier.padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = TextSecondary)
        Text(text, style = MaterialTheme.typography.bodyMedium, color = TextMuted)
    }
}
