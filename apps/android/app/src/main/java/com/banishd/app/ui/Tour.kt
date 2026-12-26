package com.banishd.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateRectAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.snapshots.SnapshotStateMap
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.banishd.app.data.model.SetCategoryClassifier
import com.banishd.app.ui.components.ThemePicker
import com.banishd.app.ui.theme.AppTheme
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultHighlight
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface

/** A stop of the guided tour. The web app has the same ones, see tour.ts. */
class TourStep(
    val title: String,
    val text: String,
    /** What to point at, see [tourTarget]. */
    val target: String? = null,
    /** The tab it is on. Those without one can be seen on every tab. */
    val tab: String? = null,
    /** The category of the catalog it shows. */
    val category: String? = null,
    /** Whether to choose a theme right there. */
    val picksTheme: Boolean = false
)

val TOUR = listOf(
    TourStep(
        "Welcome to Banishd",
        "Here is a short tour of everything you can do. You can leave it at any time.",
        tab = "sets"
    ),
    TourStep(
        "Two games",
        "Switch between Yu-Gi-Oh! and Magic: The Gathering here. Each has its own catalog, collection and lists.",
        "game", "sets"
    ),
    TourStep(
        "Find any card or set",
        "Search the catalog by name. Open a set to see every version of its cards with their prices. Press a card for its details, and + for the ones you own.",
        "search", "sets"
    ),
    TourStep(
        "Whole decks",
        "Under Precons you find every structure deck, and boxes like Duel Devastator, to add to your collection in one go.",
        "categories", "sets", SetCategoryClassifier.PRECONS_CATEGORY
    ),
    TourStep(
        "Add cards with your camera",
        "Scan the small code printed on a card to put it in your collection, one card after the other.",
        "scan-to-add", "sets"
    ),
    TourStep(
        "Your collection",
        "All your cards with their prices. Open one to note its condition and language, what you paid, or a price to wait for. Select changes many cards at once.",
        "nav-collection", "collection"
    ),
    TourStep(
        "Sets, binders, trades and value",
        "See how complete your sets are, which binder each card is in, how much you gained with every trade or sale, and what it’s all worth over time.",
        "collection", "collection"
    ),
    TourStep(
        "Check a price",
        "Scan a card here to open exactly that version on Cardmarket. This does not add it to your collection.",
        "nav-scan"
    ),
    TourStep(
        "Decks",
        "Build decks and see what you’re missing and whether they are legal. Next to yours are decks other people share, and the meta decks that do best in tournaments.",
        "nav-decks", "decks"
    ),
    TourStep(
        "Lists",
        "Collect the cards you want or trade, and see what they cost together. Share a list with a link, or copy it as text.",
        "nav-lists", "lists"
    ),
    TourStep(
        "Friends",
        "Add friends to see their public lists and the cards you could trade, and to chat with them.",
        "friends", "lists"
    ),
    TourStep(
        "Duel mode",
        "Count life points for Yu-Gi-Oh!, standard Magic and Commander, roll dice and toss a coin. You can also scan a Yu-Gi-Oh! card in another language to see the English one.",
        "duel", "sets"
    ),
    TourStep(
        "Notifications",
        "Friend requests, messages and prices you wait for are all here. Turn them on for this phone to be told soon after.",
        "notifications", "sets"
    ),
    TourStep(
        "Account and settings",
        "Set price alerts for cards you have or want, make a public page to share, export or import your collection, and manage your account.",
        "settings", "sets"
    ),
    TourStep(
        "See this again",
        "Press the question mark whenever you want to take this tour again.",
        "help", "sets"
    ),
    TourStep(
        "Pick your theme",
        "That’s everything! Last of all, choose the colours you like best. You can change them at any time in the settings here.",
        "settings", "sets",
        picksTheme = true
    )
)

/** Where the things the tour points at are on the screen. */
val LocalTourTargets = staticCompositionLocalOf<SnapshotStateMap<String, Rect>?> { null }

