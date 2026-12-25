package com.sidedecked.app.ui.components

import kotlinx.coroutines.flow.Flow
import com.sidedecked.app.data.local.entity.TcgCardEntity
import androidx.compose.runtime.collectAsState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.sidedecked.app.R
import com.sidedecked.app.data.local.model.CardOnList
import com.sidedecked.app.data.local.model.CardWithCollection
import com.sidedecked.app.data.model.CardListType
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.ui.theme.MonoFont
import com.sidedecked.app.ui.theme.MtgAccent
import com.sidedecked.app.ui.theme.SubtleBorder
import com.sidedecked.app.ui.theme.TextMuted
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.theme.TextSecondary
import com.sidedecked.app.ui.theme.VaultAccentWhite
import com.sidedecked.app.ui.theme.VaultBackground
import com.sidedecked.app.ui.theme.VaultEmerald
import com.sidedecked.app.ui.theme.VaultGold
import com.sidedecked.app.ui.theme.LocalVaultPalette
import com.sidedecked.app.ui.theme.VaultSurface
import com.sidedecked.app.ui.theme.VaultSurfaceElevated
import com.sidedecked.app.ui.theme.YugiohAccent

@Composable
@ReadOnlyComposable
fun gameAccentColor(game: TcgGame): Color = when (game) {
    TcgGame.YUGIOH -> YugiohAccent
    TcgGame.MTG -> MtgAccent
}

@Composable
@ReadOnlyComposable
fun rarityColor(game: TcgGame, rarity: String): Color {
    val r = rarity.trim().lowercase()
    // Light mode uses deeper shades so pale rarity colours stay readable on white.
    val light = LocalVaultPalette.current.isLight
    fun pick(dark: Long, onLight: Long) = Color(if (light) onLight else dark)
    return when (game) {
        TcgGame.MTG -> when {
            r.contains("mythic") -> pick(0xFFF06428, 0xFFDC4A12)     // Mythic Orange-Red
            r.contains("rare") -> pick(0xFFE5B94C, 0xFFB7791F)       // Rare Gold
            r.contains("uncommon") -> pick(0xFFA8C2D8, 0xFF5B7A94)   // Uncommon Silver
            r.contains("special") || r.contains("bonus") || r.contains("timeshifted") -> pick(0xFFB884FF, 0xFF8B5CF6)
            else -> pick(0xFFD4D4D8, 0xFF71717A)                     // Common Gray
        }

        TcgGame.YUGIOH -> when {
            r.contains("grand master") -> pick(0xFFF06428, 0xFFDC4A12)
            r.contains("quarter century") || r.contains("starlight") || r.contains("ghost") -> pick(0xFF7CE8FF, 0xFF0891B2)
            r.contains("secret") || r.contains("collector") || r.contains("ultimate") -> pick(0xFFC084FC, 0xFF9333EA)
            r.contains("ultra") -> pick(0xFFE5B94C, 0xFFB7791F)
            r.contains("super") -> pick(0xFF93C5FD, 0xFF2563EB)
            r.contains("rare") -> pick(0xFFD4D4D8, 0xFF52525B)
            else -> TextMuted
        }
    }
}

@Composable
fun GameBadge(game: TcgGame, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        color = VaultSurfaceElevated,
        shape = RoundedCornerShape(4.dp),
        border = BorderStroke(1.dp, SubtleBorder)
    ) {
        Text(
            text = game.shortName,
            color = TextSecondary,
            fontFamily = MonoFont,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
        )
    }
}

/** Small "HOLO" (Yu-Gi-Oh!) or "FOIL" (Magic) tag for list entries that want the shiny version. */
@Composable
fun FoilBadge(game: TcgGame, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        color = Color(0x1FA78BFA),
        shape = RoundedCornerShape(4.dp),
        border = BorderStroke(1.dp, Color(0x66A78BFA))
    ) {
        Text(
            text = foilLabel(game).uppercase(),
            color = Color(0xFFC4B5FD),
            fontFamily = MonoFont,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
        )
    }
}

