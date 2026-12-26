package com.banishd.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.local.model.CardListWithCount
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.local.model.SetWithProgress
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.FuzzySearch
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.cardCount
import com.banishd.app.data.remote.Binder
import com.banishd.app.data.remote.BinderKind
import com.banishd.app.data.remote.BulkAction
import com.banishd.app.data.remote.CopyGroup
import com.banishd.app.ui.components.ChoicePills
import com.banishd.app.ui.components.FoilBadge
import com.banishd.app.ui.components.PickOne
import com.banishd.app.ui.components.SortMenu
import com.banishd.app.ui.components.VaultSearchBar
import com.banishd.app.ui.components.euros
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.viewmodel.Load
import com.banishd.app.ui.viewmodel.SortOption

/** The parts of the Collection tab. */
enum class CollectionPart(val label: String) { CARDS("Cards"), SETS("Sets"), BINDERS("Binders"), TRADES("Trades"), VALUE("Value") }

// --- Changing many cards at once ---

/** Above the cards while some are being chosen: what to do with them. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BulkBar(
    chosen: Int,
    all: Int,
    binders: List<Binder>,
    /** The binder that cards are being chosen for. */
    into: Binder?,
    isBusy: Boolean,
    onAll: () -> Unit,
    onNone: () -> Unit,
    onClose: () -> Unit,
    /** The text says what was done. */
    onDo: (BulkAction, done: String) -> Unit
) {
    val isReady = chosen > 0 && !isBusy
    val cards = cardCount(chosen)
    Panel {
        Column(Modifier.padding(start = 4.dp, end = 10.dp, top = 4.dp, bottom = 10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClose) { Icon(Icons.Default.Close, "Stop choosing", tint = TextSecondary) }
                Text(
                    text = if (chosen > 0) "$cards chosen" else if (into != null) "Choose cards for ${into.name}" else "Choose cards",
                    style = MaterialTheme.typography.titleMedium,
                    color = TextPrimary,
                    maxLines = 1,
                    modifier = Modifier.weight(1f)
                )
                TextButton(if (chosen == all) onNone else onAll) { Text(if (chosen == all) "None" else "All $all") }
            }
            if (into != null) {
                ListActionButton(
                    label = "Put in ${into.name}",
                    onClick = { onDo(BulkAction.PutInto(into.id), "Put $cards in ${into.name}.") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 6.dp),
                    enabled = isReady,
                    primary = isReady
                )
            } else {
                FlowRow(
                    modifier = Modifier.padding(start = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    PickOne("Condition", CONDITIONS, { onDo(BulkAction.SetCondition(it), "$cards set to ${it.label.lowercase()}.") }, enabled = isReady)
                    PickOne("Language", LANGUAGES, { onDo(BulkAction.SetLanguage(it), "$cards set to ${it.label}.") }, enabled = isReady)
                    PickOne(
                        label = "Binder",
                        options = binders.map<Binder, Pair<Binder?, String>> { it to it.name } + (null to "In no binder"),
                        onSelect = { onDo(BulkAction.PutInto(it?.id), if (it == null) "Took $cards out of binders." else "Put $cards in ${it.name}.") },
                        enabled = isReady
                    )
                    ListActionButton("Add a copy", { onDo(BulkAction.AddOne, "Added a copy of $cards.") }, enabled = isReady, sidePadding = 12.dp)
                    ListActionButton("Remove", { onDo(BulkAction.Remove, "Removed $cards from your collection.") }, enabled = isReady, sidePadding = 12.dp)
                }
            }
        }
    }
}

/** Says what was done to many cards, until it is undone or put away. */
@Composable
fun UndoBar(done: String, isBusy: Boolean, onUndo: () -> Unit, onClose: () -> Unit) = Panel {
    Row(Modifier.padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(done, style = MaterialTheme.typography.bodyMedium, color = TextPrimary, modifier = Modifier.weight(1f))
        TextButton(onUndo, enabled = !isBusy) { Text("Undo", fontWeight = FontWeight.SemiBold) }
        IconButton(onClose) { Icon(Icons.Default.Close, "Close", tint = TextMuted) }
    }
}

// --- Sets ---

private enum class SetSort(override val label: String, override val shortLabel: String, val order: Comparator<SetWithProgress>) : SortOption {
    SHARE("Most complete", "Done", compareByDescending { it.progressFraction }),
    MISSING("Fewest missing", "Missing", compareBy { it.displayTotalCards - it.collectedUniqueCount }),
    COLLECTED("Most cards collected", "Cards", compareByDescending { it.collectedUniqueCount }),
    NEWEST("Newest first", "New", compareByDescending { it.set.releaseDate })
}