/** Lets the tour point at this. */
@Composable
fun Modifier.tourTarget(key: String): Modifier {
    val targets = LocalTourTargets.current ?: return this
    DisposableEffect(key) { onDispose { targets.remove(key) } }
    return onGloballyPositioned { targets[key] = it.boundsInRoot() }
}

/** Darkens the screen around what step [index] is about, and explains it. */
@Composable
fun TourOverlay(
    index: Int,
    theme: AppTheme,
    onThemeChange: (AppTheme) -> Unit,
    onGoTo: (Int) -> Unit,
    onEnd: () -> Unit
) {
    val step = TOUR[index]
    val isLast = index == TOUR.lastIndex
    val outlineColor = VaultHighlight
    val density = LocalDensity.current
    val margin = with(density) { 4.dp.toPx() }
    val target = step.target?.let { LocalTourTargets.current?.get(it) }?.takeIf { !it.isEmpty }?.inflate(margin)
    // Away with the keyboard.
    val focus = LocalFocusManager.current
    LaunchedEffect(Unit) { focus.clearFocus() }
    BackHandler { if (index > 0) onGoTo(index - 1) else onEnd() }

    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            // Nothing below can be touched.
            .pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } } }
    ) {
        val screen = Size(constraints.maxWidth.toFloat(), constraints.maxHeight.toFloat())
        val middle = Rect(screen.width / 2, screen.height / 2, screen.width / 2, screen.height / 2)
        val hole by animateRectAsState(target ?: middle, tween(300), label = "tourHole")
        Canvas(Modifier.fillMaxSize()) {
            val outline = RoundRect(hole, CornerRadius(minOf(hole.height / 2, 14.dp.toPx())))
            drawPath(
                Path().apply {
                    fillType = PathFillType.EvenOdd
                    addRect(Rect(0f, 0f, size.width, size.height))
                    if (!hole.isEmpty) addRoundRect(outline)
                },
                Color.Black.copy(alpha = 0.7f)
            )
            if (!hole.isEmpty) drawPath(Path().apply { addRoundRect(outline) }, outlineColor, style = Stroke(2.dp.toPx()))
        }

        // Below what it is about or above it, whichever has more room.
        val isBelow = target != null && target.center.y < screen.height / 2
        val gap = 12.dp
        val sideways = if (target == null) 0f else target.center.x / screen.width * 2 - 1
        Surface(
            modifier = Modifier
                .align(BiasAlignment(sideways.coerceIn(-1f, 1f), if (target == null) 0f else if (isBelow) -1f else 1f))
                .padding(
                    start = 16.dp,
                    end = 16.dp,
                    top = if (isBelow) with(density) { target!!.bottom.toDp() } + gap else 0.dp,
                    bottom = if (target != null && !isBelow) with(density) { (screen.height - target.top).toDp() } + gap else 0.dp
                )
                .widthIn(max = 380.dp)
                .fillMaxWidth(),
            color = VaultSurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, SubtleBorder),
            shadowElevation = 16.dp
        ) {
            Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 18.dp, bottom = 10.dp)) {
                Column(
                    modifier = Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(step.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = TextPrimary)
                    Text(step.text, style = MaterialTheme.typography.bodyMedium, color = TextSecondary)
                }
                if (step.picksTheme) ThemePicker(theme, onThemeChange, Modifier.padding(top = 14.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = "${index + 1} of ${TOUR.size}",
                        fontFamily = MonoFont,
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        modifier = Modifier.weight(1f)
                    )
                    if (index > 0) {
                        TextButton(onClick = { onGoTo(index - 1) }) { Text("Back", color = TextSecondary) }
                    }
                    Button(
                        onClick = { if (isLast) onEnd() else onGoTo(index + 1) },
                        shape = RoundedCornerShape(8.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = VaultPrimary, contentColor = VaultOnPrimary)
                    ) {
                        Text(if (isLast) "Done" else "Next", fontWeight = FontWeight.SemiBold)
                    }
                }
                if (!isLast) {
                    TextButton(onClick = onEnd, contentPadding = PaddingValues(0.dp)) {
                        Text("Skip the tour", color = TextMuted)
                    }
                }
            }
        }
    }
}
