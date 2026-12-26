package com.banishd.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.banishd.app.data.model.DeckFilters
import com.banishd.app.data.model.DeckSort
import com.banishd.app.data.model.FuzzySearch
import com.banishd.app.data.model.OwnedMetaCard
import com.banishd.app.data.model.OwnedMetaDeck
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.archetypeName
import com.banishd.app.data.model.gameOfMeta
import com.banishd.app.data.model.periodName
import com.banishd.app.data.remote.Banlist
import com.banishd.app.data.remote.DeckResults
import com.banishd.app.data.remote.DeckSection
import com.banishd.app.data.remote.MetaArchetype
import com.banishd.app.data.remote.MetaDeckSummary
import com.banishd.app.data.remote.MetaRanking
import com.banishd.app.ui.components.GameBadge
import com.banishd.app.ui.components.PickOne
import com.banishd.app.ui.components.SortMenu
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultGold
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.viewmodel.Load
import java.text.SimpleDateFormat
import java.util.Locale

/** Where the results come from. Both want to be named wherever they are shown. */
private class Site(val name: String, val url: String, val tournaments: String)

private fun siteOf(game: TcgGame) = when (game) {
    TcgGame.YUGIOH -> Site("YGOPRODeck", "https://ygoprodeck.com/tournaments/top-archetypes/", "TCG tournaments")
    TcgGame.MTG -> Site("TopDeck.gg", "https://topdeck.gg", "tournaments of 16 players or more")
}

/** The archetypes with the most top places in tournaments, or when [isFiltered] with the most decks that fit. */
@Composable
fun MetaRankingList(
    game: TcgGame,
    ranking: Load<MetaRanking>,
    isFiltered: Boolean,
    query: String,
    onOpen: (archetype: String) -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) = Loaded(ranking, onRetry) { found ->
    val shown = remember(found, query) {
        val ranked = found.archetypes.withIndex().toList()
        if (query.isBlank()) ranked
        else FuzzySearch.filter(ranked, query.trim()) { listOf(it.value.name) }.sortedBy { it.index }
    }
    LazyColumn(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(bottom = bottomContentPadding)
    ) {
        item(key = "credit") {
            val since = remember(found.since) { longDate(found.since)?.let { " since $it" }.orEmpty() }
            val site = siteOf(game)
            if (isFiltered) Source("Published decklists from ${site.tournaments}, by ", site, site.url, ".")
            else Source("Most top places in ${site.tournaments}$since. Results from ", site, site.url, ".")
        }
        if (shown.isEmpty()) {
            item(key = "none") { Message("No matching decks", "Try a different search.") }
        }
        items(shown, key = { it.value.name }) { (index, archetype) ->
            ArchetypeCard(game, index + 1, archetype, found.total, Modifier.animateItem(fadeInSpec = null, fadeOutSpec = null)) {
                onOpen(archetype.name)
            }
        }
    }
}

@Composable
private fun ArchetypeCard(game: TcgGame, rank: Int, archetype: MetaArchetype, total: Int, modifier: Modifier, onClick: () -> Unit) {
    val share = archetype.decks.toFloat() / total.coerceAtLeast(1)
    Panel(modifier, onClick) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Mono("$rank", TextMuted, Modifier.width(22.dp), textAlign = TextAlign.Center)
            Art(archetype.imageUrl, game)
            Column(modifier = Modifier.weight(1f)) {
                Title(archetype.name)
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    LinearProgressIndicator(
                        progress = { share },
                        modifier = Modifier
                            .weight(1f)
                            .height(3.dp),
                        color = VaultEmerald,
                        trackColor = VaultSurfaceElevated,
                        drawStopIndicator = {}
                    )
                    Mono(String.format(Locale.US, "%.1f%%", share * 100), TextPrimary)
                    Mono("${archetype.decks} tops", TextMuted)
                }
            }
        }
    }
}

