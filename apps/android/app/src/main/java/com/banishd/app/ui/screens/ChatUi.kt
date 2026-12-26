package com.banishd.app.ui.screens

import android.text.format.DateUtils
import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.data.remote.Message
import com.banishd.app.data.remote.linksIn
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.viewmodel.Load
import com.banishd.app.ui.viewmodel.OpenChat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** The messages with a friend, the newest at the bottom, and a box to write one. */
@Composable
fun ChatScreen(
    chat: OpenChat,
    draft: String,
    /** Of the user's own messages. */
    accent: Color,
    onBack: () -> Unit,
    onWrite: (String) -> Unit,
    onSend: () -> Unit,
    onDelete: (Message) -> Unit,
    onOlder: () -> Unit,
    onRetry: () -> Unit,
    onTrouble: (Trouble) -> Unit,
    bottomContentPadding: Dp = 24.dp
) {
    MakeRoomForKeyboard()
    Column(
        Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.ime.union(WindowInsets(bottom = bottomContentPadding - 8.dp)))
    ) {
        Header(chat.name, "Chat", TextMuted, onBack) { TroubleMenu(chat.name, onTrouble) }
        HorizontalDivider(color = SubtleBorder)
        val page = (chat.page as? Load.Ready)?.value
        when {
            page == null -> Box(Modifier.weight(1f)) { Loaded(chat.page, onRetry, failure = "Could not load your messages") {} }
            page.messages.isEmpty() -> Box(Modifier.weight(1f), contentAlignment = Alignment.BottomCenter) {
                Message("Nothing here yet", "Say hello, or ask ${chat.name} about a card.")
            }
            else -> Bubbles(page.messages, page.more, chat.isBusy, accent, onDelete, onOlder, Modifier.weight(1f))
        }
        HorizontalDivider(color = SubtleBorder)
        Row(
            modifier = Modifier.padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = draft,
                onValueChange = onWrite,
                placeholder = { Text("Message") },
                maxLines = 5,
                shape = RoundedCornerShape(12.dp),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                modifier = Modifier
                    .weight(1f)
                    .semantics { contentDescription = "Message to ${chat.name}" }
            )
            FilledIconButton(
                onClick = onSend,
                enabled = draft.isNotBlank() && page != null && !chat.isBusy,
                shape = RoundedCornerShape(12.dp),
                colors = IconButtonDefaults.filledIconButtonColors(containerColor = VaultPrimary, contentColor = VaultOnPrimary),
                modifier = Modifier
                    .padding(bottom = 4.dp)
                    .size(48.dp)
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send")
            }
        }
    }
}

/** Otherwise Android may push the whole screen up, with the newest messages out of sight. */
@Composable
private fun MakeRoomForKeyboard() {
    val window = LocalActivity.current?.window ?: return
    DisposableEffect(window) {
        val before = window.attributes.softInputMode
        @Suppress("DEPRECATION") // still how it is done, with the keyboard as an inset
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        onDispose { window.setSoftInputMode(before) }
    }
}

@Composable
private fun Bubbles(
    messages: List<Message>,
    more: Boolean,
    isBusy: Boolean,
    accent: Color,
    onDelete: (Message) -> Unit,
    onOlder: () -> Unit,
    modifier: Modifier
) {
    val list = rememberLazyListState()
    val newest = messages.last()
    // Down to the newest message, but not away from older ones someone is reading.
    LaunchedEffect(newest.id) { if (newest.mine || list.firstVisibleItemIndex <= 2) list.animateScrollToItem(0) }
    LazyColumn(
        state = list,
        reverseLayout = true, // starts at the bottom, and stays where it is when older ones are added
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.Bottom),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp)
    ) {
        itemsIndexed(messages.asReversed(), key = { _, message -> message.id }) { i, message ->
            val previous = messages.getOrNull(messages.lastIndex - i - 1)
            Column {
                if (previous == null || previous.day() != message.day()) {
                    Text(
                        text = message.dayName(),
                        style = MaterialTheme.typography.labelMedium,
                        color = TextMuted,
                        textAlign = TextAlign.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 8.dp)
                    )
                }
                Bubble(message, accent, isBusy) { onDelete(message) }
            }
        }
        if (more) {
            item(key = "older") {
                TextButton(onClick = onOlder, enabled = !isBusy, modifier = Modifier.fillMaxWidth()) { Text("Show older messages") }
            }
        }
    }
}

private fun Message.day(): LocalDate = Instant.ofEpochMilli(sentAt).atZone(ZoneId.systemDefault()).toLocalDate()

@Composable
private fun Message.dayName(): String =
    if (day() == LocalDate.now()) "Today"
    else DateUtils.formatDateTime(LocalContext.current, sentAt, DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_ALL)

@Composable
private fun Bubble(message: Message, accent: Color, isBusy: Boolean, onDelete: () -> Unit) {
    val mine = message.mine
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (mine) Options(isBusy, onDelete)
        Surface(
            modifier = Modifier
                .weight(1f, fill = false)
                .widthIn(max = 300.dp),
            color = if (mine) accent.copy(alpha = 0.12f) else VaultSurface,
            shape = RoundedCornerShape(16.dp, 16.dp, if (mine) 5.dp else 16.dp, if (mine) 16.dp else 5.dp),
            border = BorderStroke(1.dp, if (mine) accent.copy(alpha = 0.4f) else SubtleBorder)
        ) {
            Column(Modifier.padding(horizontal = 13.dp, vertical = 8.dp), horizontalAlignment = Alignment.End) {
                Text(
                    text = remember(message.text) { withLinks(message.text) },
                    style = MaterialTheme.typography.bodyLarge,
                    color = TextPrimary,
                    modifier = Modifier.align(Alignment.Start)
                )
                Text(
                    text = DateUtils.formatDateTime(LocalContext.current, message.sentAt, DateUtils.FORMAT_SHOW_TIME),
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted
                )
            }
        }
    }
}

@Composable
private fun Options(isBusy: Boolean, onDelete: () -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { isOpen = true }, enabled = !isBusy) {
            Icon(Icons.Default.MoreVert, contentDescription = "Message options", tint = TextMuted, modifier = Modifier.size(18.dp))
        }
        DropdownMenu(expanded = isOpen, onDismissRequest = { isOpen = false }) {
            DropdownMenuItem(text = { Text("Delete for both") }, onClick = { isOpen = false; onDelete() })
        }
    }
}

private fun withLinks(text: String) = buildAnnotatedString {
    append(text)
    for (range in linksIn(text)) {
        val style = TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline))
        addLink(LinkAnnotation.Url(text.substring(range), style), range.first, range.last + 1)
    }
}
