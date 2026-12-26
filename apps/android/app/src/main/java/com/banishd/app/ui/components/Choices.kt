package com.banishd.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultOnAccent
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated

/** Switches between the parts of a tab, or chooses one of a few things. Scrolls sideways when there is no room for all. */
@Composable
fun <T> ChoicePills(options: List<Pair<T, String>>, selected: T, onSelect: (T) -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        for ((value, label) in options) {
            val isSelected = value == selected
            val shape = RoundedCornerShape(8.dp)
            Surface(
                modifier = Modifier
                    .clip(shape)
                    .selectable(isSelected, role = Role.Tab) { onSelect(value) },
                color = if (isSelected) VaultAccent else VaultSurface,
                shape = shape,
                border = BorderStroke(1.dp, if (isSelected) VaultAccent else SubtleBorder)
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                    color = if (isSelected) VaultOnAccent else TextSecondary,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                )
            }
        }
    }
}

/** A button that opens a menu of [options]. It is called [label], and shows [value] below that if there is one. [isOn] makes it stand out. */
@Composable
fun <T> PickOne(
    label: String,
    options: List<Pair<T, String>>,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    value: String? = null,
    enabled: Boolean = true,
    isOn: Boolean = false
) {
    var isOpen by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(8.dp)
    Box(modifier) {
        Surface(
            modifier = Modifier
                .let { if (value != null) it.fillMaxWidth() else it }
                .clip(shape)
                .clickable(enabled = enabled, role = Role.DropdownList) { isOpen = true }
                .semantics { contentDescription = if (value != null) "$label: $value" else label },
            color = if (value != null) VaultSurfaceElevated else VaultSurface,
            shape = shape,
            border = BorderStroke(1.dp, if (isOn) VaultAccent else SubtleBorder)
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = if (value != null) 7.dp else 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Column(if (value != null) Modifier.weight(1f) else Modifier) {
                    Text(label, style = MaterialTheme.typography.labelMedium, color = if (value != null || !enabled) TextMuted else TextPrimary)
                    if (value != null) {
                        Text(value, style = MaterialTheme.typography.bodyMedium, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                Icon(Icons.Default.KeyboardArrowDown, contentDescription = null, tint = TextMuted, modifier = Modifier.size(16.dp))
            }
        }
        DropdownMenu(expanded = isOpen, onDismissRequest = { isOpen = false }, modifier = Modifier.background(VaultSurface)) {
            for ((option, name) in options) {
                DropdownMenuItem(
                    text = { Text(name, color = TextPrimary) },
                    onClick = {
                        isOpen = false
                        onSelect(option)
                    }
                )
            }
        }
    }
}