/** Which tournament decks to show, and if [isSortable] in what order. */
@Composable
fun DeckFilterBar(
    filters: DeckFilters,
    onChange: (DeckFilters) -> Unit,
    /** None for Magic, whose decks are always the recent ones. */
    banlists: List<Banlist>,
    isSortable: Boolean,
    modifier: Modifier = Modifier
) {
    val banlist = banlists.find { it.since == filters.banlist }
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier
                .weight(1f)
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            FilterMenu("Place", DeckFilters.TOPS, filters.top) { onChange(filters.copy(top = it)) }
            // What a banlist that is over had last week is not worth asking.
            if (banlist?.until == null) FilterMenu("Time", DeckFilters.TIMES, filters.days) { onChange(filters.copy(days = it)) }
            if (banlists.isNotEmpty()) {
                FilterMenu("Banlist", listOf(null to "Current format") + banlists.map { it to periodName(it) }, banlist) {
                    onChange(filters.withBanlist(it))
                }
            }
        }
        if (isSortable) SortMenu(DeckSort.entries, filters.sort, { onChange(filters.copy(sort = it)) }, Modifier.height(32.dp))
    }
}

/** One choice of a few, named after what is chosen unless that is everything (null). */
@Composable
private fun <T : Any> FilterMenu(label: String, options: List<Pair<T?, String>>, value: T?, onSelect: (T?) -> Unit) {
    val chosen = options.find { it.first == value }?.takeIf { value != null }?.second
    PickOne(chosen ?: label, options, onSelect, isOn = chosen != null)
}

/** The decks of [found], and more of them when the user gets to the end. */
private fun LazyListScope.deckResults(found: DeckResults, isNamed: Boolean, onOpen: (MetaDeckSummary) -> Unit, onMore: () -> Unit) {
    if (found.decks.isEmpty()) {
        item(key = "none") { Message("No matching decks", "No player with a published decklist fits. Try other filters.") }
    }
    items(found.decks.distinctBy { it.archetype to it.id }, key = { "${it.archetype}|${it.id}" }) { deck -> DeckResult(deck, isNamed) { onOpen(deck) } }
    if (found.decks.size < found.matching) {
        item(key = "more") {
            LaunchedEffect(found.decks.size) { onMore() }
            Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(Modifier.size(24.dp), color = VaultAccent, strokeWidth = 2.dp)
            }
        }
    }
}

@Composable
private fun DeckResult(deck: MetaDeckSummary, isNamed: Boolean, onClick: () -> Unit) = Panel(onClick = onClick) {
    Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 11.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Title(deck.name, Modifier.weight(1f))
            Text(
                text = deck.placement,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = if (deck.placement == "Winner") VaultGold else TextSecondary
            )
        }
        Spacer(modifier = Modifier.height(3.dp))
        Detail(joined(deck.tournament, deck.players?.let { "$it players" }), TextSecondary)
        Detail(joined(deck.archetypeName.takeIf { isNamed && it != deck.name }, deck.player, deck.played), TextMuted)
    }
}

/** All tournament decks that fit the filters. */
@Composable
fun DeckResultList(
    game: TcgGame,
    results: Load<DeckResults>,
    onOpen: (MetaDeckSummary) -> Unit,
    onMore: () -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) = Loaded(results, onRetry) { found ->
    LazyColumn(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(bottom = bottomContentPadding)
    ) {
        item(key = "credit") {
            val site = siteOf(game)
            Source("Published decklists from ${site.tournaments}, by ", site, site.url, ".")
        }
        deckResults(found, isNamed = true, onOpen, onMore)
    }
}

