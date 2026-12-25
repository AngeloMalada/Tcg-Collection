package com.sidedecked.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.sidedecked.app.data.local.model.CardListWithCount
import com.sidedecked.app.data.model.CardListType
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.model.cardCount
import com.sidedecked.app.data.remote.ApiListSummary
import com.sidedecked.app.ui.components.GameBadge
import com.sidedecked.app.ui.components.cardListAccent
import com.sidedecked.app.ui.theme.MonoFont
import com.sidedecked.app.ui.theme.SubtleBorder
import com.sidedecked.app.ui.theme.TextMuted
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.theme.VaultAccentWhite
import com.sidedecked.app.ui.theme.VaultBackground
import com.sidedecked.app.ui.theme.VaultSurface
import com.sidedecked.app.ui.viewmodel.OthersListsState

/** The user's own lists for a game, and everybody else's that they follow or were given access to. */
@Composable
fun ListsScreen(
    game: TcgGame,
    /** Null while they are being read. */
    ownLists: List<CardListWithCount>?,
    others: OthersListsState,
    isSignedIn: Boolean,
    onNewList: () -> Unit,
    onOpenList: (String) -> Unit,
    onSignIn: () -> Unit,
    onRetryOthers: () -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(top = 10.dp, bottom = bottomContentPadding)
    ) {
        item(key = "own") {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SectionTitle("Your lists", Modifier.weight(1f))
                ListActionButton(
                    icon = Icons.Default.Add,
                    label = "New list",
                    onClick = onNewList,
                    modifier = Modifier.width(124.dp),
                    primary = true
                )
            }
        }
        if (ownLists?.isEmpty() == true) {
            item(key = "none") {
                ListMessage(
                    title = "No ${game.displayName} lists yet",
                    body = "Make as many as you like: cards you want, cards you trade, or ideas for a deck."
                )
            }
        }
        items(ownLists.orEmpty(), key = { it.list.id }) { (list, cards) ->
            ListRow(
                name = list.name,
                type = list.type,
                details = if (list.isPublic) "Public" else "Private",
                cards = cards,
                onClick = { onOpenList(list.id) }
            )
        }

        item(key = "following") { SectionTitle("Following", Modifier.padding(top = 18.dp)) }
        val lists = others.lists
        when {
            !isSignedIn -> item(key = "sign in") {
                ListMessage(
                    title = "Follow lists of other people",
                    body = "Sign in to follow lists, and to share yours.",
                    action = "Sign in",
                    onAction = onSignIn
                )
            }
            lists == null -> item(key = "loading") {
                if (others.error != null) ListMessage("Could not load these lists", others.error, "Try again", onRetryOthers)
                else Text("Loading…", style = MaterialTheme.typography.bodyMedium, color = TextMuted)
            }
            else -> {
                if (others.error != null) {
                    item(key = "stale") {
                        Text(
                            text = "These may be out of date: ${others.error}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextMuted
                        )
                    }
                }
                if (lists.following.isEmpty()) {
                    item(key = "none followed") {
                        ListMessage(
                            title = "You follow no lists yet",
                            body = "Open a list someone sent you and press Follow to keep it here."
                        )
                    }
                }
                othersLists(lists.following, onOpenList)
                if (lists.shared.isNotEmpty()) {
                    item(key = "shared") { SectionTitle("Shared with you", Modifier.padding(top = 18.dp)) }
                    othersLists(lists.shared, onOpenList)
                }
            }
        }
    }
}

private fun LazyListScope.othersLists(lists: List<ApiListSummary>, onOpenList: (String) -> Unit) =
    items(lists, key = { "other ${it.id}" }) { list ->
        ListRow(
            name = list.name,
            type = list.type,
            details = "by ${list.owner}",
            cards = list.cards,
            game = list.game,
            onClick = { onOpenList(list.id) }
        )
    }

@Composable
private fun SectionTitle(text: String, modifier: Modifier = Modifier) = Text(
    text = text,
    style = MaterialTheme.typography.titleMedium,
    fontWeight = FontWeight.SemiBold,
    color = TextPrimary,
    modifier = modifier
)

@Composable
internal fun ListRow(
    name: String,
    type: CardListType,
    details: String,
    cards: Int,
    onClick: () -> Unit,
    game: TcgGame? = null
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = name,
                    style = MaterialTheme.typography.titleMedium,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                ListFacts(type, details)
            }
            if (game != null) GameBadge(game = game)
            Text(
                text = cardCount(cards),
                fontFamily = MonoFont,
                style = MaterialTheme.typography.labelMedium,
                color = TextMuted
            )
        }
    }
}

/** What a list is for, in its colour, and more about it. */
@Composable
fun ListFacts(type: CardListType, details: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            text = type.shortLabel.uppercase(),
            fontFamily = MonoFont,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = cardListAccent(type)
        )
        Text(
            text = details,
            fontFamily = MonoFont,
            style = MaterialTheme.typography.labelMedium,
            color = TextMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
fun ListActionButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    primary: Boolean = false,
    /** Space at the sides, for a button that is as wide as its label. */
    sidePadding: Dp = 0.dp
) {
    Surface(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(enabled = enabled, onClick = onClick),
        color = if (primary) VaultAccentWhite else VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = if (primary) null else BorderStroke(1.dp, SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = sidePadding, vertical = 9.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            val tint = when {
                primary -> VaultBackground
                enabled -> TextPrimary
                else -> TextMuted.copy(alpha = 0.5f)
            }
            if (icon != null) {
                Icon(imageVector = icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
            }
            Text(text = label, style = MaterialTheme.typography.labelLarge, color = tint)
        }
    }
}

/** Stands where cards or lists would be. */
@Composable
fun ListMessage(title: String, body: String, action: String? = null, onAction: () -> Unit = {}) {
    Surface(
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = TextPrimary,
                textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = body,
                style = MaterialTheme.typography.bodyMedium,
                color = TextMuted,
                textAlign = TextAlign.Center
            )
            if (action != null) TextButton(onClick = onAction) { Text(action) }
        }
    }
}
