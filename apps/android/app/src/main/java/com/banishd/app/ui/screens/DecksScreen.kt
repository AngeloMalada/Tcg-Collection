package com.banishd.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.model.DeckFilters
import com.banishd.app.data.model.FuzzySearch
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.TradeMatcher
import com.banishd.app.data.model.cardCount
import com.banishd.app.data.remote.Banlist
import com.banishd.app.data.remote.BuiltDeck
import com.banishd.app.data.remote.DeckCard
import com.banishd.app.data.remote.DeckFormat
import com.banishd.app.data.remote.DeckOverview
import com.banishd.app.data.remote.DeckResults
import com.banishd.app.data.remote.DeckSection
import com.banishd.app.data.remote.DeckSettings
import com.banishd.app.data.remote.DeckSummary
import com.banishd.app.data.remote.MagicFormat
import com.banishd.app.data.remote.MetaRanking
import com.banishd.app.ui.components.AnimatedCounterText
import com.banishd.app.ui.components.ChoicePills
import com.banishd.app.ui.components.PickOne
import com.banishd.app.ui.components.QuantityStepButton
import com.banishd.app.ui.components.VaultSearchBar
import com.banishd.app.ui.components.euros
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultGold
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.viewmodel.DeckCardSearch
import com.banishd.app.ui.viewmodel.Load
import com.banishd.app.ui.viewmodel.map

/** The parts of the Decks tab. */
enum class DecksPart(val label: String) { OWN("Your decks"), COMMUNITY("Community"), META("Meta decks") }

/** The decks the user builds, or with [isCommunity] those other people share. */
@Composable
fun DecksScreen(
    game: TcgGame,
    isCommunity: Boolean,
    /** Null when signed out. */
    state: Load<DeckOverview>?,
    isBusy: Boolean,
    onOpen: (id: String) -> Unit,
    onCreate: (settings: DeckSettings, text: String?) -> Unit,
    onRetry: () -> Unit,
    onSignIn: () -> Unit,
    bottomContentPadding: Dp
) {
    if (state == null) {
        Message(
            "Sign in to see this",
            "Build decks, see what you are missing and whether they may be played, and look at those of others.",
            action = "Sign in",
            onAction = onSignIn
        )
        return
    }
    Loaded(state, onRetry) { (own, community, formats) ->
        var query by remember(game, isCommunity) { mutableStateOf("") }
        var isCreating by remember { mutableStateOf(false) }
        val decks = remember(own, community, isCommunity, query) {
            if (isCommunity) FuzzySearch.filter(community, query) { listOf(it.name, it.owner, it.formatName) } else own
        }
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = bottomContentPadding)
        ) {
            if (!isCommunity) {
                item(key = "new") { ListActionButton("New deck", { isCreating = true }, Modifier.fillMaxWidth(), Icons.Default.Add, primary = true) }
                if (own.isEmpty()) {
                    item(key = "none") {
                        Message(
                            "No ${game.displayName} decks yet",
                            "Build one card by card, paste a decklist, or start from one of the meta decks. You see what you are missing and whether it may be played."
                        )
                    }
                }
            } else if (community.isEmpty()) {
                item(key = "none") { Message("No public decks yet", "Decks that people make public show up here. Yours can be the first.") }
            } else {
                item(key = "search") { VaultSearchBar(query, { query = it }, "Search decks, people or formats...") }
                if (decks.isEmpty()) item(key = "none") { Message("No matching decks", "Try a different search.") }
            }
            items(decks, key = { it.id }) { deck ->
                DeckRow(deck, if (isCommunity) "by ${deck.owner}" else if (deck.isPublic) "Public" else "Private") { onOpen(deck.id) }
            }
        }
        if (isCreating) DeckFormSheet(null, formats, isBusy, onSave = onCreate, onDelete = {}, onDismiss = { isCreating = false })
    }
}

