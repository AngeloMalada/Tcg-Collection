package com.banishd.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.model.ReleaseDateFilter
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.dateText
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.data.remote.PriceRequest
import com.banishd.app.data.remote.RecordedTrade
import com.banishd.app.data.remote.RecordedTrades
import com.banishd.app.data.remote.TradedCard
import com.banishd.app.data.remote.tradeKind
import com.banishd.app.data.repository.CardPrintingOption
import com.banishd.app.ui.components.AnimatedCounterText
import com.banishd.app.ui.components.ChoicePills
import com.banishd.app.ui.components.FoilBadge
import com.banishd.app.ui.components.PickOne
import com.banishd.app.ui.components.QuantityStepButton
import com.banishd.app.ui.components.euros
import com.banishd.app.ui.components.foilLabel
import com.banishd.app.ui.components.signedEuros
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.viewmodel.DraftCard
import com.banishd.app.ui.viewmodel.Load
import com.banishd.app.ui.viewmodel.TradeCardPicker
import com.banishd.app.ui.viewmodel.TradeDraft
import com.banishd.app.ui.viewmodel.balance
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

private const val DATE = "d MMMM yyyy"

/** Every trade and sale the user wrote down, with how it turned out. */
@Composable
fun TradesScreen(
    game: TcgGame,
    state: Load<RecordedTrades>,
    isBusy: Boolean,
    onRecord: () -> Unit,
    /** With [undo], the cards go back too. */
    onDelete: (id: Int, undo: Boolean, onDone: () -> Unit) -> Unit,
    onRetry: () -> Unit,
    bottomContentPadding: Dp
) = Loaded(state, onRetry, failure = "Could not load your trades") { (trades, totals) ->
    var openId by remember { mutableStateOf<Int?>(null) }
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(bottom = bottomContentPadding)
    ) {
        item(key = "new") {
            ListActionButton("Record a trade or sale", onRecord, Modifier.fillMaxWidth(), Icons.Default.Add, primary = true)
        }
        if (trades.isEmpty()) {
            item(key = "none") {
                Message(
                    "No trades yet",
                    "Write down what you traded, sold or bought. Your collection changes along, and you see how much you gained or " +
                        "lost with each one, on that day and at today’s prices."
                )
            }
            return@LazyColumn
        }
        item(key = "totals") {
            Panel {
                Column(Modifier.padding(vertical = 12.dp)) {
                    Row {
                        Amount("At the time", signedEuros(totals.then), tone(totals.then), Modifier.weight(1f))
                        Amount("At today’s prices", signedEuros(totals.now), tone(totals.now), Modifier.weight(1f))
                    }
                    totals.realised?.let {
                        Text(
                            text = "${signedEuros(it)} over what you had paid for the cards you gave away",
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextMuted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 12.dp, end = 12.dp, top = 10.dp)
                        )
                    }
                }
            }
        }
        items(trades, key = { it.id }) { trade ->
            Panel(onClick = { openId = trade.id }) {
                Column(Modifier.padding(horizontal = 12.dp, vertical = 11.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.weight(1f)) {
                            Title(trade.title)
                            Mono(dateText(trade.day, DATE), TextMuted)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Mono(signedEuros(trade.now.result), tone(trade.now.result))
                            Mono("then ${signedEuros(trade.then.result)}", TextMuted)
                        }
                    }
                    sideAsText(trade.given, trade.moneyOut)?.let { Detail("${if (trade.received.isEmpty()) "Sold" else "Gave"} $it", TextSecondary) }
                    sideAsText(trade.received, trade.moneyIn)?.let { Detail("Got $it", TextSecondary) }
                }
            }
        }
    }
    trades.find { it.id == openId }?.let { trade ->
        TradeSheet(game, trade, isBusy, onDelete = { undo -> onDelete(trade.id, undo) { openId = null } }, onDismiss = { openId = null })
    }
}

private fun sideAsText(cards: List<TradedCard>, money: Double): String? =
    (listOfNotNull(euros(money).takeIf { money > 0 }) + cards.map { "${it.quantity}× ${it.name}" }).joinToString().ifEmpty { null }

@Composable
private fun Amount(label: String, amount: String, color: Color, modifier: Modifier) =
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = TextMuted)
        Text(amount, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = color, maxLines = 1)
    }

