package com.banishd.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.horizontalDrag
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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.model.PortfolioRange
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.dateText
import com.banishd.app.data.model.ticksFor
import com.banishd.app.data.model.timeOf
import com.banishd.app.data.remote.Portfolio
import com.banishd.app.data.remote.PortfolioCard
import com.banishd.app.data.remote.PortfolioDay
import com.banishd.app.data.remote.PortfolioMove
import com.banishd.app.data.remote.PriceAlert
import com.banishd.app.data.remote.PriceTarget
import com.banishd.app.ui.components.euros
import com.banishd.app.ui.components.signedEuros
import com.banishd.app.ui.theme.LocalVaultPalette
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.viewmodel.Load
import java.util.Locale
import kotlin.math.abs

/** Green for a gain and red for a loss. */
@Composable
internal fun tone(amount: Double): Color = when {
    amount > 0 -> VaultEmerald
    amount < 0 -> if (LocalVaultPalette.current.isLight) Color(0xFFC81E1E) else Color(0xFFF87171)
    else -> TextMuted
}

/** How the value changed, such as "+€0.78 (2.0%) in the last 7 days". */
@Composable
private fun ChangeText(portfolio: Portfolio, range: PortfolioRange) {
    val change = portfolio.change
    val color = tone(change?.total ?: 0.0)
    Text(
        text = buildAnnotatedString {
            if (change == null) {
                append("Recorded every day from today")
            } else {
                val start = portfolio.history.first().value
                withStyle(SpanStyle(color = color, fontWeight = FontWeight.Medium)) {
                    append(signedEuros(change.total))
                    if (start > 0) append(String.format(Locale.US, " (%.1f%%)", abs(change.total / start) * 100))
                }
                append(" ${range.periodOf(portfolio.history)}")
            }
        },
        style = MaterialTheme.typography.bodyMedium,
        color = TextMuted
    )
}

private fun line(width: Float) = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round)

/** Where each day is in a chart of this [size], by time and value. */
private fun place(history: List<PortfolioDay>, low: Double, high: Double, size: Size): List<Offset> {
    val times = history.map { timeOf(it.day) }
    val span = (times.last() - times.first()).coerceAtLeast(1)
    return history.mapIndexed { i, day ->
        Offset(
            x = size.width * (times[i] - times.first()) / span,
            y = size.height * (1 - (day.value - low) / (high - low)).toFloat()
        )
    }
}

private fun lineOf(points: List<Offset>) = Path().apply {
    points.forEachIndexed { i, (x, y) -> if (i == 0) moveTo(x, y) else lineTo(x, y) }
}

