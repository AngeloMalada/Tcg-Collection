package com.sidedecked.app.ui.screens

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.sidedecked.app.data.model.PortfolioRange
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.model.dateText
import com.sidedecked.app.data.remote.AlertPercentages
import com.sidedecked.app.data.remote.CardPriceHistory
import com.sidedecked.app.data.remote.CardPurchases
import com.sidedecked.app.data.remote.PriceAlert
import com.sidedecked.app.data.remote.PriceAlerts
import com.sidedecked.app.ui.components.euros
import com.sidedecked.app.ui.components.gameAccentColor
import com.sidedecked.app.ui.components.signedEuros
import com.sidedecked.app.ui.theme.MonoFont
import com.sidedecked.app.ui.theme.SubtleBorder
import com.sidedecked.app.ui.theme.TextMuted
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.viewmodel.Load

/** In a card's details: what it costs, and cost before. */
@Composable
fun CardPriceSection(game: TcgGame, state: Load<CardPriceHistory>) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        HorizontalDivider(color = SubtleBorder)
        val prices = when (state) {
            Load.Loading -> return@Column Note("Loading prices…")
            is Load.Failed -> return@Column Note("The price could not be loaded.")
            is Load.Ready -> state.value
        }
        val price = prices.price ?: return@Column Note("Cardmarket has no price for this card.")
        var range by remember { mutableStateOf(PortfolioRange.QUARTER) }
        val history = range.days?.let { prices.history.takeLast(it + 1) } ?: prices.history
        val (first, last) = history.first() to history.last()
        Column {
            Text(if (price.from) "Price from" else "Price", style = MaterialTheme.typography.bodyMedium, color = TextMuted)
            Text(euros(price.amount), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold, color = TextPrimary)
            if (history.size > 1) {
                val color = tone(last.value - first.value)
                Text(
                    buildAnnotatedString {
                        withStyle(SpanStyle(color = color, fontWeight = FontWeight.Medium)) {
                            append(if (last.value == first.value) "No change" else percentOf(first.value, last.value).orEmpty())
                        }
                        append(" ${range.periodOf(history)}")
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted
                )
            }
            val averages = listOfNotNull(prices.week?.let { "${euros(it)} in 7 days" }, prices.month?.let { "${euros(it)} in 30 days" })
            if (averages.isNotEmpty()) Note("Sold on average for ${averages.joinToString()}")
        }
        if (prices.history.size > 31) RangePills(PortfolioRange.entries - PortfolioRange.WEEK, range) { range = it }
        if (history.size > 1) ValueChart(history, gameAccentColor(game))
        else Note("The chart starts tomorrow: this card's price is recorded daily from today.")
    }
}

/** In a card's details: what the user paid for it, and gained or lost with it. */
@Composable
fun CardPurchasesSection(state: Load<CardPurchases>, owned: Int, onAdd: (copies: Int, price: Double) -> Unit, onRemove: (id: Int) -> Unit) {
    val found = when (state) {
        Load.Loading -> return
        is Load.Failed -> return Note("What you paid could not be loaded.")
        is Load.Ready -> state.value
    }
    if (owned == 0 && found.purchases.isEmpty()) return
    var adding by remember { mutableStateOf(false) }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "What you paid",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                color = TextPrimary,
                modifier = Modifier.weight(1f)
            )
            if (!adding) TextButton({ adding = true }) { Text("Add") }
        }
        found.profit?.let { profit ->
            val percent = percentOf(profit.paid, profit.worth)?.let { " ($it)" }.orEmpty()
            Text(signedEuros(profit.change) + percent, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = tone(profit.change))
            Note("On ${copiesText(profit.copies)}: paid ${euros(profit.paid)}, now ${euros(profit.worth)}")
        }
        found.purchases.forEach { (id, copies, price) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "$copies × ${euros(price)}",
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextPrimary,
                    modifier = Modifier.weight(1f)
                )
                IconButton({ onRemove(id) }) {
                    Icon(Icons.Default.Close, "Remove $copies for ${euros(price)} each", tint = TextMuted, modifier = Modifier.size(18.dp))
                }
            }
        }
        if (adding) {
            NewPurchase((owned - found.purchases.sumOf { it.copies }).coerceAtLeast(1), onCancel = { adding = false }) { copies, price ->
                adding = false
                onAdd(copies, price)
            }
        } else if (found.purchases.isEmpty()) {
            Note("Add what this card cost you to see your profit or loss.")
        }
    }
}

internal fun copiesText(copies: Int) = "$copies ${if (copies == 1) "copy" else "copies"}"

/** An amount as people type it, with a comma or a point; null if it is none. */
internal fun parsePrice(typed: String): Double? =
    typed.trim().replace(',', '.').takeIf { Regex("""\d{1,7}(\.\d{0,2})?|\.\d{1,2}""").matches(it) }?.toDouble()?.takeIf { it <= 1_000_000 }

@Composable
private fun NewPurchase(suggested: Int, onCancel: () -> Unit, onSave: (copies: Int, price: Double) -> Unit) {
    var copies by remember { mutableStateOf("$suggested") }
    var price by remember { mutableStateOf("") }
    val count = copies.toIntOrNull()?.takeIf { it in 1..100_000 }
    val amount = parsePrice(price)
    val save = { if (count != null && amount != null) onSave(count, amount) }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
        OutlinedTextField(
            value = copies,
            onValueChange = { typed -> copies = typed.filter { it.isDigit() }.take(6) },
            label = { Text("Copies") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
            modifier = Modifier.weight(1f)
        )
        OutlinedTextField(
            value = price,
            onValueChange = { price = it.take(12) },
            label = { Text("Price of one") },
            prefix = { Text("€") },
            singleLine = true,
            isError = price.isNotEmpty() && amount == null,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions { save() },
            modifier = Modifier.weight(1.4f)
        )
    }
    Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
        TextButton(onCancel) { Text("Cancel") }
        TextButton(save, enabled = count != null && amount != null) { Text("Save") }
    }
}