/** Everything about one trade: each card with its price then and now. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TradeSheet(game: TcgGame, trade: RecordedTrade, isBusy: Boolean, onDelete: (undo: Boolean) -> Unit, onDismiss: () -> Unit) {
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
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(trade.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            Hint(dateText(trade.day, DATE))
            val (then, now) = trade.then to trade.now
            Row {
                Spacer(Modifier.weight(1f))
                for (label in listOf("On that day", "Today")) Text(label, style = MaterialTheme.typography.labelMedium, color = TextMuted, textAlign = TextAlign.End, modifier = Modifier.width(100.dp))
            }
            if (trade.received.isNotEmpty()) Sum("Cards you got", then.got, now.got)
            if (trade.moneyIn > 0) Sum("Money you got", trade.moneyIn, trade.moneyIn)
            if (trade.given.isNotEmpty()) Sum("Cards you gave", then.gave, now.gave)
            if (trade.moneyOut > 0) Sum("Money you gave", trade.moneyOut, trade.moneyOut)
            HorizontalDivider(color = SubtleBorder)
            Sum(if (now.result < 0) "Loss" else "Profit", then.result, now.result, isResult = true)
            trade.realised?.let { Hint("${signedEuros(it)} over what you had paid for the cards you gave") }
            if (trade.unpriced > 0) {
                Hint(
                    if (trade.unpriced == 1) "1 card had no known price and counts as nothing on that day."
                    else "${trade.unpriced} cards had no known price and count as nothing on that day."
                )
            }
            if (trade.note.isNotBlank()) Text(trade.note, style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
            CardsOf("You gave", game, trade.given)
            CardsOf("You got", game, trade.received)
            if (isDeleting) {
                Text("Delete this record? Your collection can go back to how it was before, or stay as it is now.", style = MaterialTheme.typography.bodyMedium)
                ListActionButton("Delete and put the cards back", { onDelete(true) }, Modifier.fillMaxWidth(), enabled = !isBusy)
                ListActionButton("Delete only the record", { onDelete(false) }, Modifier.fillMaxWidth(), enabled = !isBusy)
                ListActionButton("Keep it", { isDeleting = false }, Modifier.fillMaxWidth())
            } else {
                TextButton({ isDeleting = true }, Modifier.fillMaxWidth()) { Text("Delete…", color = MaterialTheme.colorScheme.error) }
            }
        }
    }
}

@Composable
private fun Sum(label: String, then: Double, now: Double, isResult: Boolean = false) = Row(verticalAlignment = Alignment.CenterVertically) {
    Text(label, style = MaterialTheme.typography.bodyMedium, color = TextPrimary, modifier = Modifier.weight(1f))
    for (amount in listOf(then, now)) {
        Mono(
            text = if (isResult) signedEuros(amount) else euros(amount),
            color = if (isResult) tone(amount) else TextPrimary,
            modifier = Modifier.width(100.dp),
            textAlign = TextAlign.End
        )
    }
}

@Composable
private fun CardsOf(title: String, game: TcgGame, cards: List<TradedCard>) {
    if (cards.isEmpty()) return
    SectionTitle(title)
    for (card in cards) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Art(card.imageUrl, game)
            Column(Modifier.weight(1f)) {
                Title("${card.quantity}× ${card.name}")
                Detail("${card.condition.label} · ${card.language.label}", TextMuted)
            }
            if (card.foil) FoilBadge(game)
            Mono("${card.price?.let { euros(it) } ?: "?"} → ${card.now?.let { euros(it) } ?: "?"}", TextPrimary)
        }
    }
}

/** Writes down a trade, a sale or a purchase. */
@Composable
fun TradeFormScreen(
    draft: TradeDraft,
    prices: Map<PriceRequest, CardPrice>,
    isBusy: Boolean,
    onChange: ((TradeDraft) -> TradeDraft) -> Unit,
    onChangeCard: (key: Int, change: (DraftCard) -> DraftCard) -> Unit,
    onAddCard: (isGiven: Boolean) -> Unit,
    onSave: (moneyIn: Double, moneyOut: Double) -> Unit,
    onBack: () -> Unit,
    bottomContentPadding: Dp
) {
    val moneyIn = amountOf(draft.moneyIn)
    val moneyOut = amountOf(draft.moneyOut)
    val (gave, got, result) = draft.balance(moneyIn ?: 0.0, moneyOut ?: 0.0, prices)
    val cards = draft.given + draft.received
    Column(Modifier.fillMaxSize()) {
        Header("Record a trade or sale", draft.game.displayName, TextMuted, onBack)
        LazyColumn(
            modifier = Modifier.padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(top = 4.dp, bottom = bottomContentPadding)
        ) {
            item(key = "about") {
                Hint("Cards you give leave your collection, and those you get are added to it. For a sale, enter only the money you got.")
            }
            item(key = "given") {
                DraftSide("You give", draft.game, draft.given, true, prices, onChangeCard, { onAddCard(true) }) {
                    MoneyField("Money you give", draft.moneyOut, { typed -> onChange { it.copy(moneyOut = typed) } }, Modifier.fillMaxWidth())
                }
            }
            item(key = "received") {
                DraftSide("You get", draft.game, draft.received, false, prices, onChangeCard, { onAddCard(false) }) {
                    MoneyField("Money you get", draft.moneyIn, { typed -> onChange { it.copy(moneyIn = typed) } }, Modifier.fillMaxWidth())
                }
            }
            item(key = "balance") {
                Panel {
                    Row(Modifier.padding(vertical = 12.dp)) {
                        Amount("You give", euros(gave + (moneyOut ?: 0.0)), TextPrimary, Modifier.weight(1f))
                        Amount("You get", euros(got + (moneyIn ?: 0.0)), TextPrimary, Modifier.weight(1f))
                        Amount(if (result < 0) "Loss" else "Profit", signedEuros(result), tone(result), Modifier.weight(1f))
                    }
                }
                if (cards.any { prices[it.price] == null }) Hint("Cards without a known price are not in these sums.")
            }
            item(key = "details") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = draft.partner,
                        onValueChange = { typed -> onChange { it.copy(partner = typed.take(100)) } },
                        label = { Text("With whom") },
                        placeholder = { Text("Name, shop or event") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    DayField(draft.day) { day -> onChange { it.copy(day = day) } }
                    OutlinedTextField(
                        value = draft.note,
                        onValueChange = { typed -> onChange { it.copy(note = typed.take(1000)) } },
                        label = { Text("Note") },
                        minLines = 2,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
            item(key = "save") {
                val isReady = cards.isNotEmpty() && moneyIn != null && moneyOut != null && !isBusy
                val kind = tradeKind(draft.given.size, draft.received.size).lowercase()
                ListActionButton(
                    label = if (isBusy) "Saving…" else if (cards.isEmpty()) "Add at least one card" else "Save $kind",
                    onClick = { if (moneyIn != null && moneyOut != null) onSave(moneyIn, moneyOut) },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = isReady,
                    primary = isReady
                )
            }
        }
    }
}

/** Nothing typed is no money; null when it is not an amount. */
private fun amountOf(typed: String): Double? = if (typed.isBlank()) 0.0 else parsePrice(typed)

@Composable
private fun DraftSide(
    title: String,
    game: TcgGame,
    cards: List<DraftCard>,
    isGiven: Boolean,
    prices: Map<PriceRequest, CardPrice>,
    onChange: (key: Int, change: (DraftCard) -> DraftCard) -> Unit,
    onAdd: () -> Unit,
    money: @Composable () -> Unit
) = Panel {
    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = TextPrimary, modifier = Modifier.weight(1f))
            ListActionButton("Add card", onAdd, icon = Icons.Default.Add, sidePadding = 12.dp)
        }
        for (card in cards) {
            DraftRow(game, card, isGiven, prices[card.price]) { change -> onChange(card.key, change) }
            HorizontalDivider(color = SubtleBorder)
        }
        money()
    }
}

