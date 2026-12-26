package com.banishd.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultBackground
import com.banishd.app.ui.theme.VaultEmerald
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated

@Composable
fun SettingsScreen(
    uniqueCardsOnly: Boolean,
    onUniqueCardsOnlyChange: (Boolean) -> Unit,
    lightMode: Boolean,
    onLightModeChange: (Boolean) -> Unit,
    accountSettings: @Composable () -> Unit,
    notificationSettings: @Composable () -> Unit,
    alertSettings: @Composable () -> Unit,
    pageSettings: @Composable () -> Unit,
    transferSettings: @Composable () -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        contentPadding = PaddingValues(top = 10.dp, bottom = bottomContentPadding),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            SettingsSection(title = "ACCOUNT", content = accountSettings)
        }
        item {
            SettingsSection(title = "CARDS") {
                SettingsToggleRow(
                    title = "Unique cards only",
                    description = "Condense every version of a card in a set (rarities, alternate art, " +
                        "showcase, borderless, foil-only printings…) into one entry showing the base " +
                        "printing. Owned counts from all versions are added together, and set " +
                        "progress counts each card once.",
                    checked = uniqueCardsOnly,
                    onCheckedChange = onUniqueCardsOnlyChange
                )
            }
        }
        item {
            SettingsSection(title = "NOTIFICATIONS", content = notificationSettings)
        }
        item {
            SettingsSection(title = "PRICE ALERTS", content = alertSettings)
        }
        item {
            SettingsSection(title = "PUBLIC PAGE", content = pageSettings)
        }
        item {
            SettingsSection(title = "EXPORT AND IMPORT", content = transferSettings)
        }
        item {
            SettingsSection(title = "APPEARANCE") {
                SettingsToggleRow(
                    title = "Light mode",
                    description = "Use the light colour theme.",
                    checked = lightMode,
                    onCheckedChange = onLightModeChange
                )
            }
        }
    }
}

@Composable
private fun SettingsSection(
    title: String,
    content: @Composable () -> Unit
) {
    Column {
        Text(
            text = title,
            fontFamily = MonoFont,
            style = MaterialTheme.typography.labelMedium,
            color = TextMuted,
            modifier = Modifier.padding(start = 4.dp, bottom = 6.dp)
        )
        Surface(
            color = VaultSurface,
            shape = RoundedCornerShape(8.dp),
            border = BorderStroke(1.dp, SubtleBorder),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column { content() }
        }
    }
}

@Composable
internal fun SettingsToggleRow(
    title: String,
    description: String?,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.Switch) { onCheckedChange(!checked) }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Medium,
                color = TextPrimary
            )
            if (description != null) {
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted
                )
            }
        }
        Switch(
            checked = checked,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedThumbColor = VaultBackground,
                checkedTrackColor = VaultEmerald,
                uncheckedThumbColor = TextMuted,
                uncheckedTrackColor = VaultSurfaceElevated,
                uncheckedBorderColor = SubtleBorder
            )
        )
    }
}
