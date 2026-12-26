package com.banishd.app.data.remote

import com.banishd.app.data.model.DeckFilters
import com.banishd.app.data.model.DeckSort
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.periodName
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DeckResultsTest {
    private val current = Banlist("2026-10-19")
    private val over = Banlist("2026-09-21", "2026-10-18")

    @Test
    fun `asks for the decks that fit the filters`() = runBlocking {
        val server = MockWebServer()
        server.enqueue(
            MockResponse().setBody(
                """{"total":3,"archetypes":[{"name":"Toon","decks":3,"imageUrl":null}],"matching":1,"isComplete":true,"decks":[
                {"id":"toon-7","name":"Toon","player":"Pegasus","tournament":"Regional","placement":"Winner","players":null,
                "played":"4 days ago","imageUrl":null,"price":null,"archetype":"Toon","archetypeName":"Toon"}]}"""
            )
        )
        val filters = DeckFilters(top = 1, days = 14, sort = DeckSort.PLACE)
        val found = ApiClient(server.url("/").toString()).fetchDeckResults(null, null, "toon", filters, offset = 60)
        assertEquals("Pegasus", found.decks.single().player)
        assertEquals("/v1/catalog/meta/results?q=toon&top=1&days=14&sort=place&offset=60", server.takeRequest().path)
        server.shutdown()
    }

    @Test
    fun `a banlist that is over has no last week, and Magic has no banlist`() {
        val lastWeek = DeckFilters(days = 7)
        assertNull(lastWeek.withBanlist(over).days)
        assertEquals(7, lastWeek.withBanlist(current).days)
        assertNull(lastWeek.withBanlist(over).of(TcgGame.MTG).banlist)
    }

    @Test
    fun `a banlist is named by its days`() {
        assertEquals("19 Oct 2026 to now", periodName(current))
        assertEquals("21 Sep 2026 to 18 Oct 2026", periodName(over))
    }
}
