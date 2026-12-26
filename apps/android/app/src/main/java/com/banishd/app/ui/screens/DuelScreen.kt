package com.banishd.app.ui.screens

import android.app.Activity
import android.content.pm.ActivityInfo
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Casino
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.WaterDrop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import com.banishd.app.data.model.Duel
import com.banishd.app.data.model.DuelMode
import com.banishd.app.data.model.DuelPlayer
import com.banishd.app.data.model.TcgGame
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultOnAccent
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultBackground
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.random.Random

/** Dark enough for white text, in both themes. */
private val PLAYER_COLORS = listOf(Color(0xFF1D4E89), Color(0xFF8C2F39), Color(0xFF256D4F), Color(0xFF6A3D8F))

private fun nameOf(player: Int) = "Player ${player + 1}"

private enum class DuelSheet { CHANCE, ENGLISH, NEW_GAME }

/** Counts life for everyone around a phone on the table. */
@Composable
fun DuelScreen(
    game: TcgGame,
    duel: Duel,
    update: ((Duel) -> Duel) -> Unit,
    onBack: () -> Unit,
    /** Whether it opens with the choice of a format. */
    asksFormat: Boolean = false,
    /** Shows cards in other languages in English; null where that is not offered. */
    englishScanner: (@Composable () -> Unit)? = null
) {
    val view = LocalView.current
    DisposableEffect(view) {
        view.keepScreenOn = true
        // Lying on the table, the phone would keep turning the screen.
        val activity = view.context as? Activity
        val before = activity?.requestedOrientation
        activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        onDispose {
            view.keepScreenOn = false
            if (before != null) activity.requestedOrientation = before
        }
    }
    var sheet by rememberSaveable { mutableStateOf(DuelSheet.NEW_GAME.takeIf { asksFormat }) }

    /** Another number for every game, so that nothing is left open from the one before. */
    var round by rememberSaveable { mutableIntStateOf(0) }
    val gap = Arrangement.spacedBy(6.dp)

    @Composable
    fun Side(players: List<Int>, turned: Boolean, modifier: Modifier) = Row(modifier, horizontalArrangement = gap) {
        for (player in players) key(round, player) {
            PlayerPanel(
                duel, player, update,
                Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .rotate(if (turned) 180f else 0f)
            )
        }
    }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(VaultBackground)
            .navigationBarsPadding()
            .padding(6.dp),
        verticalArrangement = gap
    ) {
        Side(duel.far, turned = true, Modifier.weight(1f))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround, verticalAlignment = Alignment.CenterVertically) {
            BarButton(Icons.Default.Close, "Leave duel", onClick = onBack)
            if (DuelMode.of(game).size > 1) FormatButton(duel.mode) { sheet = DuelSheet.NEW_GAME }
            BarButton(Icons.AutoMirrored.Filled.Undo, "Undo", enabled = duel.past.isNotEmpty()) { update(Duel::undo) }
            BarButton(Icons.Default.Casino, "Dice and coin") { sheet = DuelSheet.CHANCE }
            if (englishScanner != null) BarButton(Icons.Default.PhotoCamera, "Scan a foreign card") { sheet = DuelSheet.ENGLISH }
            BarButton(Icons.Default.Refresh, "New game") { sheet = DuelSheet.NEW_GAME }
        }
        Side(duel.near, turned = false, Modifier.weight(1f))
    }
    when (sheet) {
        DuelSheet.CHANCE -> Sheet("Dice and coin", onClose = { sheet = null }) { ChanceContent(duel.players.size) }
        DuelSheet.ENGLISH -> Sheet("Foreign card in English", onClose = { sheet = null }) { englishScanner?.invoke() }
        DuelSheet.NEW_GAME -> Sheet("New game", onClose = { sheet = null }) {
            NewGameContent(game, duel) {
                update { _ -> it }
                round++
                sheet = null
            }
        }
        null -> {}
    }
}

