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
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultAccent

/** All themes next to each other. The one that is pressed is on right away. */
@Composable
fun ThemePicker(selected: AppTheme, onSelect: (AppTheme) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (row in AppTheme.entries.chunked(3)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (theme in row) ThemeOption(theme, theme == selected, { onSelect(theme) }, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun ThemeOption(theme: AppTheme, isSelected: Boolean, onSelect: () -> Unit, modifier: Modifier) {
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
            // The colours of this theme, whichever one is on.
            val palette = theme.palette
            Box(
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
            Text(
                text = theme.label,
                style = MaterialTheme.typography.bodyMedium,
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