@Composable
private fun DeckRow(deck: DeckSummary, detail: String, onClick: () -> Unit) = Panel(onClick = onClick) {
    Row(
        modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Art(deck.imageUrl, deck.game)
        Column(Modifier.weight(1f)) {
            Title(deck.name)
            Detail("${deck.formatName} · ${cardCount(deck.cards)} · $detail", TextMuted)
            if (deck.cards > 0) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LinearProgressIndicator(
                        progress = { deck.owned.toFloat() / deck.cards },
                        modifier = Modifier
                            .weight(1f)
                            .height(3.dp),
                        color = VaultEmerald,
                        trackColor = VaultSurfaceElevated,
                        drawStopIndicator = {}
                    )
                    Mono("Own ${deck.owned}/${deck.cards}", if (deck.owned > 0) VaultEmerald else TextMuted)
                }
            }
        }
    }
}

/** The archetypes that do best in tournaments, or one by one the decks that did. */
@Composable
fun MetaDecksPart(
    game: TcgGame,
    ranking: Load<MetaRanking>,
    /** The formats of Magic there are tournament decks for, and the one [ranking] is of. */
    formats: List<MagicFormat>,
    selectedFormat: String?,
    onSelectFormat: (String) -> Unit,
    filters: DeckFilters,
    onFilter: (DeckFilters) -> Unit,
    banlists: List<Banlist>,
    /** The decks that fit [filters], once they were asked for with [onLoadResults]. */
    results: Load<DeckResults>,
    onLoadResults: (query: String) -> Unit,
    onMoreResults: () -> Unit,
    onOpen: (archetype: String) -> Unit,
    onOpenDeck: (id: String) -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) {
    var query by rememberSaveable(game) { mutableStateOf("") }
    var isByDeck by rememberSaveable { mutableStateOf(false) }
    // The archetypes are searched here, all decks by the server.
    val wanted = if (isByDeck) query.trim() else ""
    val needsResults = isByDeck || filters.isFiltering
    LaunchedEffect(game, selectedFormat, filters, needsResults, wanted) { if (needsResults) onLoadResults(wanted) }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        VaultSearchBar(query, { query = it }, "Search meta decks...")
        if (game == TcgGame.MTG && formats.isNotEmpty()) ChoicePills(formats.map { it.id to it.name }, selectedFormat, { format -> format?.let(onSelectFormat) })
        ChoicePills(listOf(false to "By archetype", true to "All decks"), isByDeck, { isByDeck = it })
        DeckFilterBar(filters, onFilter, if (game == TcgGame.YUGIOH) banlists else emptyList(), isSortable = isByDeck)
        if (isByDeck) {
            DeckResultList(game, results, { onOpenDeck(it.id) }, onMoreResults, { onLoadResults(wanted) }, bottomContentPadding)
        } else {
            val shown = if (filters.isFiltering) results.map { MetaRanking(since = "", it.total, it.archetypes) } else ranking
            MetaRankingList(game, shown, filters.isFiltering, query, onOpen, { if (filters.isFiltering) onLoadResults(wanted) else onRetry() }, bottomContentPadding)
        }
    }
}

private const val MAX_NAME = 80 // the API's limit too