/** What the collection is worth, how that changed, and because of which cards. */
@Composable
fun PortfolioScreen(
    game: TcgGame,
    /** Null when signed out. */
    state: Load<Portfolio>?,
    /** Price changes the user was told about. */
    alerts: List<PriceAlert>,
    onOpenAlert: (PriceAlert) -> Unit,
    /** The prices the user waits for. */
    targets: List<PriceTarget>,
    onOpenTarget: (PriceTarget) -> Unit,
    range: PortfolioRange,
    onSelectRange: (PortfolioRange) -> Unit,
    onOpenCard: (id: String) -> Unit,
    /** Loads the cards that are not among those worth the most. */
    onShowAll: () -> Unit,
    onRetry: () -> Unit,
    onSignIn: () -> Unit,
    bottomContentPadding: Dp
) {
    Column(modifier = Modifier.fillMaxSize()) {
        if (state == null) {
            Message(
                "Sign in to see this",
                "Your account records what your collection is worth every day.",
                action = "Sign in",
                onAction = onSignIn
            )
            return@Column
        }
        var allAlerts by remember(game) { mutableStateOf(false) }
        // While another range loads, the one before stays.
        var last by remember(game) { mutableStateOf<Pair<Portfolio, PortfolioRange>?>(null) }
        val ready = (state as? Load.Ready)?.let { it.value to range }
        if (ready != null) SideEffect { last = ready }
        val kept = last.takeIf { state is Load.Loading }
        Loaded(kept?.let { Load.Ready(it.first) } ?: state, onRetry, "Could not load the value") { portfolio ->
            LazyColumn(
                modifier = Modifier.alpha(if (kept != null) 0.6f else 1f),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = bottomContentPadding)
            ) {
                item(key = "value") {
                    Text("Collection value", style = MaterialTheme.typography.bodyMedium, color = TextMuted)
                    Text(
                        text = euros(portfolio.value),
                        style = MaterialTheme.typography.displayMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = TextPrimary
                    )
                    ChangeText(portfolio, kept?.second ?: range)
                }
                item(key = "range") { RangePills(PortfolioRange.entries, range, onSelectRange) }
                item(key = "chart") {
                    if (portfolio.history.size > 1) {
                        ValueChart(portfolio.history, VaultAccent)
                    } else {
                        Panel {
                            Message(
                                "The chart starts tomorrow",
                                "Your collection's value is recorded once a day from today. Cardmarket does not publish older prices."
                            )
                        }
                    }
                }
                portfolio.change?.let { change ->
                    item(key = "change") {
                        Panel {
                            Column(modifier = Modifier.padding(horizontal = 12.dp)) {
                                Part("Price changes", "On cards you had all along", change.prices)
                                HorizontalDivider(color = SubtleBorder)
                                Part("Cards added or removed", "At today's prices", change.cards)
                            }
                        }
                    }
                }
                item(key = "profit") {
                    Panel {
                        val profit = portfolio.profit
                        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Profit and loss", style = MaterialTheme.typography.bodyMedium, color = TextPrimary, modifier = Modifier.weight(1f))
                                if (profit != null) {
                                    Text(
                                        text = signedEuros(profit.change),
                                        fontFamily = MonoFont,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.Medium,
                                        color = tone(profit.change)
                                    )
                                }
                            }
                            Text(
                                text = if (profit == null) "Open a card you own and add what you paid for it."
                                else "You paid ${euros(profit.paid)} for ${copiesText(profit.copies)}, now worth ${euros(profit.worth)}",
                                style = MaterialTheme.typography.labelMedium,
                                color = TextMuted
                            )
                            portfolio.realised?.let {
                                Text(
                                    text = "${signedEuros(it)} with cards you traded or sold",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = tone(it),
                                    modifier = Modifier.padding(top = 4.dp)
                                )
                            }
                        }
                    }
                }
                if (targets.isNotEmpty()) {
                    item(key = "targets") { SectionTitle("Target prices · ${targets.size}") }
                    items(targets, key = { "target:${it.id}" }) { target -> TargetRow(target) { onOpenTarget(target) } }
                }
                priceAlerts(alerts, allAlerts, onShowAll = { allAlerts = true }, onOpen = onOpenAlert)
                moves("Biggest risers", portfolio.gained, onOpenCard)
                moves("Biggest droppers", portfolio.lost, onOpenCard)
                portfolio.profit?.let { profit ->
                    item(key = "profits") { SectionTitle("Profit and loss · ${profit.cards.size}") }
                    items(profit.cards, key = { "profit:${it.card.id}" }) { (card, copies, paid, worth, change) ->
                        val some = if (copies < card.quantity) " for $copies" else ""
                        ValuedCard(card, "${euros(paid)} → ${euros(worth)}$some", signedEuros(change), tone(change), percentOf(paid, worth)) { onOpenCard(card.id) }
                    }
                }
                if (portfolio.top.isNotEmpty()) {
                    item(key = "top") { SectionTitle("Worth the most · ${portfolio.different}") }
                    items(portfolio.top, key = { "top:${it.card.id}" }) { (card, worth) ->
                        // Foil and other copies have a price each.
                        val each =
                            if (card.foilQuantity in 1 until card.quantity) "${card.foilQuantity} foil"
                            else card.price?.let { "${euros(it.amount)} each" }.orEmpty()
                        val (amount, color) = if (card.price != null) euros(worth) to TextPrimary else "No price" to TextMuted
                        ValuedCard(card, each, amount, color) { onOpenCard(card.id) }
                    }
                }
                if (portfolio.top.size < portfolio.different) {
                    item(key = "all") { ListActionButton("Show all ${portfolio.different}", onShowAll, Modifier.fillMaxWidth()) }
                }
                item(key = "note") {
                    Text(
                        text = buildString {
                            append("Cardmarket trend prices, renewed once a day. Where a set has several rarities of a card, ")
                            append("the cheapest one counts.")
                            when (portfolio.unpriced) {
                                0 -> Unit
                                1 -> append(" 1 copy has no known price and counts as nothing.")
                                else -> append(" ${portfolio.unpriced} copies have no known price and count as nothing.")
                            }
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                        modifier = Modifier.padding(top = 8.dp)
                    )
                }
            }
        }
    }
}

private fun LazyListScope.moves(title: String, moves: List<PortfolioMove>, onOpenCard: (String) -> Unit) {
    if (moves.isEmpty()) return
    item(key = title) { SectionTitle(title) }
    items(moves, key = { "$title:${it.card.id}" }) { (card, from, to, change) ->
        ValuedCard(card, "${euros(from)} → ${euros(to)} each", signedEuros(change), tone(change), percentOf(from, to)) { onOpenCard(card.id) }
    }
}

internal fun percentOf(from: Double, to: Double): String? =
    if (from == 0.0) null else String.format(Locale.US, "%s %.1f%%", if (to > from) "▲" else "▼", abs(to - from) / from * 100)

@Composable
internal fun SectionTitle(text: String) = Text(
    text = text.uppercase(),
    fontFamily = MonoFont,
    style = MaterialTheme.typography.labelMedium,
    fontWeight = FontWeight.SemiBold,
    color = TextMuted,
    modifier = Modifier.padding(top = 10.dp)
)

