package com.tcgvault.app.data.sync

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.tcgvault.app.MainActivity
import com.tcgvault.app.R
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.AlertNews
import com.tcgvault.app.data.remote.AlertNotification
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Notifications about price changes. The server finds them once a day (apps/api/src/alerts.ts); this
 * device asks for them every few hours, also while the app is closed.
 */
class AlertNotifier(private val context: Context, private val prefs: SharedPreferences) {
    private val manager = NotificationManagerCompat.from(context)

    /** Whether this device should notify, and may. */
    val isOn: Boolean get() = prefs.getBoolean(KEY_ON, false) && isAllowed

    val isAllowed: Boolean
        get() = manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 || hasPermission())

    private fun hasPermission() =
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    /** Starts notifying of alerts after the one with the id [last], or stops. */
    fun set(on: Boolean, last: Int = 0) {
        prefs.edit().putBoolean(KEY_ON, on).putInt(KEY_LAST, maxOf(last, prefs.getInt(KEY_LAST, 0))).apply()
        val work = WorkManager.getInstance(context)
        if (!on) {
            work.cancelUniqueWork(WORK)
            return
        }
        val request = PeriodicWorkRequestBuilder<AlertWorker>(EVERY_HOURS, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        work.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /** Shows what is new, asking with [news] for what came after an alert. */
    suspend fun check(news: suspend (after: Int) -> AlertNews) {
        if (!isOn) return
        val (last, notification) = news(prefs.getInt(KEY_LAST, 0))
        if (notification != null) show(notification)
        prefs.edit().putInt(KEY_LAST, last).apply()
    }

    @SuppressLint("MissingPermission") // see check()
    private fun show(notification: AlertNotification) {
        manager.createNotificationChannel(
            NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT).setName("Price alerts").build()
        )
        val game = if (notification.url.contains("/mtg/")) TcgGame.MTG else TcgGame.YUGIOH
        val open = Intent(context, MainActivity::class.java)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_VALUE_OF, game.name)
        val onTap = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        manager.notify(
            NOTIFICATION_ID,
            NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(notification.title)
                .setContentText(notification.body.lineSequence().first())
                .setStyle(NotificationCompat.BigTextStyle().bigText(notification.body))
                .setContentIntent(onTap)
                .setAutoCancel(true)
                .build()
        )
    }

    companion object {
        /** Asks [MainActivity] for the collection value of the [TcgGame] with this name. */
        const val EXTRA_VALUE_OF = "com.tcgvault.app.VALUE_OF"
        private const val KEY_ON = "on"
        private const val KEY_LAST = "last_alert"
        private const val WORK = "price-alerts"
        private const val CHANNEL = "price-alerts"
        private const val NOTIFICATION_ID = 1
        private const val EVERY_HOURS = 4L
    }
}

class AlertWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as TcgVaultApp
        return try {
            app.alertNotifier.check { after -> app.syncManager.asUser { app.api.fetchAlertNews(it, after) }.getOrThrow() }
            Result.success()
        } catch (_: SyncException) {
            Result.success() // signed out
        } catch (_: IOException) {
            if (runAttemptCount < 3) Result.retry() else Result.success() // the next time will do
        }
    }
}