/** Makes a new deck, or changes or deletes one. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DeckFormSheet(
    /** Null for a new one. */
    deck: BuiltDeck?,
    formats: List<DeckFormat>,
    isBusy: Boolean,
    onSave: (settings: DeckSettings, text: String?) -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit
) {
    var name by rememberSaveable { mutableStateOf(deck?.name.orEmpty()) }
    var format by rememberSaveable { mutableStateOf(deck?.format ?: formats.firstOrNull()?.id ?: DeckFormat.CASUAL) }
    var isPublic by rememberSaveable { mutableStateOf(deck?.isPublic ?: false) }
    var text by rememberSaveable { mutableStateOf("") }
    var isDeleting by remember { mutableStateOf(false) }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 20.dp, end = 20.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(if (deck == null) "New deck" else "Edit deck", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            OutlinedTextField(name, { name = it.take(MAX_NAME) }, label = { Text("Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            PickOne("Format", formats.map { it.id to it.name }, { format = it }, value = formats.find { it.id == format }?.name ?: format)
            Hint("Its rules and banned cards are checked. Casual has none.")
            if (deck == null) {
                OutlinedTextField(
                    value = text,
                    onValueChange = { text = it },
                    label = { Text("Decklist, if you have one") },
                    placeholder = { Text("3 Card name\n1 Another card") },
                    minLines = 4,
                    maxLines = 8,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            Panel {
                SettingsToggleRow("Public", "Everyone can see it under Community, and with its link. You can change this at any time.", isPublic) { isPublic = it }
            }
            val isReady = name.isNotBlank() && !isBusy
            ListActionButton(
                label = if (isBusy) "Saving…" else if (deck == null) "Create deck" else "Save",
                onClick = { onSave(DeckSettings(name.trim(), format, isPublic), text.trim().ifEmpty { null }) },
                modifier = Modifier.fillMaxWidth(),
                enabled = isReady,
                primary = isReady
            )
            if (deck != null) {
                TextButton({ isDeleting = true }, Modifier.fillMaxWidth()) { Text("Delete deck…", color = MaterialTheme.colorScheme.error) }
            }
        }
    }
    if (isDeleting) {
        AlertDialog(
            onDismissRequest = { isDeleting = false },
            containerColor = VaultSurface,
            title = { Text("Delete ${deck?.name}?") },
            text = { Text("Your collection stays as it is.") },
            confirmButton = { TextButton(onDelete, enabled = !isBusy) { Text("Delete deck", color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton({ isDeleting = false }) { Text("Keep it") } }
        )
    }
}

/** A deck somebody built: its owner changes it, others look at it or make it theirs. */
@Composable
fun BuiltDeckScreen(
    state: Load<BuiltDeck>,
    search: DeckCardSearch,
    /** The user's copies of any version, by [TradeMatcher.normalizeName]. */
    ownedByName: Map<String, Int>,
    isBusy: Boolean,
    onBack: () -> Unit,
    onSearch: (String) -> Unit,
    /** Without a section, a card goes where it belongs. */
    onChangeCard: (section: DeckSection?, name: String, delta: Int) -> Unit,
    onMoveCard: (DeckCard, to: DeckSection) -> Unit,
    onOpenCard: (name: String) -> Unit,
    onWantMissing: (BuiltDeck) -> Unit,
    onShareLink: (BuiltDeck) -> Unit,
    onShareText: (BuiltDeck) -> Unit,
    onSave: (settings: DeckSettings, onDone: () -> Unit) -> Unit,
    onDelete: () -> Unit,
    onCopy: (BuiltDeck) -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) = Column(Modifier.fillMaxSize()) {
    val opened = (state as? Load.Ready)?.value
    Header(
        title = opened?.name ?: "Deck",
        subtitle = opened?.let { "${it.formatName} · ${cardCount(it.total)} · ${if (!it.mine) "by ${it.owner}" else if (it.isPublic) "Public" else "Private"}" },
        color = TextMuted,
        onBack = onBack
    )
    LinearProgressIndicator(
        progress = { opened?.let { it.owned.toFloat() / it.total.coerceAtLeast(1) } ?: 0f },
        modifier = Modifier
            .fillMaxWidth()
            .height(2.dp),
        color = VaultEmerald,
        trackColor = SubtleBorder,
        drawStopIndicator = {}
    )
    Loaded(state, onRetry, failure = "Could not load the deck") { deck ->
        var isAdding by remember { mutableStateOf(false) }
        var isEditing by remember { mutableStateOf(false) }
        var onlyMissing by remember { mutableStateOf(false) }
        val flawed = remember(deck.problems) { deck.problems.orEmpty().flatMap { it.cards }.toSet() }
        val (total, owned) = deck.total to deck.owned
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = bottomContentPadding)
        ) {
            item(key = "actions") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (deck.mine) {
                        ListActionButton("Add cards", { isAdding = true }, Modifier.weight(1f), primary = true)
                    } else {
                        ListActionButton("Build it", { onCopy(deck) }, Modifier.weight(1f), enabled = !isBusy, primary = true)
                    }
                    ShareButton(Modifier.weight(1f), { onShareLink(deck) }, { onShareText(deck) })
                    if (deck.mine) ListActionButton("Edit", { isEditing = true }, Modifier.weight(1f))
                }
            }
            if (total == 0) {
                item(key = "none") {
                    Message(
                        "This deck is empty",
                        if (deck.mine) "Use Add cards to search for any card. Copies of any version count as owned." else "There are no cards in it yet."
                    )
                }
                return@LazyColumn
            }
            if (deck.format != DeckFormat.CASUAL) item(key = "rules") { Rules(deck) }
            item(key = "missing") {
                Panel {
                    Column(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = if (owned >= total) "You own every card" else "Missing ${cardCount(total - owned)}",
                            style = MaterialTheme.typography.titleMedium,
                            color = TextPrimary
                        )
                        val toComplete = if (owned < total && deck.missingPrice > 0) "About ${euros(deck.missingPrice)} to complete. " else ""
                        Hint(toComplete + if (deck.price > 0) "The deck costs about ${euros(deck.price)}." else "Prices are not known right now.")
                        if (owned < total) {
                            ListActionButton("Put them on a want list", { onWantMissing(deck) }, Modifier.fillMaxWidth())
                            ChoicePills(listOf(false to "All cards", true to "Only missing"), onlyMissing, { onlyMissing = it })
                        }
                    }
                }
            }
            for (section in deck.sections) {
                val shown = deck.cards.filter { it.section == section && (!onlyMissing || owned >= total || it.owned < it.quantity) }
                if (shown.isEmpty()) continue
                item(key = section) { SectionTitle("${section.label} · ${shown.sumOf { it.quantity }}") }
                items(shown, key = { "$section|${it.name}" }) { card ->
                    BuiltDeckCard(deck, card, card.name in flawed, onOpenCard, onChangeCard, onMoveCard)
                }
            }
        }
        if (isAdding) {
            AddToDeckSheet(deck, search, ownedByName, onSearch, onAdd = { section, name -> onChangeCard(section, name, 1) }) {
                isAdding = false
                onSearch("")
            }
        }
        if (isEditing) {
            DeckFormSheet(
                deck, deck.formats, isBusy,
                onSave = { settings, _ -> onSave(settings) { isEditing = false } },
                onDelete = onDelete,
                onDismiss = { isEditing = false }
            )
        }
    }
}

@Composable
private fun ShareButton(modifier: Modifier, onShareLink: () -> Unit, onShareText: () -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    Box(modifier) {
        ListActionButton("Share", { isOpen = true }, Modifier.fillMaxWidth())
        DropdownMenu(isOpen, { isOpen = false }) {
            for ((label, onShare) in listOf("Share link" to onShareLink, "Share as text" to onShareText)) {
                DropdownMenuItem(
                    text = { Text(label) },
                    onClick = {
                        isOpen = false
                        onShare()
                    }
                )
            }
        }
    }
}

/** Whether the deck may be played in its format, and what is in the way. */
@Composable
private fun Rules(deck: BuiltDeck) = Panel {
    Column(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        val problems = deck.problems
        if (problems == null) {
            Hint("The rules of ${deck.formatName} could not be checked right now.")
        } else if (problems.isEmpty()) {
            Text("Legal in ${deck.formatName}", style = MaterialTheme.typography.titleMedium, color = VaultEmerald)
        } else {
            Text("Not legal in ${deck.formatName} yet", style = MaterialTheme.typography.titleMedium, color = VaultGold)
            for ((text, cards) in problems) {
                Text(
                    text = if (cards.isEmpty()) text else "$text: ${cards.joinToString()}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextPrimary
                )
            }
        }
    }
}

@Composable
private fun BuiltDeckCard(
    deck: BuiltDeck,
    card: DeckCard,
    isFlawed: Boolean,
    onOpen: (name: String) -> Unit,
    onChange: (DeckSection?, String, Int) -> Unit,
    onMove: (DeckCard, DeckSection) -> Unit
) = Panel(onClick = { onOpen(card.name) }) {
    Row(
        modifier = Modifier.padding(start = 10.dp, end = if (deck.mine) 2.dp else 10.dp, top = 9.dp, bottom = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Art(card.imageUrl, deck.game)
        Column(Modifier.weight(1f)) {
            Title(if (deck.mine) card.name else "${card.quantity}× ${card.name}")
            Detail(card.cardType, TextMuted)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                card.price?.let { Mono(euros(it.amount), TextPrimary) }
                val owned = minOf(card.owned, card.quantity)
                Mono("Own $owned/${card.quantity}", if (owned == card.quantity) VaultEmerald else TextMuted)
                if (isFlawed) Mono("Not allowed", VaultGold)
            }
        }
        if (!deck.mine) return@Row
        QuantityStepButton(Icons.Default.Remove, "One ${card.name} less", { onChange(card.section, card.name, -1) })
        AnimatedCounterText(count = card.quantity, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
        QuantityStepButton(Icons.Default.Add, "One ${card.name} more", { onChange(card.section, card.name, 1) }, isPrimary = true)
        var isOpen by remember { mutableStateOf(false) }
        Box {
            IconButton({ isOpen = true }) { Icon(Icons.Default.MoreVert, "Move or remove ${card.name}", tint = TextMuted) }
            DropdownMenu(isOpen, { isOpen = false }) {
                for (section in deck.sections - card.section) {
                    DropdownMenuItem(
                        text = { Text("Move to ${section.label.lowercase()}") },
                        onClick = {
                            isOpen = false
                            onMove(card, section)
                        }
                    )
                }
                DropdownMenuItem(
                    text = { Text("Remove from deck") },
                    onClick = {
                        isOpen = false
                        onChange(card.section, card.name, -card.quantity)
                    }
                )
            }
        }
    }
}

/** Looks cards up by name and puts them in the deck. Stays open, as a deck needs many. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddToDeckSheet(
    deck: BuiltDeck,
    search: DeckCardSearch,
    ownedByName: Map<String, Int>,
    onSearch: (String) -> Unit,
    onAdd: (section: DeckSection?, name: String) -> Unit,
    onDismiss: () -> Unit
) {
    /** Null for the main or extra deck, whichever a card belongs in. */
    var section by remember { mutableStateOf<DeckSection?>(null) }
    /** What was added and is not in [deck] yet, as the server has to say where it belongs. */
    var added by remember(deck) { mutableStateOf<Map<String, Int>>(emptyMap()) }
    LaunchedEffect(Unit) { onSearch("") }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Add to ${deck.name}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            VaultSearchBar(search.query, onSearch, "Card name...")
            val others = deck.sections.filter { it == DeckSection.SIDE || it == DeckSection.COMMANDER }
            ChoicePills(
                options = listOf<Pair<DeckSection?, String>>(null to if (deck.game == TcgGame.YUGIOH) "Main or extra" else "Main deck") +
                    others.map { it to it.label },
                selected = section,
                onSelect = { section = it }
            )
            val (_, found, isSearching, offline) = search.result
            when {
                search.query.trim().length < 2 -> SheetNote("Type at least two letters.")
                isSearching && found.isEmpty() -> SheetLoading("Searching...")
                found.isEmpty() -> SheetNote(
                    if (offline) "Search is not available right now. Check your connection." else "No cards match “${search.query.trim()}”."
                )
                else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp), contentPadding = PaddingValues(bottom = 28.dp)) {
                    items(found, key = { it.name }) { card ->
                        val inside = deck.cards.filter { it.name == card.name }.sumOf { it.quantity } + (added[card.name] ?: 0)
                        Panel {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Art(card.imageUrl, deck.game)
                                Column(Modifier.weight(1f)) {
                                    Title(card.name)
                                    val owned = ownedByName[TradeMatcher.normalizeName(card.name)] ?: 0
                                    Detail(if (owned > 0) "Own $owned · ${card.cardType}" else card.cardType, TextMuted)
                                }
                                if (inside > 0) Mono("$inside", VaultEmerald)
                                QuantityStepButton(Icons.Default.Add, "Add ${card.name}", {
                                    // With a section it is in the deck at once, if the deck has some already.
                                    if (section == null || deck.cards.none { it.section == section && it.name == card.name }) {
                                        added = added + (card.name to (added[card.name] ?: 0) + 1)
                                    }
                                    onAdd(section, card.name)
                                }, isPrimary = true, sizeDp = 32)
                            }
                        }
                    }
                }
            }
        }
    }
}
