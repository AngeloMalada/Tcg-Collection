package com.banishd.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultSurface

enum class Trouble(val label: String) { REPORT("Report"), BLOCK("Block") }

/** What to do when [name] is trouble. */
@Composable
fun TroubleMenu(name: String, onChoose: (Trouble) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { isOpen = true }) {
            Icon(Icons.Default.MoreVert, contentDescription = "More about $name", tint = TextMuted)
        }
        DropdownMenu(expanded = isOpen, onDismissRequest = { isOpen = false }) {
            for (trouble in Trouble.entries) {
                DropdownMenuItem(text = { Text("${trouble.label} $name…") }, onClick = { isOpen = false; onChoose(trouble) })
            }
        }
    }
}

/** Asks before blocking someone, or for what is wrong with them. */
@Composable
fun TroubleDialog(
    name: String,
    trouble: Trouble,
    isBusy: Boolean,
    onBlock: () -> Unit,
    onReport: (reason: String, blocks: Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    var reason by rememberSaveable { mutableStateOf("") }
    var blocks by rememberSaveable { mutableStateOf(true) }
    val isReport = trouble == Trouble.REPORT
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = VaultSurface,
        shape = RoundedCornerShape(10.dp),
        title = { Text(if (isReport) "Report $name" else "Block $name?", color = TextPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (isReport) {
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it.take(LONGEST_REASON) },
                        label = { Text("What is wrong?") },
                        placeholder = { Text("Insults, spam, a scam…") },
                        minLines = 3,
                        maxLines = 6,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text(
                        "We get this together with the last messages $name wrote to you. $name is not told.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextMuted
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .toggleable(value = blocks, role = Role.Checkbox) { blocks = it },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Checkbox(checked = blocks, onCheckedChange = null)
                        Text("Block $name too", color = TextPrimary)
                    }
                } else {
                    Text(
                        "You will no longer be friends, and $name can neither write to you, find you nor see the lists you " +
                            "shared with them. $name is not told. You can unblock them under Friends.",
                        color = TextSecondary
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { if (isReport) onReport(reason.trim(), blocks) else onBlock() },
                enabled = !isBusy && (!isReport || reason.isNotBlank())
            ) {
                Text(trouble.label, color = MaterialTheme.colorScheme.error)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

/** The server's limit too. */
private const val LONGEST_REASON = 1000
