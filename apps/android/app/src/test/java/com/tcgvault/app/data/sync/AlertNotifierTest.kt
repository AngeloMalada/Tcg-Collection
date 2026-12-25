package com.tcgvault.app.data.sync

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.AlertPercentages
import com.tcgvault.app.data.remote.ApiClient
import com.tcgvault.app.data.remote.CardPrice
import com.tcgvault.app.data.remote.PortfolioDay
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
class AlertNotifierTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val prefs = app.getSharedPreferences("alerts", Context.MODE_PRIVATE)
    private val shown get() = shadowOf(app.getSystemService(NotificationManager::class.java)).allNotifications

    @Test
    fun newAlertsAreShownOnceAndOnlyWhileTurnedOn() = runBlocking {
        WorkManager.initialize(app, Configuration.Builder().build())
        val server = MockWebServer()
        val api = ApiClient(server.url("/").toString())
        val notifier = AlertNotifier(app, prefs)
        val check = suspend { notifier.check { api.fetchAlertNews("token", it) } }

        check()
        notifier.set(true, last = 4)
        assertFalse(notifier.isOn) // not allowed yet
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        assertTrue(notifier.isOn)
        assertEquals(1, works().size)
        assertEquals(0, server.requestCount)

        server.enqueue(
            MockResponse().setBody("""{"last":7,"notification":{"title":"2 of your cards","body":"▲ 20% Cat\n▼ 9% Dog","url":"/app/mtg/value"}}""")
        )
        check()
        assertEquals("/v1/me/alerts/news?after=4", server.takeRequest().path)
        val notification = shown.single()
        assertEquals("2 of your cards", notification.extras.getString("android.title"))
        val opens: Intent = shadowOf(notification.contentIntent).savedIntent
        assertEquals(TcgGame.MTG.name, opens.getStringExtra(AlertNotifier.EXTRA_VALUE_OF))

        server.enqueue(MockResponse().setBody("""{"last":7,"notification":null}"""))
        check()
        assertEquals("/v1/me/alerts/news?after=7", server.takeRequest().path)

        notifier.set(false)
        check()
        assertEquals(2, server.requestCount)
        assertEquals(emptyList<WorkInfo>(), works())
        server.shutdown()
    }

    private fun works() = WorkManager.getInstance(app).getWorkInfosForUniqueWork("price-alerts").get().filter { !it.state.isFinished }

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
