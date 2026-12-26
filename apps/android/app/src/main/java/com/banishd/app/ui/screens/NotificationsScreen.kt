package com.banishd.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.filled.ShowChart
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Sell
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.remote.PublicPage
import com.banishd.app.data.remote.StoredNotification
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.viewmodel.Load
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** By how the tag of a notification begins, see the API's news.ts, alerts.ts and targets.ts. */
private fun iconOf(tag: String): ImageVector = when {
    tag.startsWith("chat") -> Icons.AutoMirrored.Filled.Chat
    tag.startsWith("friend") -> Icons.Default.Person
    tag.startsWith("target") -> Icons.Default.Sell
    tag.startsWith("price") -> Icons.AutoMirrored.Filled.ShowChart
    else -> Icons.Default.Notifications
}

/** "5 min ago", "3 h ago", or the date. */
internal fun timeAgo(sentAt: Long, now: Long): String {
    val minutes = (now - sentAt) / 60_000
    return when {
        minutes < 1 -> "Just now"
        minutes < 60 -> "$minutes min ago"
        minutes < 24 * 60 -> "${minutes / 60} h ago"
        else -> SimpleDateFormat("d MMMM", Locale.UK).format(Date(sentAt))
    }
}

/** Everything the user was told, the latest first. */
@Composable
fun NotificationsScreen(
    /** Null when signed out. */
    state: Load<List<StoredNotification>>?,
    /** The switch for this phone. */
    settings: @Composable () -> Unit,
    onOpen: (StoredNotification) -> Unit,
    onClear: () -> Unit,
    onRetry: () -> Unit,
    onSignIn: () -> Unit,
    onBack: () -> Unit,
    bottomContentPadding: Dp
) = Column(Modifier.fillMaxSize()) {
    val notifications = (state as? Load.Ready)?.value.orEmpty()
    Header("Notifications", null, TextMuted, onBack) {
        if (notifications.isNotEmpty()) TextButton(onClear) { Text("Clear all") }
    }
    if (state == null) {
        Message("Sign in to see this", "Friend requests, messages and prices you wait for show up here.", "Sign in", onSignIn)
        return@Column
    }
    Loaded(state, onRetry, failure = "Could not load your notifications") {
        val now = remember(notifications) { System.currentTimeMillis() }
        LazyColumn(
            modifier = Modifier.padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(top = 4.dp, bottom = bottomContentPadding)
        ) {
            item(key = "settings") { Panel { settings() } }
            if (notifications.isEmpty()) {
                item(key = "none") { Message("Nothing here yet", "Friend requests, messages, price alerts and target prices you reach show up here.") }
            }
            items(notifications, key = { it.id }) { notification ->
                Panel(onClick = { onOpen(notification) }) {
                    Row(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(
                            imageVector = iconOf(notification.tag),
                            contentDescription = if (notification.seen) null else "New",
                            tint = if (notification.seen) TextMuted else VaultAccent,
                            modifier = Modifier.size(20.dp)
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = notification.title,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = if (notification.seen) FontWeight.Medium else FontWeight.SemiBold,
                                color = TextPrimary
                            )
                            Text(notification.body, style = MaterialTheme.typography.bodyMedium, color = TextSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Mono(timeAgo(notification.sentAt, now), TextMuted)
                        }
                    }
                }
            }
        }
    }
}

private const val MAX_ABOUT = 300 // the API's limit too

/** On the Settings screen: the user's page on the web. */
@Composable
fun PublicPageSettings(
    /** Null when signed out. */
    state: Load<PublicPage>?,
    isBusy: Boolean,
    onSave: (PublicPage) -> Unit,
    onShare: (PublicPage) -> Unit,
    onOpen: (PublicPage) -> Unit,
    onRetry: () -> Unit,
    onSignIn: () -> Unit
) {
    val page = (state as? Load.Ready)?.value
    if (page == null) {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
            Hint("A page with your public lists and decks, for everyone with the link.")
            if (state == null) TextButton(onSignIn) { Text("Sign in to use this") }
            if (state is Load.Failed) TextButton(onRetry) { Text("Could not be loaded. Try again") }
        }
        return
    }
    SettingsToggleRow(
        "Public page",
        "Shows your username, your public lists and your public decks to everyone with the link. Nothing else of your collection is on it.",
        page.isPublic
    ) { if (!isBusy) onSave(page.copy(isPublic = it)) }
    if (!page.isPublic) return
    var about by remember(page.about) { mutableStateOf(page.about) }
    Column(Modifier.padding(start = 14.dp, end = 14.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = about,
            onValueChange = { about = it.take(MAX_ABOUT) },
            label = { Text("About you") },
            placeholder = { Text("What you play, where you trade") },
            supportingText = { Text("${about.length} of $MAX_ABOUT") },
            minLines = 2,
            modifier = Modifier.fillMaxWidth()
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (about.trim() != page.about) {
                ListActionButton("Save", { onSave(page.copy(about = about.trim())) }, Modifier.weight(1f), enabled = !isBusy, primary = true)
            }
            ListActionButton("Share link", { onShare(page) }, Modifier.weight(1f))
            ListActionButton("Open", { onOpen(page) }, Modifier.weight(1f))
        }
    }
}