@Composable
private fun Note(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = TextMuted)

private const val ALERTS_SHOWN = 4

/** The price changes the user was told about lately. */
internal fun LazyListScope.priceAlerts(alerts: List<PriceAlert>, showAll: Boolean, onShowAll: () -> Unit, onOpen: (PriceAlert) -> Unit) {
    if (alerts.isEmpty()) return
    item(key = "alerts") { SectionTitle("Price alerts") }
    items(if (showAll) alerts else alerts.take(ALERTS_SHOWN), key = { "alert:${it.id}" }) { alert ->
        Panel(onClick = { onOpen(alert) }) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Art(alert.card?.imageUrl, alert.game)
                Column(modifier = Modifier.weight(1f)) {
                    Title(alert.cardName)
                    val where = if (alert.source == "WANTS") "Wanted" else "In collection"
                    val version = alert.card?.let { it.setCode ?: it.collectorNumber } ?: "Any version"
                    Mono("${dateText(alert.day, "d MMM")} · $where · $version${if (alert.foil) " · Foil" else ""}", TextMuted)
                    Mono("${euros(alert.from)} → ${euros(alert.to)}", TextMuted)
                }
                Text(
                    text = percentOf(alert.from, alert.to).orEmpty(),
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    color = tone(alert.to - alert.from)
                )
            }
        }
    }
    if (!showAll && alerts.size > ALERTS_SHOWN) {
        item(key = "alerts:all") { TextButton(onShowAll) { Text("Show all ${alerts.size}") } }
    }
}

private const val DEFAULT_PERCENT = 10

/** On the Settings screen: which price changes to tell about, and whether to do so on this device. */
@Composable
fun AlertSettings(
    /** Null when signed out. */
    state: Load<PriceAlerts>?,
    notifies: Boolean,
    onChange: (AlertPercentages) -> Unit,
    onNotify: (Boolean) -> Unit,
    onRefused: () -> Unit,
    onRetry: () -> Unit,
    onSignIn: () -> Unit
) {
    val notify = askingPermission(onNotify, onRefused)

    Column(Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
        Note(
            "Get a notification when a card becomes cheaper or dearer by your percentage. Prices are renewed once a day. " +
                "A change of less than €0.50 is left out. You also find the alerts under Collection value."
        )
        when (state) {
            null -> TextButton(onSignIn) { Text("Sign in to use this") }
            is Load.Failed -> TextButton(onRetry) { Text("Could not be loaded. Try again") }
            else -> Unit
        }
    }
    val percentages = (state as? Load.Ready)?.value?.percentages ?: return
    fun change(next: AlertPercentages) {
        onChange(next)
        if (!percentages.isOn && next.isOn && !notifies) notify(true)
    }
    Source("Cards in my collection", percentages.collection) { change(percentages.copy(collection = it)) }
    Source("Cards on my want lists", percentages.wants) { change(percentages.copy(wants = it)) }
}

/** Turns notifications on, once the user allows them, or off. */
@Composable
private fun askingPermission(onNotify: (Boolean) -> Unit, onRefused: () -> Unit): (Boolean) -> Unit {
    val askPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        onNotify(allowed)
        if (!allowed) onRefused()
    }
    // Before Android 13 there is nothing to ask for.
    return { on -> if (on && Build.VERSION.SDK_INT >= 33) askPermission.launch(Manifest.permission.POST_NOTIFICATIONS) else onNotify(on) }
}

/** The switch for everything there are notifications about. */
@Composable
fun NotificationSettings(isSignedIn: Boolean, notifies: Boolean, onNotify: (Boolean) -> Unit, onRefused: () -> Unit, onSignIn: () -> Unit) {
    val notify = askingPermission(onNotify, onRefused)
    SettingsToggleRow(
        "Notifications on this phone",
        "About messages, friend requests and price alerts. They can arrive some time later, as Android saves battery.",
        checked = notifies && isSignedIn,
        onCheckedChange = { if (isSignedIn) notify(it) else onSignIn() }
    )
}

@Composable
private fun Source(label: String, percent: Int?, onChange: (Int?) -> Unit) {
    SettingsToggleRow(label, null, percent != null) { onChange(if (it) DEFAULT_PERCENT else null) }
    if (percent == null) return
    var text by remember(percent) { mutableStateOf("$percent") }
    var wasFocused by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    Row(
        modifier = Modifier.padding(start = 14.dp, end = 14.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Note("From")
        OutlinedTextField(
            value = text,
            onValueChange = { typed -> text = typed.filter { it.isDigit() }.take(4) },
            singleLine = true,
            suffix = { Text("%") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions { focus.clearFocus() },
            modifier = Modifier
                .width(96.dp)
                .semantics { contentDescription = "$label: percent" }
                .onFocusChanged {
                    if (wasFocused && !it.isFocused) {
                        val typed = text.toIntOrNull()?.takeIf { value -> value in 1..1000 }
                        if (typed == null) text = "$percent" else if (typed != percent) onChange(typed)
                    }
                    wasFocused = it.isFocused
                }
        )
        Note("up or down")
    }
}
