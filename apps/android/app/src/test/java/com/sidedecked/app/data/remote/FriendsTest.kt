package com.sidedecked.app.data.remote

import com.sidedecked.app.data.model.TcgGame
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FriendsTest {
    @Test
    fun friendsAndTradesAreReadAndChanged() = runBlocking {
        val server = MockWebServer()
        val api = ApiClient(server.url("/").toString())
        fun answer(body: String) = server.enqueue(MockResponse().setBody(body))

        answer("""{"friends":["joey"],"received":["mai"],"sent":[]}""")
        assertEquals(Friends(listOf("joey"), listOf("mai")), api.friends("token"))
        assertEquals("/v1/me/friends", server.takeRequest().path)

        answer("""{"state":"friends","username":"mai"}""")
        api.addFriend("token", "mai")
        assertEquals("PUT /v1/me/friends/mai", server.takeRequest().run { "$method $path" })
        answer("""{"ok":true}""")
        api.removeFriend("token", "mai")
        assertEquals("DELETE /v1/me/friends/mai", server.takeRequest().run { "$method $path" })

        answer("""{"username":"joey","lists":[{"id":"1","name":"Wants","game":"MTG","type":"WANT","public":true,"owner":"joey","cards":3}]}""")
        assertTrue(api.friend("token", "joey").lists.single().isPublic)
        server.takeRequest()

        answer(
            """{"give":[{"cardId":null,"cardName":"Cat","foil":false,"quantity":3,"suggested":1,"listed":true,"price":{"amount":2.5,"from":true},"card":null},
               {"cardId":"mtg:a:1","cardName":"Dog","foil":true,"quantity":2,"suggested":2,"listed":true,"price":null,"card":null}],"get":[]}"""
        )
        val trade = api.trade("token", "joey", TcgGame.MTG)
        assertEquals("/v1/me/friends/joey/trade?game=MTG", server.takeRequest().path)
        val total = trade.give.total { it.suggested }
        assertEquals(2.5, total.amount, 0.0)
        assertEquals(2, total.unpriced)
        assertEquals(0.0, trade.get.total { it.suggested }.amount, 0.0)
        server.shutdown()
    }

    @Test
    fun aTradeSaysWhichSideIsWorthMore() {
        val say = { give: Double, get: Double -> balanceOf(give, get, "joey") { "€$it" } }
        assertEquals("Choose cards to compare both sides.", say(0.0, 0.0))
        assertEquals("Both sides are worth the same.", say(0.1 + 0.2, 0.3))
        assertEquals("You give €2.5 more than you get.", say(5.0, 2.5))
        assertEquals("joey gives €11.0 more than you do.", say(1.0, 12.0))
    }
}
