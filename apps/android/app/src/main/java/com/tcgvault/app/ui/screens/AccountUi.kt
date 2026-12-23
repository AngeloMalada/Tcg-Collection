package com.tcgvault.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.tcgvault.app.data.sync.AccountState
import com.tcgvault.app.data.sync.SyncStatus
import com.tcgvault.app.ui.theme.TextMuted
import com.tcgvault.app.ui.theme.TextPrimary
import com.tcgvault.app.ui.theme.TextSecondary
import com.tcgvault.app.ui.theme.VaultAccentWhite
import com.tcgvault.app.ui.theme.VaultBackground
import com.tcgvault.app.ui.theme.VaultSurface
import com.tcgvault.app.ui.viewmodel.AccountFormState
import java.text.DateFormat
import java.util.Date

/** The account card on the Settings screen: who is signed in and whether everything is saved. */
@Composable
fun AccountSettings(
    account: AccountState,
    sync: SyncStatus,
    onSignIn: () -> Unit,
    onSyncNow: () -> Unit,
    onSignOut: () -> Unit
) {
    val (title, description) = when (account) {
        AccountState.Loading -> "Account" to "…"
        AccountState.SignedOut -> "Not signed in" to
            "Your collection is only on this device. Sign in to back it up and use it on your other devices and the web."
        is AccountState.SignInAgain -> account.username to
            "Your session has ended. Sign in again to keep your collection backed up."
        is AccountState.SignedIn -> account.username to when {
            sync.isSyncing -> "Syncing…"
            sync.error != null -> "Not synced: ${sync.error}"
            sync.lastSyncedAt != null ->
                "Synced at ${DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(sync.lastSyncedAt))}"
            else -> "Waiting to sync"
        }
    }
    Column(modifier = Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 4.dp)) {
        Text(title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
        Text(description, style = MaterialTheme.typography.bodyMedium, color = TextMuted)
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            val flush = PaddingValues(vertical = 8.dp) // lines the button text up with the text above
            when (account) {
                AccountState.Loading -> Unit
                AccountState.SignedOut -> TextButton(onSignIn, contentPadding = flush) { Text("Sign in") }
                is AccountState.SignInAgain -> {
                    TextButton(onSignIn, contentPadding = flush) { Text("Sign in") }
                    TextButton(onSignOut, contentPadding = flush) { Text("Remove from this device") }
                }
                is AccountState.SignedIn -> {
                    TextButton(onSyncNow, enabled = !sync.isSyncing, contentPadding = flush) { Text("Sync now") }
                    TextButton(onSignOut, contentPadding = flush) { Text("Sign out") }
                }
            }
        }
    }
}

/** Sign in or create an account. [knownUsername] is set when a session has to be renewed. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountSheet(
    form: AccountFormState,
    knownUsername: String?,
    onSubmit: (username: String, password: String, createAccount: Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    var createAccount by remember { mutableStateOf(knownUsername == null) }
    var username by remember { mutableStateOf(knownUsername.orEmpty()) }
    var password by remember { mutableStateOf("") }
    val canSubmit = username.isNotBlank() && password.isNotEmpty() && !form.isBusy
    val submit = { if (canSubmit) onSubmit(username, password, createAccount) }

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
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = if (createAccount) "Create an account" else "Sign in",
                style = MaterialTheme.typography.titleLarge,
                color = TextPrimary
            )
            Text(
                text = "Backs up your collection and keeps it the same on every device and on the web. " +
                    "Cards already on this device are kept." +
                    if (createAccount) " There is no password reset, so keep your password somewhere safe." else "",
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary
            )
            OutlinedTextField(
                value = username,
                onValueChange = { username = it },
                label = { Text("Username") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrect = false,
                    imeAction = ImeAction.Next
                ),
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text(if (createAccount) "Password (8 characters or more)" else "Password") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                isError = form.error != null,
                supportingText = form.error?.let { { Text(it) } },
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = submit,
                enabled = canSubmit,
                shape = RoundedCornerShape(8.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = VaultAccentWhite,
                    contentColor = VaultBackground
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = if (form.isBusy) "One moment…" else if (createAccount) "Create account" else "Sign in",
                    fontWeight = FontWeight.SemiBold
                )
            }
            TextButton(onClick = { createAccount = !createAccount }, modifier = Modifier.fillMaxWidth()) {
                Text(if (createAccount) "I already have an account" else "Create a new account")
            }
        }
    }
}

/** Asked when the last changes could not be uploaded before signing out. */
@Composable
fun SignOutAnywayDialog(problem: String, onSignOut: () -> Unit, onCancel: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = VaultSurface,
        shape = RoundedCornerShape(10.dp),
        title = { Text("Changes not saved", color = TextPrimary) },
        text = {
            Text(
                "$problem\n\nSigning out now removes the collection from this device, and changes that were " +
                    "never synced are lost.",
                color = TextSecondary
            )
        },
        confirmButton = { TextButton(onClick = onSignOut) { Text("Sign out anyway") } },
        dismissButton = { TextButton(onClick = onCancel) { Text("Stay signed in") } }
    )
}
