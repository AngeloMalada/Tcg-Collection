package com.sidedecked.app.data.remote

import android.content.Context
import com.clerk.api.Clerk
import com.clerk.api.ClerkConfigurationOptions
import com.clerk.api.network.serialization.ClerkResult
import com.clerk.api.session.GetTokenOptions
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import java.io.IOException

/** Being signed in on this device, separate so tests can stand in for it. */
interface Session {
    val isActive: Boolean

    /**
     * A token for the backend, or null when nobody is signed in any more. Fails without a connection.
     * It names the user as they were when it was made, so ask for a [fresh] one after a change.
     */
    suspend fun token(fresh: Boolean = false): String?

    /** Signs out, also without a connection. */
    suspend fun end()
}

/** Clerk, where people sign in with Google, Discord or Microsoft (ui/screens/AccountUi.kt). */
object ClerkSession : Session {
    /** Of the development instance. Publishable keys are public; this one also names the instance. */
    private const val PUBLISHABLE_KEY = "pk_test_YWNjZXB0ZWQtY2hlZXRhaC0xNjgyLmNsZXJrLmFjY291bnRzLmRldiQ"
    private const val START_TIMEOUT_MS = 15_000L

    /** Call once, when the app starts. */
    fun initialize(context: Context) =
        Clerk.initialize(context, PUBLISHABLE_KEY, ClerkConfigurationOptions(telemetryEnabled = false))

    override val isActive: Boolean get() = Clerk.session != null

    override suspend fun token(fresh: Boolean): String? {
        withTimeoutOrNull(START_TIMEOUT_MS) { Clerk.isInitialized.first { it } } ?: throw IOException("Clerk is not ready")
        if (!isActive) return null
        return when (val result = Clerk.auth.getToken(GetTokenOptions(skipCache = fresh))) {
            is ClerkResult.Success -> result.value
            // Clerk drops a session that has ended. If it is still there, only the request failed.
            is ClerkResult.Failure -> if (isActive) throw IOException("No session token", result.throwable) else null
        }
    }

    override suspend fun end() {
        Clerk.auth.signOut()
    }
}
