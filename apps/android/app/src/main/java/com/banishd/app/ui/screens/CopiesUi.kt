package com.banishd.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.Binder
import com.banishd.app.data.remote.CardCondition
import com.banishd.app.data.remote.CardLanguage
import com.banishd.app.data.remote.CopyDetails
import com.banishd.app.data.remote.CopyGroup
import com.banishd.app.data.remote.NewPriceTarget
import com.banishd.app.data.remote.PriceDirection
import com.banishd.app.data.remote.PriceTarget
import com.banishd.app.ui.components.ChoicePills
import com.banishd.app.ui.components.FoilBadge
import com.banishd.app.ui.components.PickOne
import com.banishd.app.ui.components.euros
import com.banishd.app.ui.components.foilLabel
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.viewmodel.Load

/** In a card's details: which condition and language the user's copies have, and which binder they are in. */
@Composable
fun CardCopiesSection(
    game: TcgGame,
    state: Load<List<CopyGroup>>,
    binders: List<Binder>,
    isBusy: Boolean,
    onAdd: (CopyDetails, count: Int) -> Unit,
    onMove: (from: CopyDetails, to: CopyDetails, count: Int) -> Unit,
    onRemove: (CopyGroup) -> Unit
) {
    var adding by remember { mutableStateOf(false) }
    /** The copies that are being changed. */
    var editing by remember { mutableStateOf<CopyDetails?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Condition and language",
                style = MaterialTheme.typography.titleMedium,
                color = TextPrimary,
                modifier = Modifier.weight(1f)
            )
            if (!adding && state is Load.Ready) {
                TextButton({
                    editing = null
                    adding = true
                }) { Text("Add other") }
            }
        }
        val groups = when (state) {
            Load.Loading -> return@Column Hint("Loading your copies…")
            is Load.Failed -> return@Column Hint("What your copies are like could not be loaded.")
            is Load.Ready -> state.value
        }
        if (adding) {
            CopyForm(game, CopyDetails(), most = null, binders, isBusy, onCancel = { adding = false }) { copies, count ->
                adding = false
                onAdd(copies, count)
            }
        } else if (groups.isEmpty()) {
            Hint("Copies you add are near mint and English, unless you say otherwise.")
        }
        for (group in groups) {
            val isEditing = editing == group.details
            Panel(onClick = {
                adding = false
                editing = if (isEditing) null else group.details
            }) {
                Column(Modifier.padding(horizontal = 12.dp, vertical = 9.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Mono("${group.quantity}×", VaultEmerald)
                        Column(Modifier.weight(1f)) {
                            Title("${group.condition.label} · ${group.language.label}")
                            binders.find { it.id == group.binderId }?.let { Hint("In ${it.name}") }
                        }
                        if (group.foil) FoilBadge(game)
                        Text(if (isEditing) "Close" else "Change", style = MaterialTheme.typography.labelMedium, color = TextMuted)
                    }
                    if (isEditing) {
                        CopyForm(game, group.details, group.quantity, binders, isBusy, onCancel = { editing = null }, onRemove = {
                            editing = null
                            onRemove(group)
                        }) { copies, count ->
                            editing = null
                            if (copies != group.details) onMove(group.details, copies, count)
                        }
                    }
                }
            }
        }
    }
}

/** Describes copies: new ones, or up to [most] that the user has, which [start] describes now. */
@Composable
private fun CopyForm(
    game: TcgGame,
    start: CopyDetails,
    most: Int?,
    binders: List<Binder>,
    isBusy: Boolean,
    onCancel: () -> Unit,
    onRemove: (() -> Unit)? = null,
    onSave: (CopyDetails, count: Int) -> Unit
) {
    var copies by remember { mutableStateOf(start) }
    var typed by remember { mutableStateOf("${most ?: 1}") }
    val count = typed.toIntOrNull()?.takeIf { it in 1..(most ?: 1000) }
    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PickOne("Condition", CONDITIONS, { copies = copies.copy(condition = it) }, Modifier.weight(1f), copies.condition.label)
            PickOne("Language", LANGUAGES, { copies = copies.copy(language = it) }, Modifier.weight(1f), copies.language.label)
        }
        if (binders.isNotEmpty()) {
            PickOne(
                label = "Binder or box",
                options = listOf<Pair<String?, String>>(null to "None") + binders.map { it.id to it.name },
                onSelect = { copies = copies.copy(binderId = it) },
                value = binders.find { it.id == copies.binderId }?.name ?: "None"
            )
        }
        if (game == TcgGame.MTG) {
            ChoicePills(listOf(false to "Regular", true to foilLabel(game)), copies.foil, { copies = copies.copy(foil = it) })
        }
        OutlinedTextField(
            value = typed,
            onValueChange = { text -> typed = text.filter { it.isDigit() }.take(6) },
            label = { Text(if (most == null) "Copies" else "How many of the $most") },
            singleLine = true,
            isError = count == null,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
            modifier = Modifier.fillMaxWidth()
        )
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            if (onRemove != null) TextButton(onRemove, enabled = !isBusy) { Text("Remove all", color = MaterialTheme.colorScheme.error) }
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.End) {
                TextButton(onCancel) { Text("Cancel") }
                TextButton({ onSave(copies, count!!) }, enabled = count != null && !isBusy) { Text(if (most == null) "Add" else "Save") }
            }
        }
    }
}