@Composable
private fun BarButton(icon: ImageVector, label: String, enabled: Boolean = true, onClick: () -> Unit) =
    IconButton(onClick = onClick, enabled = enabled) {
        Icon(icon, contentDescription = label, tint = TextPrimary, modifier = Modifier.alpha(if (enabled) 1f else 0.3f))
    }

/** What is being played, and the way to change it. */
@Composable
private fun FormatButton(mode: DuelMode, onClick: () -> Unit) = Row(
    modifier = Modifier
        .height(40.dp)
        .clip(CircleShape)
        .border(1.dp, SubtleBorder, CircleShape)
        .clickable(role = Role.Button, onClickLabel = "Change format", onClick = onClick)
        .padding(start = 14.dp, end = 8.dp),
    verticalAlignment = Alignment.CenterVertically
) {
    Text(mode.title, color = TextPrimary, style = MaterialTheme.typography.titleMedium)
    Icon(Icons.Default.KeyboardArrowDown, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(18.dp))
}

private enum class PanelView { LIFE, LOSE, GAIN, COUNTERS }

@Composable
private fun PlayerPanel(duel: Duel, index: Int, update: ((Duel) -> Duel) -> Unit, modifier: Modifier) {
    var shown by rememberSaveable { mutableStateOf(PanelView.LIFE) }
    val player = duel.players[index]
    val out = duel.isOut(player)
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(PLAYER_COLORS[index])
            .semantics { contentDescription = nameOf(index) }
    ) {
        when (shown) {
            PanelView.LIFE -> {
                if (duel.mode == DuelMode.YUGIOH) YugiohLife(duel, index, update) { shown = it }
                else MagicLife(duel, index, update) { shown = PanelView.COUNTERS }
                if (out) {
                    Text(
                        "Defeated",
                        color = Color.White,
                        fontWeight = FontWeight.SemiBold,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .padding(top = 10.dp)
                            .background(Color.Black.copy(alpha = 0.55f), CircleShape)
                            .padding(horizontal = 12.dp, vertical = 3.dp)
                    )
                }
            }
            PanelView.COUNTERS -> Counters(duel, index, update) { shown = PanelView.LIFE }
            else -> Keypad(if (shown == PanelView.LOSE) "Lose" else "Gain") { amount ->
                update { d -> d.changeLife(index, if (shown == PanelView.LOSE) -amount else amount) }
                shown = PanelView.LIFE
            }
        }
    }
}

/** The life of a player, as large as fits, with what changed just now. */
@Composable
private fun Life(player: DuelPlayer, out: Boolean, modifier: Modifier = Modifier) {
    var before by remember { mutableIntStateOf(player.life) }
    var change by remember { mutableIntStateOf(0) }
    LaunchedEffect(player.life) {
        change += player.life - before
        before = player.life
        delay(1_800)
        change = 0
    }
    BoxWithConstraints(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val digits = player.life.toString().length
        val size = min(maxWidth * minOf(1.3f / digits, 0.48f), maxHeight * 0.48f)
        val fontSize = with(LocalDensity.current) { size.toSp() }
        Text(
            player.life.toString(),
            color = Color.White.copy(alpha = if (out) 0.45f else 1f),
            fontSize = fontSize,
            lineHeight = fontSize,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false
        )
        if (change != 0) {
            Text(
                if (change > 0) "+$change" else "−${-change}",
                color = Color.White,
                fontSize = 18.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.offset(y = size / 2 + 18.dp)
            )
        }
    }
}

@Composable
private fun PanelButton(
    label: String?,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    description: String? = null,
    primary: Boolean = false,
    enabled: Boolean = true,
    large: Boolean = false,
    onClick: () -> Unit
) = Row(
    modifier = modifier
        .clip(RoundedCornerShape(8.dp))
        .background(if (primary) Color.White else Color.Black.copy(alpha = 0.25f))
        .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
        .alpha(if (enabled) 1f else 0.4f)
        .padding(horizontal = 2.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally)
) {
    val color = if (primary) Color.Black else Color.White
    if (icon != null) Icon(icon, contentDescription = description, tint = color, modifier = Modifier.size(if (label == null) 22.dp else 16.dp))
    if (label != null) {
        Text(label, color = color, fontWeight = FontWeight.SemiBold, fontSize = if (large) 20.sp else 14.sp, maxLines = 1)
    }
}

