package com.sidedecked.app.data.remote

import com.sidedecked.app.ui.screens.parsePrice
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Test

class PurchasesTest {
    @Test
    fun purchasesAreReadAndChanged() = runBlocking {
        val server = MockWebServer()
        val api = ApiClient(server.url("/").toString())
        fun answer(body: String) = server.enqueue(MockResponse().setBody(body))
        val id = "ygo:LOB:89631139-ultra-rare"

        answer("""{"purchases":[{"id":4,"copies":2,"price":1.5}],"profit":{"copies":2,"paid":3,"worth":5,"change":2}}""")
        assertEquals(CardPurchases(listOf(Purchase(4, 2, 1.5)), CardProfit(2, 3.0, 5.0, 2.0)), api.fetchPurchases("token", id))
        assertEquals("/v1/me/cards/$id/purchases", server.takeRequest().path)

        answer("""{"ok":true}""")
        api.addPurchase("token", id, 3, 0.25)
        val added = server.takeRequest()
        assertEquals("POST /v1/me/cards/$id/purchases", "${added.method} ${added.path}")
        assertEquals("""{"copies":3,"price":0.25}""", added.body.readUtf8())

        answer("""{"ok":true}""")
        api.removePurchase("token", 4)
        assertEquals("DELETE /v1/me/purchases/4", server.takeRequest().run { "$method $path" })
        server.shutdown()
    }

    @Test
    fun aPriceMayHaveACommaOrAPoint() {
        assertEquals(listOf(4.5, 4.5, 3.0, 0.0, 0.99), listOf("4,5", "4.50", " 3 ", "0", ",99").map(::parsePrice))
        assertEquals(List(6) { null }, listOf("", "1.234,50", "-2", "abc", "1.005", "2000000").map(::parsePrice))
    }

    @Test
    fun picturesAtYgoprodeckComeFromTheServer() {
        val own = { url: String -> ownPicture(url, "https://api.test/") }
        assertEquals("https://api.test/v1/pictures/7.jpg", own("https://images.ygoprodeck.com/images/cards_small/7.jpg"))
        assertEquals("https://api.test/v1/pictures/large/7.jpg", own("https://images.ygoprodeck.com/images/cards/7.jpg"))
        assertEquals("https://cards.scryfall.io/a.jpg", own("https://cards.scryfall.io/a.jpg"))
    }
}