/** The tournament decks of an archetype. */
@Composable
fun ArchetypeScreen(
    archetype: String,
    results: Load<DeckResults>,
    filters: DeckFilters,
    onFilter: (DeckFilters) -> Unit,
    banlists: List<Banlist>,
    onBack: () -> Unit,
    onOpen: (MetaDeckSummary) -> Unit,
    onMore: () -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) {
    val game = gameOfMeta(archetype)
    Column(modifier = Modifier.fillMaxSize()) {
        Header(archetypeName(archetype), (results as? Load.Ready)?.let { "${it.value.matching} tournament decklists" }, TextMuted, onBack)
        HorizontalDivider(color = SubtleBorder)
        DeckFilterBar(
            filters, onFilter, if (game == TcgGame.YUGIOH) banlists else emptyList(), isSortable = true,
            Modifier.padding(start = 16.dp, end = 16.dp, top = 10.dp)
        )
        Loaded(results, onRetry) { found ->
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 10.dp, bottom = bottomContentPadding)
            ) {
                deckResults(found, isNamed = false, onOpen, onMore)
                item(key = "credit") {
                    val site = siteOf(game)
                    Source("Decklists from ", site, site.url, ".")
                }
            }
        }
    }
}

/** One tournament deck next to what the user owns. */
@Composable
fun MetaDeckScreen(
    state: Load<OwnedMetaDeck>,
    onBack: () -> Unit,
    /** Makes it a deck of the user's own. */
    onBuild: (OwnedMetaDeck) -> Unit,
    isBuilding: Boolean,
    onCreateList: (OwnedMetaDeck) -> Unit,
    onOpenCard: (name: String) -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) {
    val opened = (state as? Load.Ready)?.value
    Column(modifier = Modifier.fillMaxSize()) {
        Header(
            title = opened?.deck?.name ?: "Deck",
            subtitle = opened?.let { "You own ${it.owned} of ${it.total} cards" },
            color = if (opened != null && opened.owned > 0) VaultEmerald else TextMuted,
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
        Loaded(state, onRetry) { found -> DeckCards(found, { onBuild(found) }, isBuilding, { onCreateList(found) }, onOpenCard, bottomContentPadding) }
    }
}

@Composable
private fun DeckCards(
    found: OwnedMetaDeck,
    onBuild: () -> Unit,
    isBuilding: Boolean,
    onCreateList: () -> Unit,
    onOpenCard: (name: String) -> Unit,
    bottomContentPadding: Dp
) {
    val deck = found.deck
    val sections = remember(found) { found.cards.groupBy { it.card.section } }
    LazyColumn(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = bottomContentPadding)
    ) {
        item(key = "about") {
            Column {
                Title(deck.tournament)
                Detail(joined(deck.placement, deck.players?.let { "$it players" }, deck.player), TextSecondary)
                Source("From ", siteOf(found.game), deck.url, ". Copies of any version count as owned.")
                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ListActionButton("Build it", onBuild, Modifier.weight(1f), enabled = !isBuilding, primary = true)
                    ListActionButton("Create list", onCreateList, Modifier.weight(1f), Icons.Default.Add)
                }
            }
        }
        for (section in DeckSection.entries) {
            val cards = sections[section] ?: continue
            item(key = section) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Mono(section.label.uppercase(), VaultAccent)
                    Mono("${cards.sumOf { it.card.quantity }}", VaultAccent)
                }
            }
            items(cards, key = { "$section|${it.card.name}" }) { item ->
                DeckCardRow(found.game, item) { onOpenCard(item.card.name) }
            }
        }
    }
}

@Composable
private fun DeckCardRow(game: TcgGame, item: OwnedMetaCard, onClick: () -> Unit) {
    val (card, owned) = item
    Panel(onClick = onClick) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Art(card.imageUrl, game)
            Column(modifier = Modifier.weight(1f)) {
                Title("${card.quantity}× ${card.name}")
                Detail(card.cardType, TextMuted)
            }
            val color = if (owned > 0) VaultEmerald else TextMuted
            Row(
                modifier = Modifier.semantics(mergeDescendants = true) {
                    contentDescription = "$owned of ${card.quantity} owned"
                },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                if (owned == card.quantity) {
                    Icon(Icons.Default.Check, contentDescription = null, tint = color, modifier = Modifier.size(14.dp))
                }
                Mono("$owned/${card.quantity}", color)
            }
        }
    }
}

