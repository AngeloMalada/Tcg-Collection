package com.sidedecked.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.InputChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.model.CardListType
import com.sidedecked.app.data.model.cardCount
import com.sidedecked.app.ui.components.VaultSearchBar
import com.sidedecked.app.ui.theme.TextMuted
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.theme.VaultAccentWhite
import com.sidedecked.app.ui.theme.VaultBackground
import com.sidedecked.app.ui.theme.VaultEmerald
import com.sidedecked.app.ui.theme.VaultSurface
import com.sidedecked.app.ui.viewmodel.ListFormState

private const val MAX_NAME_LENGTH = 60 // the backend's limit too

/** Makes a new list, or changes or deletes an existing one. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ListFormSheet(
    form: ListFormState,
    isSignedIn: Boolean,
    onLoadPeople: () -> Unit,
    onSearchPeople: (String) -> Unit,
    onTogglePerson: (String) -> Unit,
    onSignIn: () -> Unit,
    onSave: (name: String, type: CardListType, isPublic: Boolean, missingOnly: Boolean) -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit
) {
    var name by rememberSaveable { mutableStateOf(form.list?.name ?: form.deck?.deck?.name.orEmpty().take(MAX_NAME_LENGTH)) }
    var type by rememberSaveable { mutableStateOf(form.list?.type ?: CardListType.WANT) }
    var isPublic by rememberSaveable { mutableStateOf(form.list?.isPublic ?: false) }
    var missingOnly by rememberSaveable { mutableStateOf(false) }
    val deckCards = form.deck?.let { if (missingOnly) it.missing else it.total }
    var isDeleting by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(isSignedIn) { if (isSignedIn) onLoadPeople() }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text(
                text = if (form.list != null) "Edit list" else if (form.deck != null) "New list from deck" else "New list",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold
            )
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(MAX_NAME_LENGTH) },
                label = { Text("Name") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                modifier = Modifier.fillMaxWidth()
            )
            form.deck?.let { deck ->
                Choice(
                    label = "Which cards?",
                    options = listOf(false to "Whole deck", true to "Only missing cards"),
                    selected = missingOnly,
                    explanation = when {
                        !missingOnly -> "All ${cardCount(deck.total)}" +
                            if (deck.game == TcgGame.YUGIOH) ", with the extra and side deck" else ""
                        deck.missing > 0 -> "The ${cardCount(deck.missing)} you do not own yet. " +
                            "Cards you add to your collection leave the list by themselves."
                        else -> "You own every card of this deck"
                    },
                    onSelect = { missingOnly = it }
                )
            }
            Choice(
                label = "What is it for?",
                options = CardListType.entries.map { it to it.shortLabel },
                selected = type,
                explanation = type.explanation,
                onSelect = { type = it }
            )
            if (isSignedIn) {
                Choice(
                    label = "Who can see it?",
                    options = listOf(false to "Private", true to "Public"),
                    selected = isPublic,
                    explanation = if (isPublic) "Your friends, and everyone with the link, also without an account"
                    else "Only you and the people you choose",
                    onSelect = { isPublic = it }
                )
                if (!isPublic) PeoplePicker(form, onLoadPeople, onSearchPeople, onTogglePerson)
            } else {
                Column {
                    Note("Only you can see this list. Sign in to share it with others or make it public.")
                    TextButton(onClick = onSignIn) { Text("Sign in") }
                }
            }
            Button(
                onClick = { onSave(name, type, isPublic, missingOnly) },
                enabled = name.isNotBlank() && !form.isSaving && deckCards != 0,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 46.dp),
                shape = RoundedCornerShape(8.dp),
                colors = ButtonDefaults.buttonColors(containerColor = VaultAccentWhite, contentColor = VaultBackground)
            ) {
                Text(
                    text = when {
                        form.isSaving -> "Saving…"
                        form.list != null -> "Save"
                        deckCards != null && deckCards > 0 -> "Create list with ${cardCount(deckCards)}"
                        else -> "Create list"
                    },
                    fontWeight = FontWeight.SemiBold
                )
            }
            if (form.list != null) {
                TextButton(onClick = { isDeleting = true }, modifier = Modifier.fillMaxWidth()) {
                    Text("Delete list…", color = MaterialTheme.colorScheme.error)
                }
            }
        }
    }

    if (isDeleting) {
        AlertDialog(
            onDismissRequest = { isDeleting = false },
            containerColor = VaultSurface,
            title = { Text("Delete this list?") },
            text = { Text("The list goes with all cards on it. Your collection stays as it is.") },
            confirmButton = {
                TextButton(onClick = onDelete) { Text("Delete list", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { isDeleting = false }) { Text("Keep it") } }
        )
    }
}

@Composable
private fun <T> Choice(
    label: String,
    options: List<Pair<T, String>>,
    selected: T,
    explanation: String,
    onSelect: (T) -> Unit
) {
    Column {
        Text(label, style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((value, name) in options) {
                FilterChip(selected = value == selected, onClick = { onSelect(value) }, label = { Text(name) })
            }
        }
        Note(explanation)
    }
}

@Composable
private fun Note(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = TextMuted)

/** Chooses other users by name. */
@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
private fun PeoplePicker(
    form: ListFormState,
    onRetry: () -> Unit,
    onSearch: (String) -> Unit,
    onToggle: (String) -> Unit
) {
    val chosen = form.people
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Share with", style = MaterialTheme.typography.labelLarge)
        if (chosen == null) {
            Note(form.peopleError ?: "Loading who you share it with…")
            if (form.peopleError != null) TextButton(onClick = onRetry) { Text("Try again") }
            return@Column
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (name in chosen) {
                InputChip(
                    selected = true,
                    onClick = { onToggle(name) },
                    label = { Text(name) },
                    trailingIcon = {
                        Icon(Icons.Default.Close, contentDescription = "Stop sharing", modifier = Modifier.size(16.dp))
                    }
                )
            }
        }
        VaultSearchBar(query = form.query, onQueryChange = onSearch, placeholder = "Find people by username...")
        val found = form.found
        when {
            found == null -> Note(form.searchError ?: "Loading…")
            found.isEmpty() && form.query.isBlank() -> Note("Nobody else is here yet.")
            found.isEmpty() -> Note("Nobody is called \"${form.query.trim()}\".")
            else -> for (name in found.take(6)) { // searching finds the rest
                val isChosen = name in chosen
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .toggleable(value = isChosen, role = Role.Checkbox) { onToggle(name) }
                        .padding(horizontal = 8.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(name, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                    if (isChosen) {
                        Icon(Icons.Default.Check, contentDescription = null, tint = VaultEmerald, modifier = Modifier.size(20.dp))
                    }
                }
            }
        }
    }
}
