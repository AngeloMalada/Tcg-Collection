package com.banishd.app.ui.screens

import android.net.Uri
import android.text.format.DateUtils
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.banishd.app.data.local.model.LastImport
import com.banishd.app.data.model.ReleaseDateFilter
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.cardCount
import com.banishd.app.data.remote.CardsInFile
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.viewmodel.ImportPreview
import com.banishd.app.ui.viewmodel.Load

/** On the Settings screen: the collection as a file, and cards from one. */
@Composable
fun TransferSettings(
    game: TcgGame,
    lastImport: LastImport?,
    onExport: (Uri) -> Unit,
    onImport: (Uri) -> Unit,
    onUndoImport: () -> Unit
) {
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { it?.let(onExport) }
    // Many apps give a CSV another type, so any file can be chosen.
    val open = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let(onImport) }
    Column(Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 4.dp)) {
        Text(
            "Save your ${game.displayName} cards as a file, for a backup or a spreadsheet. You can import that file " +
                "again, and files from most other apps: a CSV, or a text with lines like “3x Sol Ring (C21) 263”.",
            style = MaterialTheme.typography.bodyMedium,
            color = TextMuted
        )
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            val flush = PaddingValues(vertical = 8.dp)
            TextButton({ save.launch("${game.name.lowercase()}-collection-${ReleaseDateFilter.todayIso()}.csv") }, contentPadding = flush) { Text("Export") }
            TextButton({ open.launch(arrayOf("*/*")) }, contentPadding = flush) { Text("Import") }
        }
        if (lastImport != null) {
            val day = DateUtils.formatDateTime(LocalContext.current, lastImport.importedAt, DateUtils.FORMAT_SHOW_DATE)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "Last import: ${lastImport.cards} different ${if (lastImport.cards == 1) "card" else "cards"}, $day",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted,
                    modifier = Modifier.weight(1f)
                )
                TextButton(onUndoImport) { Text("Undo") }
            }
        }
    }
}

/** What was found in a file, before any of it is saved. */
@Composable
fun ImportDialog(preview: ImportPreview, onImport: (replace: Boolean) -> Unit, onDismiss: () -> Unit) {
    val found = (preview.cards as? Load.Ready)?.value?.takeIf { it.cards.isNotEmpty() }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = VaultSurface,
        shape = RoundedCornerShape(10.dp),
        title = { Text("Import ${preview.game.displayName} cards", color = TextPrimary) },
        text = {
            when (val cards = preview.cards) {
                Load.Loading -> Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    CircularProgressIndicator(color = VaultAccent)
                    Text("Reading the file…", color = TextSecondary)
                }
                is Load.Failed -> Text(cards.message, color = TextSecondary)
                is Load.Ready -> ImportSummary(cards.value, preview.game)
            }
        },
        confirmButton = {
            if (found == null) {
                TextButton(onDismiss) { Text("Close") }
            } else {
                Column(horizontalAlignment = Alignment.End) {
                    TextButton({ onImport(false) }, enabled = !preview.isSaving) { Text("Add to my collection") }
                    TextButton({ onImport(true) }, enabled = !preview.isSaving) { Text("Use the counts in the file") }
                    TextButton(onDismiss, enabled = !preview.isSaving) { Text("Cancel") }
                }
            }
        }
    )
}

@Composable
private fun ImportSummary(found: CardsInFile, game: TcgGame) {
    val foils = found.cards.sumOf { it.foilQuantity }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            if (found.cards.isEmpty()) "There are no ${game.displayName} cards in this file that we know."
            else "Found ${cardCount(found.cards.sumOf { it.quantity })}, ${found.cards.size} different${if (foils > 0) ", $foils of them foil" else ""}.",
            color = TextPrimary
        )
        if (found.unknown.isNotEmpty()) {
            Text(
                "${if (found.unknown.size == 1) "1 line is" else "${found.unknown.size} lines are"} left out. These cards " +
                    "are unknown, or the file does not say which version they are. Add a set code or card number.",
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary
            )
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 140.dp)) {
                items(found.unknown) { Text(it, style = MaterialTheme.typography.bodySmall, color = TextMuted) }
            }
        }
        if (found.cards.isNotEmpty()) {
            Text(
                "Using the counts in the file sets each card in it to the count it has there, as when you restore a " +
                    "backup. Your other cards stay as they are.",
                style = MaterialTheme.typography.bodyMedium,
                color = TextMuted
            )
        }
    }
}
