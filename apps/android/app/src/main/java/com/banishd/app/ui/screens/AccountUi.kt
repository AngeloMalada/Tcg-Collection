package com.banishd.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultOnPrimary
import com.banishd.app.ui.theme.VaultPrimary
import com.clerk.api.Clerk
import com.clerk.api.ui.ClerkColors
import com.clerk.api.ui.ClerkTheme
import com.clerk.ui.auth.AuthView
import com.clerk.ui.userprofile.UserProfileView
import com.banishd.app.data.sync.AccountState
import com.banishd.app.data.sync.SyncStatus
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextMuted
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultBackground
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.theme.VaultSurfaceElevated
import com.banishd.app.ui.viewmodel.AccountFormState
import java.text.DateFormat
import java.util.Date

/** The account card on the Settings screen: who is signed in and whether everything is saved. */
@Composable
fun AccountSettings(
    account: AccountState,
    sync: SyncStatus,
    onSignIn: () -> Unit,
    onManage: () -> Unit,
    onSyncNow: () -> Unit,
    onSignOut: () -> Unit,
    onDelete: () -> Unit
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
        if (account is AccountState.SignedIn) {
            AccountDetails(account.username)
        } else {
            Text(title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
        }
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
                    TextButton(onManage, contentPadding = flush) { Text("Manage account") }
                    TextButton(onSyncNow, enabled = !sync.isSyncing, contentPadding = flush) { Text("Sync now") }
                    TextButton(onSignOut, contentPadding = flush) { Text("Sign out") }
                }
            }
        }
        if (account is AccountState.SignedIn) {
            TextButton(onDelete, contentPadding = PaddingValues(vertical = 8.dp)) {
                Text("Delete account…", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun AccountDetails(username: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AccountPicture(size = 56.dp)
        Text(username, style = MaterialTheme.typography.titleLarge, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    val user by Clerk.userFlow.collectAsState()
    Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        AccountDetail("Email", user?.primaryEmailAddress?.emailAddress)
        AccountDetail(
            "Signs in with",
            user?.verifiedExternalAccounts
                ?.map { it.provider.removePrefix("oauth_").replaceFirstChar(Char::uppercase) }
                ?.distinct()?.joinToString()
        )
        AccountDetail("Member since", user?.createdAt?.let { DateFormat.getDateInstance(DateFormat.LONG).format(Date(it)) })
    }
}

@Composable
private fun AccountDetail(label: String, value: String?) {
    if (value.isNullOrEmpty()) return // not known without a connection
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = TextMuted)
        Text(
            value,
            Modifier.weight(1f),
            style = MaterialTheme.typography.bodyMedium,
            color = TextPrimary,
            textAlign = TextAlign.End
        )
    }
}

/** The picture of whoever is signed in, over an icon for when there is none. */
@Composable
fun AccountPicture(size: Dp, contentDescription: String? = null, ring: Color = SubtleBorder) {
    val user by Clerk.userFlow.collectAsState()
    Box(
        modifier = Modifier.size(size).clip(CircleShape).background(VaultSurfaceElevated).border(1.5.dp, ring, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        Icon(Icons.Default.Person, contentDescription, Modifier.size(size * 0.6f), tint = TextSecondary)
        user?.imageUrl?.let { url ->
            AsyncImage(
                model = url,
                contentDescription = null,
                modifier = Modifier.matchParentSize().padding(1.5.dp).clip(CircleShape),
                contentScale = ContentScale.Crop
            )
        }
    }
}

/**
 * Clerk's sign-in screen, which also makes accounts, and then joining this device to the account.
 * [knownUsername] is set when a session has to be renewed.
 */
@Composable
fun SignInScreen(
    form: AccountFormState,
    knownUsername: String?,
    onSignedIn: () -> Unit,
    onRetry: () -> Unit,
    onDismiss: () -> Unit
) {
    ClerkWindow(onDismiss) {
        when {
            form.error != null -> AccountProblem(form.error, "Try again", onRetry, onDismiss)
            form.isBusy -> CircularProgressIndicator(color = VaultAccent)
            else -> AuthView(
                clerkTheme = clerkTheme(),
                logo = {
                    Text(
                        text = if (knownUsername != null) {
                            "Sign in as $knownUsername to keep syncing this collection."
                        } else {
                            "Keeps your collection backed up and the same on every device."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextSecondary,
                        textAlign = TextAlign.Center
                    )
                },
                onDismiss = onDismiss,
                onAuthComplete = onSignedIn
            )
        }
    }
}

/** Clerk's screen for the account itself: picture, username, email addresses, connected accounts and devices. */
@Composable
fun ProfileScreen(onDismiss: () -> Unit) {
    ClerkWindow(onDismiss) {
        val user by Clerk.userFlow.collectAsState()
        // It can also be used to sign out, and then has nothing left to show.
        if (user == null) LaunchedEffect(Unit) { onDismiss() } else UserProfileView(clerkTheme(), onDismiss = onDismiss)
    }
}

/** A window of its own, as signing in also opens from sheets. Shows [content] once Clerk has started. */
@Composable
private fun ClerkWindow(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(onDismiss, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Box(
            modifier = Modifier.fillMaxSize().background(VaultBackground).safeDrawingPadding(),
            contentAlignment = Alignment.Center
        ) {
            val isReady by Clerk.isInitialized.collectAsState()
            val startProblem by Clerk.initializationError.collectAsState()
            when {
                isReady -> content()
                startProblem != null ->
                    AccountProblem("Could not reach the server. Check your connection.", null, {}, onDismiss)
                else -> CircularProgressIndicator(color = VaultAccent)
            }
        }
    }
}

@Composable
private fun AccountProblem(message: String, action: String?, onAction: () -> Unit, onDismiss: () -> Unit) {
    Column(
        modifier = Modifier.padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(message, style = MaterialTheme.typography.bodyLarge, color = TextPrimary, textAlign = TextAlign.Center)
        if (action != null) TextButton(onAction) { Text(action) }
        TextButton(onDismiss) { Text("Close") }
    }
}

@Composable
private fun clerkTheme() = ClerkTheme(
    colors = ClerkColors(
        primary = VaultPrimary,
        primaryForeground = VaultOnPrimary,
        background = VaultBackground,
        foreground = TextPrimary,
        mutedForeground = TextSecondary,
        input = VaultSurface,
        inputForeground = TextPrimary,
        muted = VaultSurfaceElevated,
        border = SubtleBorder,
        neutral = TextMuted,
        ring = TextMuted,
        secondaryButtonBackground = VaultSurface,
        secondaryButtonForeground = TextPrimary
    )
)

@Composable
fun DeleteAccountDialog(form: AccountFormState, onDelete: () -> Unit, onCancel: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = VaultSurface,
        shape = RoundedCornerShape(10.dp),
        title = { Text("Delete account?", color = TextPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "This deletes your account with your whole collection, your lists, decks, favourites and value " +
                        "history, on every device you are signed in on. It cannot be undone.",
                    color = TextSecondary
                )
                form.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(onDelete, enabled = !form.isBusy) {
                Text(if (form.isBusy) "Deleting…" else "Delete everything", color = MaterialTheme.colorScheme.error)
            }
        },
        dismissButton = { TextButton(onCancel, enabled = !form.isBusy) { Text("Keep it") } }
    )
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