private val ButtonHeight = 44.dp

@Composable
private fun ButtonRow(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) =
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), content = content)

@Composable
private fun YugiohLife(duel: Duel, index: Int, update: ((Duel) -> Duel) -> Unit, onOpen: (PanelView) -> Unit) {
    val player = duel.players[index]
    Column(Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Life(player, duel.isOut(player), Modifier.weight(1f))
        ButtonRow(Modifier.height(ButtonHeight)) {
            for (amount in listOf(100, 500, 1000)) {
                PanelButton("−$amount", Modifier.weight(1f).fillMaxHeight()) { update { d -> d.changeLife(index, -amount) } }
            }
        }
        ButtonRow(Modifier.height(ButtonHeight)) {
            PanelButton("Lose", Modifier.weight(1f).fillMaxHeight(), Icons.Default.Remove) { onOpen(PanelView.LOSE) }
            PanelButton("Halve", Modifier.weight(1f).fillMaxHeight()) { update { d -> d.halveLife(index) } }
            PanelButton("Gain", Modifier.weight(1f).fillMaxHeight(), Icons.Default.Add) { onOpen(PanelView.GAIN) }
        }
    }
}

@Composable
private fun Keypad(title: String, onDone: (Int) -> Unit) {
    var typed by rememberSaveable { mutableStateOf("") }
    Column(Modifier.fillMaxSize().padding(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(title, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
            Text(typed.ifEmpty { "0" }, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.SemiBold)
        }
        for (row in listOf(listOf("7", "8", "9"), listOf("4", "5", "6"), listOf("1", "2", "3"), listOf("0", "00", null))) {
            ButtonRow(Modifier.weight(1f)) {
                for (digits in row) {
                    val key = Modifier.weight(1f).fillMaxHeight()
                    if (digits == null) {
                        PanelButton(null, key, Icons.AutoMirrored.Filled.Backspace, "Delete digit") { typed = typed.dropLast(1) }
                    } else {
                        PanelButton(digits, key, large = true) { typed = (typed + digits).trimStart('0').take(5) }
                    }
                }
            }
        }
        ButtonRow(Modifier.height(ButtonHeight)) {
            PanelButton("Cancel", Modifier.weight(1f).fillMaxHeight()) { onDone(0) }
            PanelButton(title, Modifier.weight(1f).fillMaxHeight(), primary = true, enabled = typed.isNotEmpty()) { onDone(typed.toInt()) }
        }
    }
}

/** The left half takes a life, the right half gives one; holding does ten. */
@Composable
private fun MagicLife(duel: Duel, index: Int, update: ((Duel) -> Duel) -> Unit, onOpen: () -> Unit) {
    val player = duel.players[index]
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f)) {
            Life(player, duel.isOut(player))
            Row(Modifier.fillMaxSize()) {
                HoldArea(Icons.Default.Remove, "Lose 1 life, hold for 10", Alignment.CenterStart) { update { d -> d.changeLife(index, -it) } }
                HoldArea(Icons.Default.Add, "Gain 1 life, hold for 10", Alignment.CenterEnd) { update { d -> d.changeLife(index, it) } }
            }
        }
        val opponents = if (duel.mode == DuelMode.COMMANDER) duel.players.indices - index else emptyList()
        Row(
            modifier = Modifier
                .padding(8.dp)
                .fillMaxWidth()
                .height(IntrinsicSize.Min),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            if (opponents.isNotEmpty()) {
                CounterButton("Commander damage", onOpen, Modifier.weight(1f)) {
                    Text(
                        "Commander damage",
                        color = Color.White,
                        fontSize = 12.sp,
                        lineHeight = 15.sp,
                        fontWeight = FontWeight.Medium,
                        textAlign = TextAlign.Center
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally)) {
                        for (from in opponents) CountOf(player.commander[from]) { PlayerDot(from) }
                    }
                }
            }
            CounterButton("Poison counters", onOpen, if (opponents.isEmpty()) Modifier.weight(1f) else Modifier.width(52.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    CountOf(player.poison) { PoisonIcon() }
                    if (opponents.isEmpty()) Text("Poison", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun RowScope.HoldArea(icon: ImageVector, label: String, side: Alignment, onChange: (Int) -> Unit) {
    val change by rememberUpdatedState(onChange)
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    var pressed by remember { mutableStateOf(false) }
    Box(
        modifier = Modifier
            .weight(1f)
            .fillMaxHeight()
            .background(Color.White.copy(alpha = if (pressed) 0.1f else 0f))
            .semantics {
                contentDescription = label
                role = Role.Button
                onClick { change(1); true }
            }
            .pointerInput(Unit) {
                var held = false
                detectTapGestures(
                    onPress = {
                        held = false
                        pressed = true
                        val holding = scope.launch {
                            while (isActive) {
                                delay(550)
                                held = true
                                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                change(10)
                            }
                        }
                        val released = tryAwaitRelease()
                        holding.cancel()
                        pressed = false
                        if (released && !held) change(1)
                    }
                )
            },
        contentAlignment = side
    ) {
        Icon(icon, contentDescription = null, tint = Color.White.copy(alpha = 0.55f), modifier = Modifier.padding(10.dp).size(24.dp))
    }
}

@Composable
private fun CounterButton(label: String, onClick: () -> Unit, modifier: Modifier, content: @Composable ColumnScope.() -> Unit) = Column(
    modifier = modifier
        .fillMaxHeight()
        .heightIn(min = ButtonHeight)
        .clip(RoundedCornerShape(8.dp))
        .background(Color.Black.copy(alpha = 0.25f))
        .clickable(role = Role.Button, onClickLabel = label, onClick = onClick)
        .padding(horizontal = 4.dp, vertical = 5.dp),
    verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
    horizontalAlignment = Alignment.CenterHorizontally,
    content = content
)

@Composable
private fun CountOf(count: Int, icon: @Composable () -> Unit) =
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        icon()
        Text(count.toString(), color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    }

@Composable
private fun PlayerDot(player: Int, size: Dp = 14.dp, ring: Color = Color.White) = Box(
    Modifier
        .size(size)
        .background(PLAYER_COLORS[player], CircleShape)
        .border(2.dp, ring, CircleShape)
)

@Composable
private fun PoisonIcon() =
    Icon(Icons.Default.WaterDrop, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))

/** Commander damage from each opponent, and poison. */
@Composable
private fun Counters(duel: Duel, index: Int, update: ((Duel) -> Duel) -> Unit, onClose: () -> Unit) {
    val player = duel.players[index]
    Column(Modifier.fillMaxSize().padding(8.dp)) {
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically)
        ) {
            if (duel.mode == DuelMode.COMMANDER) {
                CounterTitle("Commander damage")
                for (from in duel.players.indices - index) {
                    Counter("Damage from ${nameOf(from)}", player.commander[from], { PlayerDot(from) }) {
                        update { d -> d.changeCommanderDamage(index, from, it) }
                    }
                }
            }
            CounterTitle("Poison")
            Counter("Poison counters", player.poison, { PoisonIcon() }) { update { d -> d.changePoison(index, it) } }
        }
        PanelButton("Done", Modifier.fillMaxWidth().height(ButtonHeight), primary = true, onClick = onClose)
    }
}

