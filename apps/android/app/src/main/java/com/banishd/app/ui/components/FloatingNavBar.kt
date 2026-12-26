package com.banishd.app.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.tourTarget
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.VaultSurfaceElevated

data class FloatingNavItem(
    val key: String,
    /** Read out by screen readers. */
    val label: String,
    val icon: ImageVector,
    /** Always filled with the accent colour. */
    val prominent: Boolean = false,
    /** Marked with a dot. */
    val hasNews: Boolean = false
)

/** Height of the pill itself, excluding outer margins and system insets. */
val FloatingNavBarHeight: Dp = 60.dp

/** Space from the bottom of the screen (above the system nav inset) to the pill. */
val FloatingNavBarBottomMargin: Dp = 12.dp

/** Floating, pill-shaped bottom navigation of icons. The selected one is inside a tinted capsule. */
@Composable
fun FloatingNavBar(
    items: List<FloatingNavItem>,
    selectedKey: String?,
    accent: Color,
    onSelect: (FloatingNavItem) -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .padding(horizontal = 8.dp)
            .widthIn(max = 448.dp)
            .fillMaxWidth()
            .height(FloatingNavBarHeight),
        shape = CircleShape,
        color = VaultSurfaceElevated.copy(alpha = 0.94f),
        border = BorderStroke(1.dp, SubtleBorder),
        shadowElevation = 16.dp
    ) {
        Row(
            modifier = Modifier.padding(6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            items.forEach { item ->
                FloatingNavTab(
                    item = item,
                    selected = item.key == selectedKey,
                    accent = accent,
                    onClick = { onSelect(item) },
                    modifier = Modifier
                        .weight(1f)
                        .tourTarget("nav-${item.key}")
                )
            }
        }
    }
}

@Composable
private fun FloatingNavTab(
    item: FloatingNavItem,
    selected: Boolean,
    accent: Color,
    onClick: () -> Unit,
    modifier: Modifier
) {
    val background by animateColorAsState(
        targetValue = when {
            item.prominent -> VaultPrimary
            selected -> accent.copy(alpha = 0.16f)
            else -> Color.Transparent
        },
        animationSpec = tween(220),
        label = "navTabBg"
    )
    val tint by animateColorAsState(
        targetValue = when {
            item.prominent -> VaultOnPrimary
            selected -> accent
            else -> TextMuted
        },
        animationSpec = tween(220),
        label = "navTabTint"
    )

    Box(
        modifier = modifier
            .height(48.dp)
            .clip(CircleShape)
            .background(background)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Tab,
                onClick = onClick
            ),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = item.icon,
            contentDescription = if (item.hasNews) "${item.label}, something new" else item.label,
            tint = tint,
            modifier = Modifier.size(22.dp)
        )
        if (item.hasNews) {
            Box(
                Modifier
                    .offset(x = 13.dp, y = (-10).dp)
                    .size(9.dp)
                    .background(accent, CircleShape)
            )
        }
    }
}
