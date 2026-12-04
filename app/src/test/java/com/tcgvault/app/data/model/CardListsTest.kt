package com.tcgvault.app.data.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CardListsTest {

    @Test
    fun format_thenParse_roundTripsListTypeGameAndPrintings() {
        val text = SharedCardListText.format(
            CardListType.WANT,
            TcgGame.MTG,
            listOf(
                SharedListLine(1, "Sol Ring", "C21", "263"),
                SharedListLine(2, "Lightning Bolt", "M10", "146"),
                SharedListLine(0, "Ignored", "X", "1")
            )
        )

        assertEquals(
            "TCG Vault · Want list · Magic: The Gathering\n" +
                "2x Lightning Bolt [M10 #146]\n" +
                "1x Sol Ring [C21 #263]",
            text
        )

        val parsed = SharedCardListText.parse(text)
        assertEquals(CardListType.WANT, parsed.listType)
        assertEquals(TcgGame.MTG, parsed.game)
        assertEquals(
            listOf(
                SharedListLine(2, "Lightning Bolt", "M10", "146"),
                SharedListLine(1, "Sol Ring", "C21", "263")
            ),
            parsed.lines
        )
    }

    @Test
    fun parse_readsHandWrittenAndExportedLines() {
        val parsed = SharedCardListText.parse(
            """
            My trades (yugioh):
            3 Ash Blossom & Joyous Spring
            - 2x Called by the Grave
            • Infinite Impermanence
            1 Sol Ring (C21) 263 *F*
            Sideboard:
            1X Maxx "C" [RA01 #EN008]
            """.trimIndent()
        )

        assertEquals(CardListType.TRADE, parsed.listType)
        assertEquals(TcgGame.YUGIOH, parsed.game)
        assertEquals(
            listOf(
                SharedListLine(3, "Ash Blossom & Joyous Spring"),
                SharedListLine(2, "Called by the Grave"),
                SharedListLine(1, "Infinite Impermanence"),
                SharedListLine(1, "Sol Ring", "C21", "263"),
                SharedListLine(1, "Maxx \"C\"", "RA01", "EN008")
            ),
            parsed.lines
        )
    }

    @Test
    fun parse_withoutHeader_leavesTypeAndGameUnknown() {
        val parsed = SharedCardListText.parse("Trade Routes\n2 Wanted Scoundrels")

        assertNull(parsed.listType)
        assertNull(parsed.game)
        assertEquals(
            listOf(SharedListLine(1, "Trade Routes"), SharedListLine(2, "Wanted Scoundrels")),
            parsed.lines
        )
    }

    @Test
    fun match_aggregatesByNameAndIgnoresCaseAndPunctuation() {
        val theirs = listOf(
            SharedListLine(2, "ash blossom & joyous spring", "RA01", "EN008"),
            SharedListLine(1, "Ash Blossom & Joyous Spring"),
            SharedListLine(4, "Pot of Greed")
        )
        val mine = listOf(
            OwnListCard("a1", "Ash Blossom & Joyous Spring", 1, "RA01", "EN008"),
            OwnListCard("a2", "Ash Blossom & Joyous Spring", 1, "MP18", "EN001"),
            OwnListCard("x", "Monster Reborn", 1, "LOB", "118")
        )

        val matches = TradeMatcher.match(theirs, mine)

        assertEquals(1, matches.size)
        val match = matches.single()
        assertEquals("Ash Blossom & Joyous Spring", match.name)
        assertEquals(3, match.theirQuantity)
        assertEquals(2, match.myQuantity)
        assertEquals(2, match.tradeableQuantity)
        assertEquals(listOf("RA01 #EN008"), match.theirPrintings)
        assertTrue(match.samePrinting)
    }

    @Test
    fun normalizeName_unifiesQuotesAndDoubleFacedNames() {
        assertEquals(
            TradeMatcher.normalizeName("Delver of Secrets"),
            TradeMatcher.normalizeName("Delver of Secrets // Insectile Aberration")
        )
        assertEquals(TradeMatcher.normalizeName("Urza's Saga"), TradeMatcher.normalizeName("Urza’s  Saga"))
    }

    @Test
    fun compare_theirTradeList_matchesMyWantList() {
        val shared = SharedCardList(CardListType.TRADE, TcgGame.MTG, listOf(SharedListLine(1, "Sol Ring")))
        val result = TradeMatcher.compare(
            shared,
            CardListType.TRADE,
            myWantList = listOf(OwnListCard("s", "Sol Ring", 1, "C21", "263")),
            myTradeList = emptyList(),
            myCollection = listOf(OwnListCard("s2", "Sol Ring", 4, "CMR", "472"))
        )

        assertEquals(1, result.listMatches.size)
        assertTrue(result.collectionMatches.isEmpty())
        assertFalse(result.listMatches.single().samePrinting)
    }

    @Test
    fun compare_theirWantList_matchesTradeListThenRestOfCollection() {
        val shared = SharedCardList(
            CardListType.WANT,
            TcgGame.MTG,
            listOf(SharedListLine(1, "Sol Ring"), SharedListLine(2, "Counterspell"))
        )
        val result = TradeMatcher.compare(
            shared,
            CardListType.WANT,
            myWantList = emptyList(),
            myTradeList = listOf(OwnListCard("s", "Sol Ring", 1, "C21", "263")),
            myCollection = listOf(
                OwnListCard("s", "Sol Ring", 3, "C21", "263"),
                OwnListCard("c", "Counterspell", 1, "MH2", "267")
            )
        )

        assertEquals(listOf("Sol Ring"), result.listMatches.map { it.name })
        // Sol Ring is already offered for trade, so only Counterspell is suggested from the collection.
        assertEquals(listOf("Counterspell"), result.collectionMatches.map { it.name })
    }
}