internal val CONDITIONS = CardCondition.entries.map { it to it.label }
internal val LANGUAGES = CardLanguage.entries.map { it to it.label }

@Composable
internal fun Hint(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = TextMuted)

/** "Below €5.00" or "Above €20.00, foil". */
internal fun PriceTarget.asText() = "${direction.label} ${euros(price)}${if (foil) ", foil" else ""}"

/** In a card's details: the prices the user waits for. */
@Composable
fun CardTargetsSection(cardId: String, game: TcgGame, state: Load<List<PriceTarget>>, onAdd: (NewPriceTarget) -> Unit, onRemove: (id: Int) -> Unit) {
    val targets = when (state) {
        Load.Loading -> return
        is Load.Failed -> return Hint("Your target prices could not be loaded.")
        is Load.Ready -> state.value.filter { it.cardId == cardId }
    }
    var adding by remember { mutableStateOf(false) }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Target price", style = MaterialTheme.typography.titleMedium, color = TextPrimary, modifier = Modifier.weight(1f))
            if (!adding) TextButton({ adding = true }) { Text("Set a price") }
        }
        for (target in targets) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.weight(1f)) {
                    Mono(target.asText(), TextPrimary)
                    target.reachedPrice?.let { Text("Reached at ${euros(it)}", style = MaterialTheme.typography.labelMedium, color = VaultEmerald) }
                }
                TextButton({ onRemove(target.id) }) { Text("Remove", color = TextMuted) }
            }
        }
        if (adding) {
            TargetForm(cardId, game, onCancel = { adding = false }) {
                adding = false
                onAdd(it)
            }
        } else if (targets.isEmpty()) {
            Hint("Be told when this card costs as little, or as much, as you want.")
        }
    }
}

@Composable
private fun TargetForm(cardId: String, game: TcgGame, onCancel: () -> Unit, onSave: (NewPriceTarget) -> Unit) {
    var direction by remember { mutableStateOf(PriceDirection.BELOW) }
    var foil by remember { mutableStateOf(false) }
    var typed by remember { mutableStateOf("") }
    val price = parsePrice(typed)?.takeIf { it > 0 }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        ChoicePills(PriceDirection.entries.map { it to if (it == PriceDirection.BELOW) "At or below" else "At or above" }, direction, { direction = it })
        if (game == TcgGame.MTG) ChoicePills(listOf(false to "Regular", true to foilLabel(game)), foil, { foil = it })
        MoneyField("Price", typed, { typed = it }, Modifier.fillMaxWidth())
        Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
            TextButton(onCancel) { Text("Cancel") }
            TextButton({ onSave(NewPriceTarget(cardId, foil, direction, price!!)) }, enabled = price != null) {
                Text("Save", fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

/** For an amount in euros. */
@Composable
internal fun MoneyField(label: String, typed: String, onType: (String) -> Unit, modifier: Modifier = Modifier) = OutlinedTextField(
    value = typed,
    onValueChange = { onType(it.take(12)) },
    label = { Text(label) },
    prefix = { Text("€") },
    singleLine = true,
    isError = typed.isNotEmpty() && parsePrice(typed) == null,
    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
    modifier = modifier
)

/** In the Value part of the collection: every price the user waits for. */
@Composable
internal fun TargetRow(target: PriceTarget, onOpen: () -> Unit) = Panel(onClick = onOpen) {
    Row(
        modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Art(target.imageUrl, target.game)
        Column(Modifier.weight(1f)) {
            Title(target.cardName)
            Mono("#${target.collectorNumber} · ${target.asText()}", TextMuted)
        }
        val reached = target.reachedPrice
        if (reached != null) Mono("Reached ${euros(reached)}", VaultEmerald) else Mono(target.now?.let { euros(it) } ?: "No price", TextPrimary)
    }
}