/** What the shiny version is called in each game. */
fun foilLabel(game: TcgGame): String = when (game) {
    TcgGame.YUGIOH -> "Holo"
    TcgGame.MTG -> "Foil"
}

@Composable
fun GameLogo(game: TcgGame, sizeDp: Int = 18, modifier: Modifier = Modifier) {
    val resId = when (game) {
        TcgGame.YUGIOH -> R.drawable.ic_game_yugioh
        TcgGame.MTG -> R.drawable.ic_game_mtg
    }
    Image(
        painter = painterResource(id = resId),
        contentDescription = game.displayName,
        modifier = modifier.size(sizeDp.dp)
    )
}

@Composable
fun FavoriteStarButton(
    isFavorite: Boolean,
    onClick: () -> Unit,
    sizeDp: Int = 26,
    modifier: Modifier = Modifier
) {
    val tintColor by animateColorAsState(
        targetValue = if (isFavorite) VaultGold else TextMuted,
        animationSpec = tween(200),
        label = "favTint"
    )
    val starScale by animateFloatAsState(
        targetValue = if (isFavorite) 1.15f else 1.0f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMedium
        ),
        label = "favScale"
    )

    Box(
        modifier = modifier
            .size(sizeDp.dp)
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = if (isFavorite) Icons.Filled.Star else Icons.Outlined.StarOutline,
            contentDescription = if (isFavorite) "Remove favorite" else "Favorite",
            tint = tintColor,
            modifier = Modifier
                .size((sizeDp * 0.72f).dp)
                .scale(starScale)
        )
    }
}

@Composable
fun AnimatedCounterText(
    count: Int,
    style: androidx.compose.ui.text.TextStyle,
    color: Color,
    fontWeight: FontWeight = FontWeight.SemiBold,
    suffix: String = ""
) {
    AnimatedContent(
        targetState = count,
        transitionSpec = {
            if (targetState > initialState) {
                (slideInVertically { it / 2 } + fadeIn(tween(150))) togetherWith
                    (slideOutVertically { -it / 2 } + fadeOut(tween(110)))
            } else {
                (slideInVertically { -it / 2 } + fadeIn(tween(150))) togetherWith
                    (slideOutVertically { it / 2 } + fadeOut(tween(110)))
            }
        },
        label = "counterRoll"
    ) { value ->
        Text(
            text = "$value$suffix",
            style = style,
            fontFamily = MonoFont,
            fontWeight = fontWeight,
            color = color
        )
    }
}

@Composable
fun TopLeftGameSelector(
    selected: TcgGame,
    onSelect: (TcgGame) -> Unit,
    modifier: Modifier = Modifier
) {
    var expanded by remember { mutableStateOf(false) }
    val chevronRotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
        label = "chevronRot"
    )

    Box(modifier = modifier) {
        Surface(
            modifier = Modifier
                .clip(RoundedCornerShape(8.dp))
                .clickable { expanded = true },
            color = VaultSurface,
            shape = RoundedCornerShape(8.dp),
            border = BorderStroke(1.dp, SubtleBorder)
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                AnimatedContent(
                    targetState = selected,
                    transitionSpec = {
                        (fadeIn(tween(180)) + slideInVertically { it / 3 }) togetherWith
                            (fadeOut(tween(120)) + slideOutVertically { -it / 3 })
                    },
                    label = "selectedGameContent"
                ) { game ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        GameLogo(game = game, sizeDp = 18)
                        Text(
                            text = game.displayName.substringBefore(':'), // there is little room at the top of a phone
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 1,
                            fontWeight = FontWeight.SemiBold,
                            color = TextPrimary
                        )
                    }
                }
                Icon(
                    imageVector = Icons.Default.KeyboardArrowDown,
                    contentDescription = "Select game",
                    tint = TextSecondary,
                    modifier = Modifier
                        .size(16.dp)
                        .rotate(chevronRotation)
                )
            }
        }

        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.background(VaultSurface)
        ) {
            TcgGame.entries.forEach { option ->
                val isSelected = option == selected
                DropdownMenuItem(
                    text = {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            GameLogo(game = option, sizeDp = 18)
                            Text(
                                text = option.displayName,
                                color = if (isSelected) TextPrimary else TextSecondary,
                                fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal
                            )
                        }
                    },
                    trailingIcon = {
                        if (isSelected) {
                            Icon(
                                imageVector = Icons.Default.Check,
                                contentDescription = "Selected",
                                tint = TextPrimary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    },
                    onClick = {
                        onSelect(option)
                        expanded = false
                    }
                )
            }
        }
    }
}

