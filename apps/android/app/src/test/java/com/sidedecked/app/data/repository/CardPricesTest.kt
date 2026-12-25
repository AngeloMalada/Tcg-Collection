package com.sidedecked.app.data.repository

import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiClient
import com.sidedecked.app.data.remote.CardPrice
import com.sidedecked.app.data.remote.PriceRequest
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CardPricesTest {
    private val server = MockWebServer()
    private var time = 1L
    private val prices = CardPrices(ApiClient(server.url("/").toString())) { time }
    private val printing = PriceRequest("ygo:RA02:1", "Guardian Chimera", false)
    private val anyVersion = PriceRequest(null, "Guardian Chimera", false)

    @After
    fun tearDown() = server.shutdown()

    private fun find(vararg cards: PriceRequest, until: (Map<PriceRequest, CardPrice>) -> Boolean) =
        runBlocking { withTimeout(10_000) { prices.observe(TcgGame.YUGIOH, cards.toList()).first(until) } }

    @Test
    fun pricesAreAskedForOnceADay() {
        server.enqueue(MockResponse().setBody("""{"prices":[{"amount":0.59,"from":true},null]}"""))
        val found = find(printing, anyVersion) { it.isNotEmpty() }
        assertEquals(mapOf(printing to CardPrice(0.59, true)), found)
        assertTrue(server.takeRequest().body.readUtf8().contains("""{"cardId":null,"name":"Guardian Chimera","foil":false}"""))

        // Only what had no price yet is asked for again, after a while.
        time += 120_000
        server.enqueue(MockResponse().setBody("""{"prices":[{"amount":0.1,"from":true}]}"""))
        assertEquals(CardPrice(0.1, true), find(printing, anyVersion) { it.size == 2 }[anyVersion])
        assertTrue(!server.takeRequest().body.readUtf8().contains("ygo:RA02:1"))
        find(printing, anyVersion) { it.size == 2 }
        assertEquals(2, server.requestCount)
    }

    @Test
    fun withoutAConnectionThereAreNone() {
        server.shutdown()
        assertEquals(emptyMap<PriceRequest, CardPrice>(), find(printing) { true })
    }

    @Test
    fun severalPrintingsCostWhatTheCheapestDoes() {
        assertEquals(CardPrice(1.0, true), CardPrices.cheapest(listOf(CardPrice(2.0, false), null, CardPrice(1.0, false))))
        assertEquals(CardPrice(2.0, false), CardPrices.cheapest(listOf(CardPrice(2.0, false))))
        assertEquals(null, CardPrices.cheapest(listOf(null)))
    }
}