@Composable
private fun DraftRow(game: TcgGame, card: DraftCard, isGiven: Boolean, price: CardPrice?, onChange: ((DraftCard) -> DraftCard) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Art(card.imageUrl, game)
            Column(Modifier.weight(1f)) {
                Title(card.name)
                Mono(card.detail, TextMuted)
                Mono(price?.let { euros(it.amount) } ?: "No price", TextPrimary)
            }
            QuantityStepButton(Icons.Default.Remove, "One ${card.name} less", { onChange { it.copy(quantity = it.quantity - 1) } }, sizeDp = 30)
            AnimatedCounterText(count = card.quantity, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
            QuantityStepButton(
                Icons.Default.Add, "One ${card.name} more", { onChange { it.copy(quantity = it.quantity + 1) } },
                enabled = card.quantity < (card.most ?: 1000),
                sizeDp = 30
            )
        }
        if (!isGiven) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PickOne("Condition", CONDITIONS, { chosen -> onChange { it.copy(copies = it.copies.copy(condition = chosen)) } }, Modifier.weight(1f), card.copies.condition.label)
                PickOne("Language", LANGUAGES, { chosen -> onChange { it.copy(copies = it.copies.copy(language = chosen)) } }, Modifier.weight(1f), card.copies.language.label)
            }
            if (game == TcgGame.MTG) {
                ChoicePills(listOf(false to "Regular", true to foilLabel(game)), card.copies.foil, { foil -> onChange { it.copy(copies = it.copies.copy(foil = foil)) } })
            }
        } else if (card.owned?.isEmpty() == true) {
            Text("You have no copies of this version.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
        } else if (card.owned != null) {
            val options = card.owned.map { group ->
                val foil = if (group.foil) " · ${foilLabel(game)}" else ""
                group to "${group.condition.label} · ${group.language.label}$foil · ${group.quantity} owned"
            }
            PickOne(
                label = "Which copies",
                options = options,
                onSelect = { group -> onChange { it.copy(copies = group.details, quantity = minOf(it.quantity, group.quantity)) } },
                value = options.find { (group) -> group.details == card.copies }?.second ?: "Choose"
            )
        }
    }
}

