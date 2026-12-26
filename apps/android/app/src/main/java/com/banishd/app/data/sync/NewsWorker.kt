package com.banishd.app.data.sync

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
import com.banishd.app.MainActivity
import com.banishd.app.R
import com.banishd.app.BanishdApp
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.News
import com.banishd.app.data.remote.NewsNotification
import java.io.IOException
import java.net.URLDecoder
import java.util.concurrent.TimeUnit

/** What a notification is about, and opens. */
sealed interface NewsTarget {
    data class Value(val game: TcgGame) : NewsTarget
    data class Chat(val name: String) : NewsTarget
    data object Friends : NewsTarget

    /** A card whose price the user waited for. */
    data class Card(val game: TcgGame, val id: String) : NewsTarget

    companion object {
        private val CHAT = Regex(".*/friends/([^/]+)/chat")
        private val CARD = Regex(".*/(yugioh|mtg)/card/([^/?]+)")

        /** From where the notification leads in the web app. */
        fun of(url: String): NewsTarget = when {
            CHAT.matches(url) -> Chat(URLDecoder.decode(CHAT.find(url)!!.groupValues[1], "UTF-8"))
            url.endsWith("/friends") -> Friends
            CARD.matches(url) -> {
                val (game, id) = CARD.find(url)!!.destructured
                Card(if (game == "mtg") TcgGame.MTG else TcgGame.YUGIOH, URLDecoder.decode(id, "UTF-8"))
            }
            else -> Value(if (url.contains("/mtg/")) TcgGame.MTG else TcgGame.YUGIOH)
        }
    }
}

/**
 * Notifications about prices, friends and their messages. The server knows what is new (apps/api/src/news.ts);
 * this device asks it now and then, also while the app is closed.
 */
class NewsNotifier(private val context: Context, private val prefs: SharedPreferences) {
    private val manager = NotificationManagerCompat.from(context)

    /** With whom the chat on the screen is: their messages need no notification. */
    @Volatile
    var openChat: String? = null
        set(name) {
            field = name
            if (name != null) manager.cancel("chat:$name", NOTIFICATION_ID)
        }

    /** Whether this device should notify, and may. */
    val isOn: Boolean get() = prefs.getBoolean(KEY_ON, false) && isAllowed

    val isAllowed: Boolean
        get() = manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 || hasPermission())

    private fun hasPermission() =
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    /** Starts notifying of what is new from now on, or stops. */
    fun set(on: Boolean) {
        prefs.edit().putBoolean(KEY_ON, on).remove(KEY_CURSOR).apply()
        if (on) schedule() else WorkManager.getInstance(context).cancelUniqueWork(WORK)
    }

    /** Makes sure that this device keeps asking, as earlier versions of the app did less often. */
    fun resume() {
        if (prefs.getBoolean(KEY_ON, false)) schedule()
    }

    private fun schedule() {
        val request = PeriodicWorkRequestBuilder<NewsWorker>(EVERY_MINUTES, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        val work = WorkManager.getInstance(context)
        work.cancelUniqueWork(OLD_WORK)
        work.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /** Shows what is new, asking with [news] for what came after the answer with a cursor. */
    suspend fun check(news: suspend (cursor: String?) -> News) {
        if (!isOn) return
        val (cursor, notifications) = news(prefs.getString(KEY_CURSOR, null))
        notifications.forEach(::show)
        prefs.edit().putString(KEY_CURSOR, cursor).apply()
    }

    @SuppressLint("MissingPermission") // see check()
    private fun show(notification: NewsNotification) {
        val target = NewsTarget.of(notification.url)
        if (target is NewsTarget.Chat && target.name == openChat) return
        val (channel, name) = when (target) {
            is NewsTarget.Value -> "price-alerts" to "Price alerts"
            is NewsTarget.Chat -> "messages" to "Messages"
            is NewsTarget.Card -> "target-prices" to "Target prices"
            NewsTarget.Friends -> "friends" to "Friend requests"
        }
        val importance =
            if (target is NewsTarget.Chat) NotificationManagerCompat.IMPORTANCE_HIGH else NotificationManagerCompat.IMPORTANCE_DEFAULT
        manager.createNotificationChannel(NotificationChannelCompat.Builder(channel, importance).setName(name).build())
        val open = Intent(context, MainActivity::class.java)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_URL, notification.url)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        // A code of its own, or it would take the place of what another notification opens.
        val onTap = PendingIntent.getActivity(context, notification.tag.hashCode(), open, flags)
        manager.notify(
            notification.tag,
            NOTIFICATION_ID,
            NotificationCompat.Builder(context, channel)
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
        /** Tells [MainActivity] what to open, for [NewsTarget.of]. */
        const val EXTRA_URL = "com.banishd.app.NEWS_URL"
        private const val KEY_ON = "on"
        private const val KEY_CURSOR = "cursor"
        private const val WORK = "news"
        private const val OLD_WORK = "price-alerts"
        private const val NOTIFICATION_ID = 1

        /** As often as Android allows. */
        private const val EVERY_MINUTES = 15L
    }
}

class NewsWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as BanishdApp
        return try {
            app.newsNotifier.check { cursor -> app.syncManager.asUser { app.api.news(it, cursor) }.getOrThrow() }
            Result.success()
        } catch (_: SyncException) {
            Result.success() // signed out
        } catch (_: IOException) {
            Result.success() // the next time will do
        }
    }
}