@Composable
private fun ValuedCard(card: PortfolioCard, each: String, amount: String, color: Color, percent: String? = null, onClick: () -> Unit) {
    Panel(onClick = onClick) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Art(card.imageUrl, card.game)
            Column(modifier = Modifier.weight(1f)) {
                Title(card.name)
                Mono("${card.setCode} · ${copiesText(card.quantity)}", TextMuted)
                if (each.isNotEmpty()) Mono(each, TextMuted)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(amount, fontFamily = MonoFont, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = color)
                if (percent != null) Mono(percent, color)
            }
        }
    }
}

@Composable
private fun Part(name: String, note: String, amount: Double) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(name, style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
            Text(note, style = MaterialTheme.typography.labelMedium, color = TextMuted)
        }
        Text(
            text = signedEuros(amount),
            fontFamily = MonoFont,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
            color = tone(amount)
        )
    }
}

@Composable
internal fun RangePills(ranges: List<PortfolioRange>, selected: PortfolioRange, onSelect: (PortfolioRange) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth().padding(top = 6.dp)) {
        ranges.forEach { range ->
            val isSelected = range == selected
            val shape = RoundedCornerShape(8.dp)
            Surface(
                modifier = Modifier.weight(1f).clip(shape).clickable { onSelect(range) },
                color = if (isSelected) VaultPrimary else VaultSurface,
                shape = shape,
                border = BorderStroke(1.dp, if (isSelected) VaultPrimary else SubtleBorder)
            ) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 8.dp)) {
                    Text(
                        text = range.label,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (isSelected) VaultOnPrimary else TextSecondary
                    )
                }
            }
        }
    }
}

@Composable
internal fun ValueChart(history: List<PortfolioDay>, color: Color) {
    /** The day under the finger. */
    var active by remember(history) { mutableStateOf<Int?>(null) }
    val ticks = remember(history) { ticksFor(history.map { it.value }) }
    val decimals = if (ticks.all { it % 1.0 == 0.0 }) 0 else 2
    val measurer = rememberTextMeasurer()
    val small = MaterialTheme.typography.labelSmall.copy(fontFamily = MonoFont, color = TextMuted)
    val (grid, muted, surface) = Triple(SubtleBorder, TextMuted, VaultSurface)
    val shown = history[active ?: history.lastIndex]
    val summary = "Value by day, from ${euros(history.first().value)} on ${dateText(history.first().day, "d MMMM yyyy")} " +
        "to ${euros(history.last().value)} today"

    Panel {
        Column(modifier = Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = euros(shown.value),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary
                )
                Text(
                    text = if (active == null || active == history.lastIndex) "Today" else dateText(shown.day, "d MMM yyyy"),
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted
                )
            }
            val labels = remember(ticks, small) { ticks.map { measurer.measure(euros(it, decimals), small) } }
            val labelWidth = labels.maxOf { it.size.width }
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 14.dp, bottom = 10.dp)
                    .height(180.dp)
                    .semantics { contentDescription = summary }
                    .pointerInput(history) {
                        fun follow(x: Float) {
                            val plot = Size(size.width - labelWidth - 10.dp.toPx(), size.height.toFloat())
                            active = place(history, ticks.first(), ticks.last(), plot).withIndex().minBy { abs(it.value.x - x) }.index
                        }
                        awaitEachGesture {
                            val down = awaitFirstDown()
                            follow(down.position.x)
                            // Sideways follows the line; up and down still scrolls the page.
                            val drag = awaitHorizontalTouchSlopOrCancellation(down.id) { change, _ -> change.consume() }
                            if (drag != null) horizontalDrag(drag.id) { follow(it.position.x); it.consume() }
                            active = null
                        }
                    }
            ) {
                val plot = Size(size.width - labelWidth - 10.dp.toPx(), size.height)
                val (low, high) = ticks.first() to ticks.last()
                ticks.forEachIndexed { i, tick ->
                    val y = plot.height * (1 - (tick - low) / (high - low)).toFloat()
                    drawLine(grid, Offset(0f, y), Offset(plot.width, y), 1.dp.toPx())
                    val label = labels[i]
                    drawText(label, topLeft = Offset(size.width - label.size.width, y - label.size.height / 2f))
                }
                val points = place(history, low, high, plot)
                val path = lineOf(points)
                val area = Path().apply {
                    addPath(path)
                    lineTo(plot.width, plot.height)
                    lineTo(0f, plot.height)
                    close()
                }
                drawPath(area, color.copy(alpha = 0.1f))
                drawPath(path, color, style = line(2.dp.toPx()))
                val at = points[active ?: points.lastIndex]
                if (active != null) drawLine(muted, Offset(at.x, 0f), Offset(at.x, plot.height), 1.dp.toPx())
                drawCircle(surface, 7.dp.toPx(), at)
                drawCircle(color, 5.dp.toPx(), at)
            }
            Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                Text(dateText(history.first().day, "d MMM"), style = small)
                Text("Today", style = small)
            }
        }
    }
}
