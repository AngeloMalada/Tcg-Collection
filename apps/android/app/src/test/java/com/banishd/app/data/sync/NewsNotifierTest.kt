package com.banishd.app.data.sync

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.AlertPercentages
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.data.remote.PortfolioDay
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class NewsNotifierTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val prefs = app.getSharedPreferences("alerts", Context.MODE_PRIVATE)
    private val shown get() = shadowOf(app.getSystemService(NotificationManager::class.java)).allNotifications

    @Test
    fun newsIsShownOnceAndOnlyWhileTurnedOn() = runBlocking {
        WorkManager.initialize(app, Configuration.Builder().build())
        val server = MockWebServer()
        val api = ApiClient(server.url("/").toString())
        val notifier = NewsNotifier(app, prefs)
        val check = suspend { notifier.check { api.news("token", it) } }
        fun answer(cursor: String, vararg notifications: String) =
            server.enqueue(MockResponse().setBody("""{"cursor":"$cursor","notifications":[${notifications.joinToString()}]}"""))

        check()
        notifier.set(true)
        assertFalse(notifier.isOn) // not allowed yet
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        assertTrue(notifier.isOn)
        assertEquals(1, works().size)
        assertEquals(0, server.requestCount)

        answer("4.0.0")
        check()
        assertEquals("/v1/me/news", server.takeRequest().path)
        assertEquals(0, shown.size)

        val prices = """{"title":"2 of your cards","body":"▲ 20% Cat\n▼ 9% Dog","url":"/app/mtg/value","tag":"prices"}"""
        val message = """{"title":"joey","body":"Hi","url":"/app/yugioh/friends/joey/chat","tag":"chat:joey"}"""
        answer("7.2.0", prices, message)
        check()
        assertEquals("/v1/me/news?cursor=4.0.0", server.takeRequest().path)
        assertEquals(setOf("2 of your cards", "joey"), shown.map { it.extras.getString("android.title") }.toSet())
        assertEquals(
            setOf(NewsTarget.Value(TcgGame.MTG), NewsTarget.Chat("joey")),
            shown.map { NewsTarget.of(shadowOf(it.contentIntent).savedIntent.getStringExtra(NewsNotifier.EXTRA_URL)!!) }.toSet()
        )

        // Nobody has to be told of a message in the chat they are looking at.
        notifier.openChat = "joey"
        assertEquals(listOf("2 of your cards"), shown.map { it.extras.getString("android.title") })
        answer("7.3.0", message)
        check()
        assertEquals("/v1/me/news?cursor=7.2.0", server.takeRequest().path)
        assertEquals(1, shown.size)

        notifier.set(false)
        check()
        assertEquals(3, server.requestCount)
        assertEquals(emptyList<WorkInfo>(), works())
        assertEquals(NewsTarget.Friends, NewsTarget.of("/app/yugioh/friends"))
        assertEquals(NewsTarget.Card(TcgGame.MTG, "mtg:c21:1"), NewsTarget.of("/app/mtg/card/mtg%3Ac21%3A1"))
        server.shutdown()
    }

    private fun works() = WorkManager.getInstance(app).getWorkInfosForUniqueWork("news").get().filter { !it.state.isFinished }

    @Test
    fun pricesAndAlertsAreReadAndSet() = runBlocking {
        val server = MockWebServer()
        val api = ApiClient(server.url("/").toString())
        server.enqueue(MockResponse().setBody("""{"price":{"amount":2,"from":false},"week":null,"month":1.5,"history":[{"day":"2026-12-25","value":2}]}"""))
        val prices = api.fetchCardPrices("token", "mtg:c21:1")
        assertEquals("/v1/me/cards/mtg:c21:1/prices", server.takeRequest().path)
        assertEquals(CardPrice(2.0, false), prices.price)
        assertEquals(listOf(PortfolioDay("2026-12-25", 2.0)), prices.history)

        server.enqueue(MockResponse().setBody("""{"ok":true}"""))
        api.setAlerts("token", AlertPercentages(15, null))
        assertEquals("""{"collection":15,"wants":null}""", server.takeRequest().body.readUtf8())

        server.enqueue(
            MockResponse().setBody(
                """{"collection":15,"wants":null,"pushKey":"k","alerts":[{"id":3,"day":"2026-12-25","source":"WANTS","game":"MTG",
                "cardName":"Cat","foil":false,"from":1,"to":2,"card":null}]}"""
            )
        )
        val alerts = api.fetchAlerts("token")
        assertEquals(AlertPercentages(15, null), alerts.percentages)
        assertEquals("Cat", alerts.alerts.single().cardName)
        server.shutdown()
    }
}