// --- Building blocks ---

/** Shows [state] while it is not there yet or could not be loaded, and [content] once it is. */
@Composable
internal fun <T> Loaded(
    state: Load<T>,
    onRetry: () -> Unit,
    failure: String = "Could not load the decks",
    content: @Composable (T) -> Unit
) {
    when (state) {
        is Load.Ready -> content(state.value)
        is Load.Failed -> Message(failure, state.message, onAction = onRetry)
        Load.Loading -> Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 80.dp),
            contentAlignment = Alignment.Center
        ) {
            CircularProgressIndicator(color = VaultAccent, strokeWidth = 2.dp)
        }
    }
}

@Composable
internal fun Message(title: String, text: String, action: String = "Try again", onAction: (() -> Unit)? = null) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 24.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
        Text(text, style = MaterialTheme.typography.bodyMedium, color = TextMuted, textAlign = TextAlign.Center)
        if (onAction != null) TextButton(onClick = onAction) { Text(action) }
    }
}

@Composable
internal fun Header(title: String, subtitle: String?, color: Color, onBack: () -> Unit, action: @Composable () -> Unit = {}) {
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
            Mono(subtitle.orEmpty(), color)
        }
        action()
    }
}

@Composable
internal fun Panel(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .let { if (onClick != null) it.clickable(onClick = onClick) else it },
        color = VaultSurface,
        shape = shape,
        border = BorderStroke(1.dp, SubtleBorder),
        content = content
    )
}

/** A small picture of a card, in the shape of the cards of its [game] so that nothing is cut off. */
@Composable
internal fun Art(imageUrl: String?, game: TcgGame = TcgGame.YUGIOH, description: String? = null, width: Dp = 42.dp) {
    Box(
        modifier = Modifier
            .width(width)
            .aspectRatio(game.cardRatio)
            .clip(RoundedCornerShape(5.dp))
            .background(VaultSurfaceElevated),
        contentAlignment = Alignment.Center
    ) {
        if (imageUrl.isNullOrBlank()) GameBadge(game)
        else AsyncImage(imageUrl, contentDescription = description, Modifier.matchParentSize(), contentScale = ContentScale.Crop)
    }
}

@Composable
internal fun Title(text: String, modifier: Modifier = Modifier) = Text(
    text = text,
    modifier = modifier,
    style = MaterialTheme.typography.titleMedium,
    fontWeight = FontWeight.Medium,
    color = TextPrimary,
    maxLines = 1,
    overflow = TextOverflow.Ellipsis
)

@Composable
internal fun Detail(text: String, color: Color) = Text(
    text = text,
    style = MaterialTheme.typography.bodyMedium,
    color = color,
    maxLines = 1,
    overflow = TextOverflow.Ellipsis
)

@Composable
internal fun Mono(
    text: String,
    color: Color,
    modifier: Modifier = Modifier,
    textAlign: TextAlign? = null
) = Text(
    text = text,
    modifier = modifier,
    fontFamily = MonoFont,
    style = MaterialTheme.typography.labelMedium,
    color = color,
    textAlign = textAlign,
    maxLines = 1
)

/** Says where the decks come from, with a link to it. */
@Composable
private fun Source(before: String, site: Site, url: String, after: String) {
    val link = TextLinkStyles(SpanStyle(color = TextPrimary, textDecoration = TextDecoration.Underline))
    Text(
        text = buildAnnotatedString {
            append(before)
            withLink(LinkAnnotation.Url(url, link)) { append(site.name) }
            append(after)
        },
        style = MaterialTheme.typography.bodyMedium,
        color = TextMuted
    )
}

private fun joined(vararg parts: String?) = parts.filterNot { it.isNullOrBlank() }.joinToString(" · ")

/** "2026-12-04" as "4 December 2026", or null for anything else. */
private fun longDate(iso: String): String? = runCatching {
    SimpleDateFormat("d MMMM yyyy", Locale.UK).format(SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(iso)!!)
}.getOrNull()