/** What the web app and the server call the want list for a set. */
private fun missingListName(set: String) = "Missing from $set".let { if (it.length > 60) it.take(59) + "…" else it }

/** The sets the user has cards of, with how much is there already. */
@Composable
fun SetProgressScreen(
    /** Null while they are not known. */
    sets: List<SetWithProgress>?,
    lists: List<CardListWithCount>,
    isSignedIn: Boolean,
    isBusy: Boolean,
    onOpen: (setId: String) -> Unit,
    onToggleFavorite: (setId: String) -> Unit,
    onWantMissing: (setId: String, listId: String?) -> Unit,
    onSignIn: () -> Unit,
    bottomContentPadding: Dp
) {
    if (sets == null) return
    var query by remember { mutableStateOf("") }
    var sort by remember { mutableStateOf(SetSort.SHARE) }
    /** The set whose missing cards the user wants. */
    var wanted by remember { mutableStateOf<SetWithProgress?>(null) }
    if (sets.isEmpty()) return Message("No sets started yet", "Every set you have a card of shows up here, with how much of it you have.")
    val shown = remember(sets, query, sort) {
        FuzzySearch.filter(sets, query) { listOf(it.set.name, it.set.code) }.sortedWith(sort.order.thenBy { it.set.name })
    }
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(bottom = bottomContentPadding)
    ) {
        item(key = "count") {
            val complete = sets.count { it.progressFraction >= 1f }
            Hint("You have cards of ${sets.size} ${if (sets.size == 1) "set" else "sets"}${if (complete > 0) ", $complete of them complete" else ""}.")
        }
        item(key = "search") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                VaultSearchBar(query, { query = it }, "Search your sets...", Modifier.weight(1f))
                SortMenu(SetSort.entries, sort, { sort = it }, padding = 14.dp)
            }
        }
        if (shown.isEmpty()) item(key = "none") { Message("No matching sets", "Try a different search.") }
        items(shown, key = { it.set.id }) { item ->
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                SetListCard(item, onClick = { onOpen(item.set.id) }, onToggleFavorite = { onToggleFavorite(item.set.id) })
                if (item.progressFraction < 1f) {
                    TextButton({ if (isSignedIn) wanted = item else onSignIn() }, enabled = !isBusy) {
                        Icon(Icons.Default.Add, contentDescription = null)
                        Text(" Want the missing cards")
                    }
                }
            }
        }
    }
    wanted?.let { (set) ->
        val name = missingListName(set.name)
        val wants = lists.filter { it.list.type == CardListType.WANT }
        val choose = { listId: String? ->
            wanted = null
            onWantMissing(set.id, listId)
        }
        AlertDialog(
            onDismissRequest = { wanted = null },
            containerColor = VaultSurface,
            title = { Text("Put the missing cards on") },
            text = {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    item {
                        ListActionButton("A list for this set", { choose(wants.find { it.list.name == name }?.list?.id) }, Modifier.fillMaxWidth(), primary = true)
                    }
                    items(wants.filter { it.list.name != name }, key = { it.list.id }) { (list) ->
                        ListActionButton(list.name, { choose(list.id) }, Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = { TextButton({ wanted = null }) { Text("Cancel") } }
        )
    }
}

// --- Binders ---

/** Where the user keeps their cards. */
@Composable
fun BindersScreen(
    game: TcgGame,
    state: Load<List<Binder>>,
    isBusy: Boolean,
    onOpen: (Binder) -> Unit,
    onSave: (name: String, kind: BinderKind, onDone: () -> Unit) -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) = Loaded(state, onRetry, failure = "Could not load your binders") { binders ->
    var creating by remember { mutableStateOf(false) }
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(bottom = bottomContentPadding)
    ) {
        item(key = "new") { ListActionButton("New binder or box", { creating = true }, Modifier.fillMaxWidth(), Icons.Default.Add, primary = true) }
        if (binders.isEmpty()) {
            item(key = "none") { Message("No binders yet", "Make one for each binder or box you have, and note which cards are in it.") }
        }
        items(binders, key = { it.id }) { binder ->
            Panel(onClick = { onOpen(binder) }) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Art(binder.imageUrl, game)
                    Column(Modifier.weight(1f)) {
                        Title(binder.name)
                        val others = if (binder.others > 0) " · ${binder.others} of the other game" else ""
                        Detail("${binder.kind.label} · ${cardCount(binder.copies)}$others", TextMuted)
                    }
                    Mono(euros(binder.worth), TextPrimary)
                }
            }
        }
    }
    if (creating) BinderDialog(null, isBusy, onDismiss = { creating = false }, onSave = { name, kind -> onSave(name, kind) { creating = false } })
}

