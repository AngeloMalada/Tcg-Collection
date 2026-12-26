package com.banishd.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.cardCount
import com.banishd.app.data.remote.Friend
import com.banishd.app.data.remote.Friends
import com.banishd.app.data.remote.Trade
import com.banishd.app.data.remote.TradeCard
import com.banishd.app.data.remote.asOffer
import com.banishd.app.data.remote.balanceOf
import com.banishd.app.data.remote.total
import com.banishd.app.ui.components.AnimatedCounterText
import com.banishd.app.ui.components.FoilBadge
import com.banishd.app.ui.components.QuantityStepButton
import com.banishd.app.ui.components.VaultSearchBar
import com.banishd.app.ui.components.euros
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultOnAccent
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.tourTarget
import com.banishd.app.ui.viewmodel.Load
import com.banishd.app.ui.viewmodel.OpenFriend
import com.banishd.app.ui.viewmodel.PeopleSearch

/** Switches between the two halves of the Lists tab. [news] is how many requests and messages the user has not seen to. */
@Composable
fun ListsOrFriends(showsFriends: Boolean, news: Int, onSelect: (friends: Boolean) -> Unit) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .tourTarget("friends"),
        color = VaultSurface,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder)
    ) {
        Row(Modifier.padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            for (isFriends in listOf(false, true)) {
                val selected = isFriends == showsFriends
                Surface(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(6.dp))
                        .selectable(selected, role = Role.Tab) { onSelect(isFriends) },
                    color = if (selected) VaultSurfaceElevated else VaultSurface
                ) {
                    Row(
                        modifier = Modifier.padding(vertical = 9.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (isFriends) "Friends" else "Lists",
                            style = MaterialTheme.typography.labelLarge,
                            color = if (selected) TextPrimary else TextMuted
                        )
                        if (isFriends && news > 0) {
                            Surface(
                                color = VaultAccent,
                                shape = CircleShape,
                                modifier = Modifier.semantics { contentDescription = "$news unread messages and requests" }
                            ) {
                                Text(
                                    text = "$news",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = VaultOnAccent,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 1.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/** The user's friends, requests in both directions, and a search for more. */
@Composable
fun FriendsScreen(
    /** Null when signed out. */
    state: Load<Friends>?,
    search: PeopleSearch,
    isBusy: Boolean,
    onSearch: (String) -> Unit,
    onAdd: (String) -> Unit,
    onRemove: (String) -> Unit,
    onOpen: (String) -> Unit,
    onChat: (String) -> Unit,
    onTrouble: (String, Trouble) -> Unit,
    onUnblock: (String) -> Unit,
    onSignIn: () -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    if (state == null) {
        return Message(
            title = "See what you can trade with friends",
            text = "Sign in to add friends and look at their public lists.",
            action = "Sign in",
            onAction = onSignIn
        )
    }
    Loaded(state, onRetry, failure = "Could not load your friends") { people ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(top = 4.dp, bottom = bottomContentPadding)
        ) {
            item(key = "search") { VaultSearchBar(search.query, onSearch, "Add a friend by username...") }
            if (search.query.isNotBlank()) {
                val found = search.found
                when {
                    search.error != null -> item(key = "error") { Note(search.error) }
                    found == null -> item(key = "searching") { Note("Searching…") }
                    found.isEmpty() -> item(key = "nobody") { Note(nobodyCalled(search.query)) }
                    else -> items(found, key = { "found $it" }) { name ->
                        Person(name) {
                            when (name) {
                                in people.friends -> Note("Friend")
                                in people.sent -> Note("Asked")
                                else -> Answer(if (name in people.received) "Accept" else "Add", name, isBusy, primary = true) { onAdd(name) }
                            }
                        }
                    }
                }
            }
            if (people.received.isNotEmpty()) {
                item(key = "received") { Heading("Want to be your friend") }
                items(people.received, key = { "received $it" }) { name ->
                    Person(name) {
                        TroubleMenu(name) { onTrouble(name, it) }
                        Answer("Decline", name, isBusy) { onRemove(name) }
                        Answer("Accept", name, isBusy, primary = true) { onAdd(name) }
                    }
                }
            }
            item(key = "friends") { Heading("Your friends") }
            if (people.friends.isEmpty()) {
                item(key = "none") {
                    ListMessage(
                        title = "No friends yet",
                        body = "Search for someone's username above. Once they accept, you see each other's public lists and which cards you could trade."
                    )
                }
            }
            val chats = people.chats.associateBy { it.name }
            // Those who wrote last come first.
            items((chats.keys + people.friends).toList(), key = { "friend $it" }) { name ->
                val chat = chats[name]
                Person(name, details = chat?.let { (if (it.mine) "You: " else "") + it.text }, onClick = { onOpen(name) }) {
                    ChatButton(name, chat?.unread ?: 0) { onChat(name) }
                }
            }
            if (people.sent.isNotEmpty()) {
                item(key = "sent") { Heading("Waiting for an answer") }
                items(people.sent, key = { "sent $it" }) { name ->
                    Person(name) { Answer("Take back", name, isBusy) { onRemove(name) } }
                }
            }
            if (people.blocked.isNotEmpty()) {
                item(key = "blocked") { Heading("Blocked") }
                items(people.blocked, key = { "blocked $it" }) { name ->
                    Person(name) { Answer("Unblock", name, isBusy) { onUnblock(name) } }
                }
            }
        }
    }
}

/** The server looks for part of a name from three letters on. */
internal fun nobodyCalled(wanted: String) =
    if (wanted.trim().length < 3) "Type at least three letters, or the whole name." else "Nobody is called \"${wanted.trim()}\"."

@Composable
private fun Heading(text: String) = Text(
    text = text,
    style = MaterialTheme.typography.titleMedium,
    fontWeight = FontWeight.SemiBold,
    color = TextPrimary,
    modifier = Modifier.padding(top = 14.dp)
)

@Composable
private fun Note(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = TextMuted)

@Composable
private fun Person(name: String, details: String? = null, onClick: (() -> Unit)? = null, actions: @Composable () -> Unit) = Panel(onClick = onClick) {
    Row(
        modifier = Modifier
            .heightIn(min = 54.dp)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(Icons.Default.Person, contentDescription = null, tint = TextMuted, modifier = Modifier.size(20.dp))
        Column(Modifier.weight(1f)) {
            Text(name, style = MaterialTheme.typography.titleMedium, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (details != null) {
                Text(
                    text = details.replace('\n', ' '),
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        actions()
    }
}

@Composable
private fun ChatButton(name: String, unread: Int, onClick: () -> Unit) = Surface(
    onClick = onClick,
    color = if (unread > 0) VaultPrimary else VaultSurfaceElevated,
    contentColor = if (unread > 0) VaultOnPrimary else TextPrimary,
    shape = RoundedCornerShape(8.dp),
    border = if (unread > 0) null else BorderStroke(1.dp, SubtleBorder),
    modifier = Modifier.semantics { contentDescription = "Chat with $name" + if (unread > 0) ", $unread unread" else "" }
) {
    Row(
        modifier = Modifier.padding(horizontal = 11.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Icon(Icons.AutoMirrored.Filled.Chat, contentDescription = null, modifier = Modifier.size(19.dp))
        if (unread > 0) Text("$unread", style = MaterialTheme.typography.labelLarge)
    }
}

@Composable
private fun Answer(label: String, name: String, isBusy: Boolean, primary: Boolean = false, onClick: () -> Unit) = Surface(
    onClick = onClick,
    enabled = !isBusy,
    color = if (primary) VaultPrimary else VaultSurfaceElevated,
    shape = RoundedCornerShape(8.dp),
    border = if (primary) null else BorderStroke(1.dp, SubtleBorder),
    modifier = Modifier.semantics { contentDescription = "$label: $name" }
) {
    Text(
        text = label,
        style = MaterialTheme.typography.labelLarge,
        color = if (primary) VaultOnPrimary else TextPrimary,
        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
    )
}

/** A friend: what the two could trade, and the lists the user may see. */
@Composable
fun FriendScreen(
    friend: OpenFriend,
    isBusy: Boolean,
    onBack: () -> Unit,
    onSelectGame: (TcgGame) -> Unit,
    onOpenList: (String) -> Unit,
    onOpenCard: (TradeCard) -> Unit,
    /** Opens the chat, with an offer to send if there is one. */
    onChat: (offer: String?) -> Unit,
    /** Writes the trade down, with how many copies of each card change hands. */
    onRecord: (given: List<Pair<TradeCard, Int>>, received: List<Pair<TradeCard, Int>>) -> Unit,
    onRemove: () -> Unit,
    onTrouble: (Trouble) -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    val name = friend.name
    var asksToRemove by remember { mutableStateOf(false) }
    if (asksToRemove) {
        AlertDialog(
            onDismissRequest = { asksToRemove = false },
            title = { Text("Remove $name?") },
            text = { Text("You are no longer friends then. You both keep your cards and lists.") },
            confirmButton = {
                TextButton(enabled = !isBusy, onClick = { asksToRemove = false; onRemove() }) { Text("Remove", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { asksToRemove = false }) { Text("Keep") } }
        )
    }
    Column(Modifier.fillMaxSize()) {
        Header(name, "Friend", TextMuted, onBack) { TroubleMenu(name, onTrouble) }
        LazyColumn(
            modifier = Modifier.padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(top = 6.dp, bottom = bottomContentPadding)
        ) {
            item(key = "chat") {
                ListActionButton("Message", { onChat(null) }, Modifier.fillMaxWidth(), Icons.AutoMirrored.Filled.Chat, primary = true)
            }
            item(key = "games") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (game in TcgGame.entries) {
                        ListActionButton(
                            label = game.displayName,
                            onClick = { onSelectGame(game) },
                            modifier = Modifier.weight(1f),
                            primary = game == friend.game
                        )
                    }
                }
            }
            val page = friend.page as? Load.Ready
            if (page == null) {
                item(key = "loading") { Loaded(friend.page, onRetry, failure = "Could not load this friend") {} }
                return@LazyColumn
            }
            val (details, trade) = page.value
            item(key = "trade") { TradeTable(name, friend.game, trade, onOpenCard, onChat, onRecord) }
            lists(details, onOpenList)
            item(key = "remove") {
                TextButton(onClick = { asksToRemove = true }, modifier = Modifier.fillMaxWidth()) {
                    Text("Remove friend…", color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
                }
            }
        }
    }
}

private fun LazyListScope.lists(friend: Friend, onOpenList: (String) -> Unit) {
    item(key = "lists") { Heading("Lists") }
    if (friend.lists.isEmpty()) {
        item(key = "no lists") { Note("${friend.username} has no public lists, and has shared none with you.") }
    }
    items(friend.lists, key = { it.id }) { list ->
        ListRow(
            name = list.name,
            type = list.type,
            details = if (list.isPublic) "Public" else "Shared with you",
            cards = list.cards,
            onClick = { onOpenList(list.id) },
            game = list.game
        )
    }
}

/** Both sides of a trade, where the user chooses how many copies of each card change hands. */
@Composable
private fun TradeTable(
    name: String,
    game: TcgGame,
    trade: Trade,
    onOpenCard: (TradeCard) -> Unit,
    onOffer: (String) -> Unit,
    onRecord: (given: List<Pair<TradeCard, Int>>, received: List<Pair<TradeCard, Int>>) -> Unit
) {
    if (trade.give.isEmpty() && trade.get.isEmpty()) {
        ListMessage(
            title = "Nothing to trade right now",
            body = "Cards show up here when $name has a want list with cards you own, or a trade list with cards on your want lists. " +
                "Their lists must be public or shared with you."
        )
        return
    }
    val giving = remember(trade) { mutableStateMapOf<String, Int>() }
    val getting = remember(trade) { mutableStateMapOf<String, Int>() }
    val give = { card: TradeCard -> giving[card.key] ?: card.suggested }
    val get = { card: TradeCard -> getting[card.key] ?: card.suggested }
    val (given, gotten) = trade.give.total(give) to trade.get.total(get)

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Panel {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row {
                    Total("You give", given.amount, Modifier.weight(1f))
                    Total("You get", gotten.amount, Modifier.weight(1f))
                }
                HorizontalDivider(color = SubtleBorder)
                Text(
                    text = balanceOf(given.amount, gotten.amount, name) { euros(it) },
                    style = MaterialTheme.typography.titleMedium,
                    color = TextPrimary
                )
                val unpriced = given.unpriced + gotten.unpriced
                if (unpriced > 0) Note("Without ${cardCount(unpriced)} of unknown price")
            }
        }
        Side("$name wants", game, trade.give, give, "You have nothing from the want lists of $name you can see.", onOpenCard) { card, count ->
            giving[card.key] = count
        }
        Side("$name offers", game, trade.get, get, "Nothing on the trade lists of $name you can see is on your want lists.", onOpenCard) { card, count ->
            getting[card.key] = count
        }
        Note("Set how many copies of each card change hands. Your collection changes once you record the trade.")
        ListActionButton(
            label = "Write as a message",
            onClick = { onOffer(trade.asOffer(give, get) { euros(it) }) },
            modifier = Modifier.fillMaxWidth(),
            icon = Icons.AutoMirrored.Filled.Chat,
            enabled = trade.give.sumOf(give) + trade.get.sumOf(get) > 0
        )
        // Of the others it is not known which version changes hands.
        val sides = listOf(trade.give to give, trade.get to get).map { (cards, chosen) ->
            cards.filter { it.card != null }.map { it to chosen(it) }.filter { (_, count) -> count > 0 }
        }
        ListActionButton(
            label = "Record this trade",
            onClick = { onRecord(sides[0], sides[1]) },
            modifier = Modifier.fillMaxWidth(),
            enabled = sides.any { it.isNotEmpty() }
        )
    }
}

@Composable
private fun Total(label: String, amount: Double, modifier: Modifier) = Column(modifier) {
    Note(label)
    Text(euros(amount), fontFamily = MonoFont, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = TextPrimary)
}

@Composable
private fun Side(
    title: String,
    game: TcgGame,
    cards: List<TradeCard>,
    chosen: (TradeCard) -> Int,
    none: String,
    onOpen: (TradeCard) -> Unit,
    onChoose: (TradeCard, Int) -> Unit
) {
    SectionTitle("$title · ${cardCount(cards.sumOf(chosen))}")
    if (cards.isEmpty()) Note(none)
    for (card in cards) {
        val count = chosen(card)
        Panel(onClick = { onOpen(card) }) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Art(card.card?.imageUrl, game)
                Column(Modifier.weight(1f)) {
                    Title(card.cardName)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Mono(card.card?.let { "${it.setCode.orEmpty()} ${it.collectorNumber} · ${it.rarity}".trim() } ?: "Any version", TextMuted)
                        if (card.foil) FoilBadge(game)
                    }
                    val price = card.price?.let { (if (it.from) "from " else "") + euros(it.amount) } ?: "No price"
                    Mono(if (card.listed) price else "$price · not on a trade list", TextMuted)
                }
                QuantityStepButton(
                    icon = Icons.Default.Remove,
                    contentDescription = "One ${card.cardName} less",
                    onClick = { onChoose(card, count - 1) },
                    enabled = count > 0,
                    sizeDp = 30
                )
                AnimatedCounterText(
                    count = count,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (count > 0) VaultEmerald else TextMuted
                )
                QuantityStepButton(
                    icon = Icons.Default.Add,
                    contentDescription = "One ${card.cardName} more",
                    onClick = { onChoose(card, count + 1) },
                    enabled = count < card.quantity,
                    sizeDp = 30
                )
            }
        }
    }
}
