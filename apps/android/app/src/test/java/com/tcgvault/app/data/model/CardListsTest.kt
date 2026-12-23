package com.tcgvault.app.data.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CardListsTest {
    private val id = "0b5f2c1e-7a44-4c55-9f0e-2d1c3b4a5968"

    @Test
    fun linksOfListsAreRecognised() {
        assertEquals("https://tcg-collection-web.vercel.app/lists/$id", ListLink.to(id))
        assertEquals(id, ListLink.listIdIn(ListLink.to(id)))
        assertEquals(id, ListLink.listIdIn("tcgvault://lists/$id"))
        assertEquals(id, ListLink.listIdIn(ListLink.to(id.uppercase()) + "?utm=chat"))
        assertNull(ListLink.listIdIn("https://tcg-collection-web.vercel.app/lists/mine"))
        assertNull(ListLink.listIdIn("https://example.com/lists/$id"))
    }

    @Test
    fun listsAreWrittenAsText() {
        assertEquals(
            "My wants · Magic: The Gathering\n2x Lightning Bolt [M10 #146]\n1x Sol Ring *Foil*",
            listAsText(
                "My wants", TcgGame.MTG,
                listOf(ListLine(2, "Lightning Bolt", "M10", "146"), ListLine(1, "Sol Ring", foil = true))
            )
        )
    }

    @Test
    fun cardsThatMakeATradePossibleComeFirst() {
        val mine = MyCards(owned = mapOf("sol ring" to 2), want = mapOf("opt" to 1), trade = mapOf("ponder" to 3))
        assertEquals(TradeMatch(listed = 1, owned = 0, canOffer = false), mine.compare(CardListType.TRADE, "Opt"))
        assertEquals(0, mine.compare(CardListType.OTHER, "Opt").listed)
        assertEquals(
            listOf("Ponder", "Sol Ring", "Opt"),
            listOf("Opt", "Sol Ring", "Ponder")
                .sortedWith(compareBy(TradeMatch.bestFirst) { mine.compare(CardListType.WANT, it) })
        )
    }

    @Test
    fun wordsOfACardNameMayBeLeftOut() {
        val names = listOf("Destiny HERO - Doom Lord", "Destiny HERO - Doom Overlord", "Overlord Exchange")
        assertEquals("Destiny HERO - Doom Overlord", FuzzySearch.filter(names, "destiny hero overlord") { listOf(it) }.first())
    }
}
