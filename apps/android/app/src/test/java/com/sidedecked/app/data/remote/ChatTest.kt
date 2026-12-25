package com.sidedecked.app.data.remote

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Test

class ChatTest {
    @Test
    fun messagesAreReadSentAndDeleted() = runBlocking {
        val server = MockWebServer()
        val api = ApiClient(server.url("/").toString())
        fun answer(body: String) = server.enqueue(MockResponse().setBody(body))
        fun asked() = server.takeRequest().run { "$method $path ${body.readUtf8()}".trim() }

        answer("""{"friends":["joey"],"received":["mai"],"sent":[],"chats":[{"name":"joey","text":"Hi","mine":false,"sentAt":5,"unread":2}]}""")
        assertEquals(3, api.friends("token").news)
        server.takeRequest()

        answer("""{"messages":[{"id":3,"mine":false,"text":"Hi","sentAt":1798211120000}],"more":true}""")
        assertEquals(Messages(listOf(Message(3, false, "Hi", 1798211120000)), true), api.messages("token", "joey"))
        assertEquals("GET /v1/me/friends/joey/messages", asked())
        answer("""{"messages":[],"more":false}""")
        api.messages("token", "joey", before = 3)
        assertEquals("GET /v1/me/friends/joey/messages?before=3", asked())

        answer("""{"id":4,"mine":true,"text":"Say \"hi\"","sentAt":2}""")
        assertEquals("Say \"hi\"", api.sendMessage("token", "joey", "Say \"hi\"").text)
        assertEquals("""POST /v1/me/friends/joey/messages {"text":"Say \"hi\""}""", asked())
        answer("""{"ok":true}""")
        api.markRead("token", "joey", 3)
        assertEquals("""PUT /v1/me/friends/joey/read {"last":3}""", asked())
        answer("""{"ok":true}""")
        api.deleteMessage("token", 4)
        assertEquals("DELETE /v1/me/messages/4", asked())
        server.shutdown()
    }

    @Test
    fun pagesArePutTogetherWithoutWhatWasDeleted() {
        fun list(vararg ids: Int) = ids.map { Message(it, false, "", 0) }
        fun ids(messages: List<Message>) = messages.map { it.id }
        assertEquals(listOf(1, 2, 5, 7, 8), ids(list(1, 2, 5, 6, 7).merge(list(5, 7, 8), isLatest = true)))
        assertEquals(listOf(2, 3, 5, 6), ids(list(5, 6).merge(list(2, 3), isLatest = false)))
        assertEquals(emptyList<Int>(), ids(list(5, 6).merge(emptyList(), isLatest = true)))
        assertEquals(listOf(5, 6), ids(list(5, 6).merge(emptyList(), isLatest = false)))
    }

    @Test
    fun linksAreFound() {
        val text = "See https://a.b/lists/1?x=2, (or http://c.d)!"
        assertEquals(listOf("https://a.b/lists/1?x=2", "http://c.d"), linksIn(text).map { text.substring(it) })
    }

    @Test
    fun anOfferIsWrittenFromTheSideOfWhoGetsIt() {
        fun card(name: String, count: Int, foil: Boolean = false) = TradeCard(null, name, foil, 3, count, true, CardPrice(2.5, false))
        val trade = Trade(listOf(card("Cat", 2, true), card("Dog", 0)), listOf(card("Ox", 1)))
        assertEquals(
            "Shall we trade?\n\nYou get, worth €5.0:\n2x Cat foil\n\nI get, worth €2.5:\n1x Ox",
            trade.asOffer({ it.suggested }, { it.suggested }) { "€$it" }
        )
    }
}