/** Dates in the picker are at midnight in UTC. */
private fun pickerFormat() = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DayField(day: String, onChange: (String) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    Panel(onClick = { isOpen = true }) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
            Text("Date", style = MaterialTheme.typography.bodyMedium, color = TextMuted, modifier = Modifier.weight(1f))
            Text(dateText(day, DATE), style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
        }
    }
    if (!isOpen) return
    val picker = rememberDatePickerState(initialSelectedDateMillis = pickerFormat().parse(day)?.time)
    val chosen = picker.selectedDateMillis?.let { pickerFormat().format(it) }
    val isPossible = chosen != null && chosen <= ReleaseDateFilter.todayIso()
    DatePickerDialog(
        onDismissRequest = { isOpen = false },
        confirmButton = {
            TextButton(
                onClick = {
                    isOpen = false
                    if (chosen != null) onChange(chosen)
                },
                enabled = isPossible
            ) { Text(if (chosen == null || isPossible) "OK" else "Not in the future") }
        },
        dismissButton = { TextButton({ isOpen = false }) { Text("Cancel") } }
    ) { DatePicker(picker) }
}

/** Finds one version of a card for a trade; of cards to give only those the user has. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TradeCardSheet(
    picker: TradeCardPicker,
    onQueryChange: (String) -> Unit,
    onSelectName: (String?) -> Unit,
    onSelect: (CardPrintingOption) -> Unit,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(start = 20.dp, end = 20.dp, bottom = 24.dp)
        ) {
            val name = picker.name
            if (name == null) {
                Text(if (picker.isGiven) "Card you give" else "Card you get", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(12.dp))
                CardNameSearchResults(picker.query, picker.names, picker.isSearching, picker.offline, onQueryChange, onSelectName)
                return@Column
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton({ onSelectName(null) }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back to results", tint = TextPrimary) }
                Text(name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            }
            val printings = picker.printings
            val prices = rememberPrices(printings)
            when {
                printings == null -> SheetLoading("Finding versions...")
                printings.isEmpty() -> SheetNote(
                    if (picker.isGiven) "No copies of this card were found in your collection." else "No versions of this card were found."
                )
                else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(printings, key = { it.card.id }) { printing ->
                        PrintingRow(printing, prices[printing.card.id], selected = false, onClick = { onSelect(printing) })
                    }
                }
            }
        }
    }
}
