package com.banishd.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.banishd.app.ui.theme.AppTheme
import com.banishd.app.ui.theme.Look
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultPalette

/** All themes next to each other, and the accents of the one that is on. What is pressed is on right away. */
@Composable
fun ThemePicker(look: Look, onChange: (Look) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (row in AppTheme.entries.chunked(3)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (theme in row) {
                        Option(theme.label, theme == look.theme, { onChange(look.copy(theme = theme)) }, Modifier.weight(1f)) {
                            ThemeSwatch(look.paletteOf(theme))
                        }
                    }
                }
            }
        }
        if (look.theme.accents.isNotEmpty()) {
            Text("Accent", style = MaterialTheme.typography.titleMedium, color = TextPrimary, modifier = Modifier.padding(top = 4.dp))
            Row(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (accent in look.theme.accents) {
                    Option(
                        label = accent.label,
                        isSelected = accent == look.accentOf(look.theme),
                        onSelect = { onChange(look.copy(accents = look.accents + (look.theme to accent))) },
                        modifier = Modifier.weight(1f)
                    ) {
                        Box(Modifier.size(24.dp).background(accent.color, CircleShape))
                    }
                }
            }
        }
    }
}

/** The colours of a theme, whichever one is on. */
@Composable
private fun ThemeSwatch(palette: VaultPalette) = Box(
    modifier = Modifier
        .size(24.dp)
        .background(palette.background, CircleShape)
        .border(1.dp, palette.textMuted, CircleShape),
    contentAlignment = Alignment.Center
) {
    Box(
        Modifier
            .size(14.dp)
            .background(Brush.horizontalGradient(0.5f to palette.primary, 0.5f to palette.accent), CircleShape)
    )
}

@Composable
private fun Option(label: String, isSelected: Boolean, onSelect: () -> Unit, modifier: Modifier, swatch: @Composable () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Surface(
        modifier = modifier
            .clip(shape)
            .selectable(isSelected, role = Role.RadioButton, onClick = onSelect),
        color = if (isSelected) VaultAccent.copy(alpha = 0.12f) else Color.Transparent,
        shape = shape,
        border = BorderStroke(1.dp, if (isSelected) VaultAccent else SubtleBorder)
    ) {
        // Below each other, so that the names fit on small phones.
        Column(
            modifier = Modifier.padding(horizontal = 4.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            swatch()
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium,
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