@Composable
private fun CounterTitle(text: String) =
    Text(text, color = Color.White, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)

@Composable
private fun Counter(label: String, count: Int, icon: @Composable () -> Unit, onStep: (Int) -> Unit) = Row(
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp)
) {
    icon()
    PanelButton(null, Modifier.size(40.dp), Icons.Default.Remove, "$label: one less", enabled = count > 0) { onStep(-1) }
    Box(Modifier.width(28.dp), contentAlignment = Alignment.Center) {
        Text(count.toString(), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
    }
    PanelButton(null, Modifier.size(40.dp), Icons.Default.Add, "$label: one more") { onStep(1) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Sheet(title: String, onClose: () -> Unit, content: @Composable () -> Unit) = ModalBottomSheet(
    onDismissRequest = onClose,
    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    containerColor = VaultSurface
) {
    Column(
        Modifier
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text(title, style = MaterialTheme.typography.titleLarge, color = TextPrimary)
        content()
    }
}

private class Drawn(val what: String, val text: String, val player: Int? = null)

@Composable
internal fun ChanceContent(players: Int) {
    var result by remember { mutableStateOf<Drawn?>(null) }
    var rolling by remember { mutableStateOf<Job?>(null) }
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current

    /** Shows a few others before the one that counts. */
    fun draw(sides: Int, show: (Int) -> Drawn) {
        rolling?.cancel()
        rolling = scope.launch {
            repeat(8) {
                result = show(Random.nextInt(sides))
                delay(70)
            }
            result = show(Random.nextInt(sides))
            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
            rolling = null
        }
    }
    Column(
        Modifier.fillMaxWidth().height(144.dp).background(VaultSurfaceElevated, RoundedCornerShape(8.dp)),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        val shown = result
        Text(shown?.what ?: "Toss a coin or roll a die.", color = TextMuted, style = MaterialTheme.typography.bodyMedium)
        if (shown != null) {
            Row(
                Modifier.alpha(if (rolling != null) 0.5f else 1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (shown.player != null) PlayerDot(shown.player, 30.dp, Color.Transparent)
                Text(shown.text, color = TextPrimary, fontSize = 48.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (row in listOf(4, 6, 8, 10, 12, 20).chunked(3)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (sides in row) {
                    SheetButton("D$sides", Modifier.weight(1f)) { draw(sides) { Drawn("Die with $sides sides", "${it + 1}") } }
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SheetButton("Coin toss", Modifier.weight(1f)) { draw(2) { Drawn("Coin", if (it == 0) "Heads" else "Tails") } }
            SheetButton("Who goes first?", Modifier.weight(1f)) { draw(players) { Drawn("Goes first", nameOf(it), it) } }
        }
    }
}

@Composable
private fun SheetButton(label: String, modifier: Modifier, selected: Boolean = false, onClick: () -> Unit) = Box(
    modifier
        .height(48.dp)
        .clip(RoundedCornerShape(8.dp))
        .background(if (selected) VaultAccent else VaultSurfaceElevated)
        .border(1.dp, if (selected) VaultAccent else SubtleBorder, RoundedCornerShape(8.dp))
        .clickable(role = Role.Button, onClick = onClick),
    contentAlignment = Alignment.Center
) {
    Text(
        label,
        color = if (selected) VaultOnAccent else TextPrimary,
        fontWeight = FontWeight.SemiBold,
        style = MaterialTheme.typography.bodyMedium
    )
}

@Composable
internal fun NewGameContent(game: TcgGame, duel: Duel, onStart: (Duel) -> Unit) {
    var mode by remember { mutableStateOf(duel.mode) }
    var count by remember { mutableIntStateOf(duel.players.size) }
    var start by remember { mutableIntStateOf(duel.start) }
    val modes = DuelMode.of(game)
    if (modes.size > 1) {
        Choice("Format", modes, mode, { "${it.title} · ${it.starts.first()} life" }) {
            mode = it
            start = it.starts.first()
            count = it.usualCount
        }
    }
    if (mode.starts.size > 1) Choice("Life points", mode.starts, start, Int::toString) { start = it }
    if (mode.playerCounts.size > 1) Choice("Players", mode.playerCounts, count, Int::toString) { count = it }
    Button(
        onClick = { onStart(Duel(mode, count, start)) },
        modifier = Modifier.fillMaxWidth(),
        colors = ButtonDefaults.buttonColors(containerColor = VaultPrimary, contentColor = VaultOnPrimary)
    ) { Text("Start") }
}

@Composable
private fun <T> Choice(label: String, options: List<T>, value: T, show: (T) -> String, onChange: (T) -> Unit) =
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, color = TextPrimary, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (option in options) SheetButton(show(option), Modifier.weight(1f), selected = option == value) { onChange(option) }
        }
    }