@Composable
fun VaultSearchBar(
    query: String,
    onQueryChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .height(42.dp),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Search,
                contentDescription = null,
                tint = TextMuted,
                modifier = Modifier.size(17.dp)
            )
            Box(
                modifier = Modifier.weight(1f),
                contentAlignment = Alignment.CenterStart
            ) {
                if (query.isEmpty()) {
                    Text(
                        text = placeholder,
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                BasicTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = TextPrimary),
                    cursorBrush = SolidColor(VaultAccentWhite),
                    modifier = Modifier.fillMaxWidth()
                )
            }
            if (query.isNotEmpty()) {
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .clickable { onQueryChange("") },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Default.Close,
                        contentDescription = "Clear search",
                        tint = TextSecondary,
                        modifier = Modifier.size(15.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun QuantityStepButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    isPrimary: Boolean = false,
    sizeDp: Int = 28
) {
    val containerColor = when {
        !enabled -> VaultSurfaceElevated.copy(alpha = 0.4f)
        isPrimary -> VaultAccentWhite
        else -> VaultSurfaceElevated
    }
    val contentColor = when {
        !enabled -> TextMuted.copy(alpha = 0.45f)
        isPrimary -> VaultBackground
        else -> TextPrimary
    }

    Surface(
        modifier = Modifier
            .size(sizeDp.dp)
            .clip(RoundedCornerShape(6.dp))
            .clickable(enabled = enabled, onClick = onClick),
        shape = RoundedCornerShape(6.dp),
        color = containerColor,
        border = if (!isPrimary) BorderStroke(1.dp, SubtleBorder) else null
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = contentColor,
                modifier = Modifier.size((sizeDp * 0.56f).dp)
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CardDetailBottomSheet(
    item: CardWithCollection,
    onDismiss: () -> Unit,
    onAdjustQuantity: (Int) -> Unit,
    onToggleFavorite: () -> Unit,
    lists: CardListActions
) {
    val card = item.card

    ModalBottomSheet(
        onDismissRequest = onDismiss,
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
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Box(
                    modifier = Modifier
                        .width(104.dp)
                        .height(146.dp)
                        .clip(RoundedCornerShape(6.dp))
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
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.padding(8.dp)
                        ) {
                            GameBadge(game = card.game)
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = card.collectorNumber,
                                fontFamily = MonoFont,
                                style = MaterialTheme.typography.labelMedium,
                                color = TextMuted
                            )
                        }
                    }
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            GameBadge(game = card.game)
                            Text(
                                text = "#${card.collectorNumber}",
                                fontFamily = MonoFont,
                                style = MaterialTheme.typography.labelMedium,
                                color = TextMuted
                            )
                        }
                        FavoriteStarButton(
                            isFavorite = card.isFavorite,
                            onClick = onToggleFavorite,
                            sizeDp = 28
                        )
                    }
                    Text(
                        text = card.name,
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = card.cardType,
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextSecondary
                    )
                    if (card.manaOrStats.isNotBlank()) {
                        Text(
                            text = card.manaOrStats,
                            fontFamily = MonoFont,
                            style = MaterialTheme.typography.labelMedium,
                            color = TextPrimary
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = card.rarity,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = rarityColor(card.game, card.rarity)
                        )
                        if (item.setName.isNotBlank()) {
                            Text(
                                text = "· ${item.setName}",
                                style = MaterialTheme.typography.labelMedium,
                                color = TextMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    CardmarketLink(card.id)
                }
            }

            if (card.description.isNotBlank()) {
                HorizontalDivider(color = SubtleBorder)
                Text(
                    text = card.description,
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextSecondary
                )
            }

            LocalCardPrices.current(card, item.ownedQuantity)

            Surface(
                color = VaultSurfaceElevated,
                shape = RoundedCornerShape(8.dp),
                border = BorderStroke(
                    1.dp,
                    if (item.isCollected) VaultEmerald.copy(alpha = 0.55f) else SubtleBorder
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text(
                            text = "Owned copies",
                            style = MaterialTheme.typography.titleMedium,
                            color = TextPrimary
                        )
                        Text(
                            text = if (item.isCollected) "In collection" else "Not in collection",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (item.isCollected) VaultEmerald else TextMuted
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        QuantityStepButton(
                            icon = Icons.Default.Remove,
                            contentDescription = "Decrease quantity",
                            onClick = { onAdjustQuantity(-1) },
                            enabled = item.ownedQuantity > 0,
                            isPrimary = false,
                            sizeDp = 34
                        )
                        AnimatedCounterText(
                            count = item.ownedQuantity,
                            style = MaterialTheme.typography.headlineSmall,
                            color = if (item.isCollected) TextPrimary else TextMuted
                        )
                        QuantityStepButton(
                            icon = Icons.Default.Add,
                            contentDescription = "Increase quantity",
                            onClick = { onAdjustQuantity(1) },
                            enabled = true,
                            isPrimary = true,
                            sizeDp = 34
                        )
                    }
                }
            }

            CardListSteppers(card, lists)
        }
    }
}