@Composable
private fun BinderDialog(binder: Binder?, isBusy: Boolean, onDismiss: () -> Unit, onSave: (String, BinderKind) -> Unit, onDelete: (() -> Unit)? = null) {
    var name by remember { mutableStateOf(binder?.name.orEmpty()) }
    var kind by remember { mutableStateOf(binder?.kind ?: BinderKind.BINDER) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = VaultSurface,
        title = { Text(if (binder == null) "New binder or box" else "Edit ${binder.name}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(name, { name = it.take(60) }, label = { Text("Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                ChoicePills(BinderKind.entries.map { it to it.label }, kind, { kind = it })
                if (onDelete != null) {
                    TextButton(onDelete, enabled = !isBusy) { Text("Delete it. Its cards stay in your collection", color = MaterialTheme.colorScheme.error) }
                }
            }
        },
        confirmButton = { TextButton({ onSave(name, kind) }, enabled = name.isNotBlank() && !isBusy) { Text(if (binder == null) "Create" else "Save") } },
        dismissButton = { TextButton(onDismiss) { Text("Cancel") } }
    )
}

/** What is in a binder. */
@Composable
fun BinderScreen(
    binder: Binder?,
    cards: List<CardWithCollection>,
    /** Copies by card id. */
    copies: Map<String, List<CopyGroup>>,
    isBusy: Boolean,
    onBack: () -> Unit,
    onPutIn: (Binder) -> Unit,
    onTakeOut: (CardWithCollection, inside: List<CopyGroup>) -> Unit,
    onOpenCard: (id: String) -> Unit,
    onSave: (name: String, kind: BinderKind, onDone: () -> Unit) -> Unit,
    onDelete: () -> Unit,
    bottomContentPadding: Dp
) {
    var query by remember { mutableStateOf("") }
    var editing by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        Header(
            title = binder?.name ?: "Binder",
            subtitle = binder?.let { "${it.kind.label} · ${cardCount(it.copies)} · ${euros(it.worth)}" },
            color = TextMuted,
            onBack = onBack
        )
        if (binder == null) return@Column
        val inside = remember(cards, copies, binder.id) {
            cards.mapNotNull { card ->
                copies[card.card.id].orEmpty().filter { it.binderId == binder.id }.takeIf { it.isNotEmpty() }?.let { card to it }
            }.sortedBy { (card) -> card.card.name }
        }
        val shown = remember(inside, query) { FuzzySearch.filter(inside, query) { (card) -> listOf(card.card.name, card.setName, card.setCode) } }
        LazyColumn(
            modifier = Modifier.padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(top = 4.dp, bottom = bottomContentPadding)
        ) {
            item(key = "actions") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ListActionButton("Put cards in", { onPutIn(binder) }, Modifier.weight(1f), Icons.Default.Add, primary = true)
                    ListActionButton("Edit", { editing = true }, Modifier.weight(1f))
                }
            }
            if (inside.isEmpty()) {
                item(key = "none") { Message("Nothing in it yet", "Choose cards from your collection to put in here.") }
            } else {
                item(key = "search") { VaultSearchBar(query, { query = it }, "Search ${binder.name}...") }
                if (shown.isEmpty()) item(key = "no match") { Message("No matching cards", "Try a different search.") }
            }
            items(shown, key = { (card) -> card.card.id }) { (card, groups) ->
                Panel(onClick = { onOpenCard(card.card.id) }) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Art(card.card.imageUrl, card.card.game)
                        Column(Modifier.weight(1f)) {
                            Title("${groups.sumOf { it.quantity }}× ${card.card.name}")
                            Mono("${card.setCode} · #${card.card.collectorNumber}", TextMuted)
                            Detail(groups.map { "${it.condition.label}, ${it.language.label}" }.distinct().joinToString(" · "), TextMuted)
                        }
                        if (groups.any { it.foil }) FoilBadge(card.card.game)
                        TextButton({ onTakeOut(card, groups) }, enabled = !isBusy) { Text("Take out") }
                    }
                }
            }
        }
        if (editing) {
            BinderDialog(
                binder, isBusy,
                onDismiss = { editing = false },
                onSave = { name, kind -> onSave(name, kind) { editing = false } },
                onDelete = onDelete
            )
        }
    }
}