/** Shows what a card costs, cost before and cost the user, who owns some copies, if the server knows them. */
val LocalCardPrices = staticCompositionLocalOf<@Composable (TcgCardEntity, owned: Int) -> Unit> { { _, _ -> } }

/** How the card detail sheet shows and changes what is on the user's lists. */
class CardListActions(
    val listsOf: (TcgCardEntity) -> Flow<List<CardOnList>>,
    val onAdjust: (card: TcgCardEntity, listId: String, delta: Int) -> Unit
)

/** The user's lists for the game of [card], with how many copies are on each. */
@Composable
private fun CardListSteppers(card: TcgCardEntity, actions: CardListActions) {
    val lists by remember(card.id) { actions.listsOf(card) }.collectAsState(null)
    Text("Your lists", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
    if (lists?.isEmpty() == true) {
        Text(
            text = "None yet. Make one on the Lists tab to put this card on it.",
            style = MaterialTheme.typography.bodyMedium,
            color = TextMuted
        )
    }
    for (list in lists.orEmpty()) {
        val accent = cardListAccent(list.type)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = list.name,
                    style = MaterialTheme.typography.bodyLarge,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = list.type.shortLabel.uppercase(),
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = accent
                )
            }
            QuantityStepButton(
                icon = Icons.Default.Remove,
                contentDescription = "Remove one from ${list.name}",
                onClick = { actions.onAdjust(card, list.id, -1) },
                enabled = list.quantity > 0,
                sizeDp = 30
            )
            AnimatedCounterText(
                count = list.quantity,
                style = MaterialTheme.typography.titleMedium,
                color = if (list.quantity > 0) accent else TextMuted
            )
            QuantityStepButton(
                icon = Icons.Default.Add,
                contentDescription = "Add one to ${list.name}",
                onClick = { actions.onAdjust(card, list.id, 1) },
                sizeDp = 30
            )
        }
    }
}

/** Want reads gold (something to hunt for), trade reads emerald (something on offer). */
@Composable
@ReadOnlyComposable
fun cardListAccent(type: CardListType): Color = when (type) {
    CardListType.WANT -> VaultGold
    CardListType.TRADE -> VaultEmerald
    CardListType.OTHER -> TextPrimary
}
