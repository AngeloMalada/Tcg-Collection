package com.tcgvault.app.data.model

import org.junit.Assert.assertEquals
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
                SharedListLine(1, "Sol Ring", "C21", "263", foil = true),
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
    fun normalizeName_unifiesQuotesAndDoubleFacedNames() {
        assertEquals(
            TradeMatcher.normalizeName("Delver of Secrets"),
            TradeMatcher.normalizeName("Delver of Secrets // Insectile Aberration")
        )
        assertEquals(TradeMatcher.normalizeName("Urza's Saga"), TradeMatcher.normalizeName("Urza’s  Saga"))
    }

    @Test
    fun sharedListView_theirTradeList_putsMyWantsFirstAndPicksSamePrinting() {
        val shared = SharedCardList(
            CardListType.TRADE,
            TcgGame.MTG,
            listOf(SharedListLine(2, "Counterspell"), SharedListLine(1, "Sol Ring", "C21", "263"))
        )
        val view = SharedListView.build(
            shared = shared,
            theirListType = CardListType.TRADE,
            game = TcgGame.MTG,
            myWantList = listOf(OwnListCard("s-cmr", "Sol Ring", 1, "CMR", "472")),
            myTradeList = emptyList(),
            myCollection = emptyList(),
            localCatalog = listOf(
                OwnListCard("s-cmr", "Sol Ring", 0, "CMR", "472"),
                OwnListCard("s-c21", "Sol Ring", 0, "C21", "263")
            )
        )

        assertEquals(listOf("Sol Ring", "Counterspell"), view.entries.map { it.line.name })
        assertEquals(1, view.matchCount)
        assertEquals("s-c21", view.entries.first().localCardId)
        assertNull(view.entries.last().localCardId)
        assertEquals(3, view.totalQuantity)
    }

    @Test
    fun sharedListView_theirWantList_matchesTradeListThenCountsOtherOwnedCards() {
        val shared = SharedCardList(
            CardListType.WANT,
            TcgGame.MTG,
            listOf(SharedListLine(1, "Brainstorm"), SharedListLine(1, "Sol Ring"), SharedListLine(2, "Counterspell"))
        )
        val view = SharedListView.build(
            shared = shared,
            theirListType = CardListType.WANT,
            game = TcgGame.MTG,
            myWantList = emptyList(),
            myTradeList = listOf(OwnListCard("s", "Sol Ring", 1, "C21", "263")),
            myCollection = listOf(
                OwnListCard("s", "Sol Ring", 3, "C21", "263"),
                OwnListCard("c", "Counterspell", 1, "MH2", "267")
            ),
            localCatalog = emptyList()
        )

        assertEquals(listOf("Sol Ring", "Counterspell", "Brainstorm"), view.entries.map { it.line.name })
        assertEquals(1, view.matchCount)
        assertEquals(1, view.ownedNotListedCount)
        assertEquals(3, view.entries.first().myOwnedQuantity)
    }

    @Test
    fun compactLink_isShortAndRoundTripsPrintingsAnyVersionAndHolo() {
        val lines = listOf(
            SharedListLine(2, "Ash Blossom & Joyous Spring", "RA01", "RA01-EN008"),
            SharedListLine(1, "Pot of Greed", "LOB", "LOB-EN119", foil = true),
            SharedListLine(3, "Maxx \"C\"")
        )
        val link = SharedListLink.encode(CardListType.WANT, TcgGame.YUGIOH, lines)

        assertTrue(link, link.startsWith("https://angelomalada.github.io/Tcg-Collection/list/#"))
        assertTrue("link should be short: $link", link.length < 120)

        val decoded = SharedListLink.decodeFirstIn("Here's my list: $link — have a look!")!!
        assertEquals(CardListType.WANT, decoded.listType)
        assertEquals(TcgGame.YUGIOH, decoded.game)
        assertEquals(
            listOf(
                // Printings travel without names; the receiving app looks them up.
                SharedListLine(2, "", "RA01", "RA01-EN008"),
                SharedListLine(1, "", "LOB", "LOB-EN119", foil = true),
                SharedListLine(3, "Maxx \"C\"")
            ),
            decoded.lines
        )
    }

    @Test
    fun compactLink_usesPlainFormWhenPossible() {
        val link = SharedListLink.encode(
            CardListType.TRADE,
            TcgGame.MTG,
            listOf(SharedListLine(4, "Lightning Bolt", "M10", "146"), SharedListLine(1, "Sol Ring", "C21", "263", foil = true))
        )
        assertEquals("https://angelomalada.github.io/Tcg-Collection/list/#r=TM_4.M10.146_1~.C21.263", link)
        assertEquals(
            listOf(SharedListLine(4, "", "M10", "146"), SharedListLine(1, "", "C21", "263", foil = true)),
            SharedListLink.decodeFirstIn(link)!!.lines
        )
        // The page hands r= to the app as a tcgvault:// link; a trailing full stop is ignored.
        assertEquals(2, SharedListLink.decodeFirstIn("tcgvault://list?r=TM_4.M10.146_1~.C21.263.")!!.lines.size)
    }

    @Test
    fun sharedListLink_stillReadsFullTextLinksFromOlderVersions() {
        val listText = "TCG Vault · Want list · Yu-Gi-Oh!\n1x Pot of Greed"
        val payload = SharedListLink.encodePayload(listText)
        val expected = listOf(SharedListLine(1, "Pot of Greed"))

        assertEquals(expected, SharedListLink.decodeFirstIn("tcgvault://list?d=$payload")!!.lines)
        assertEquals(expected, SharedListLink.decodeFirstIn("https://tcgvault://list?d=$payload")!!.lines)
        assertEquals(expected, SharedListLink.decodeFirstIn("angelomalada.github.io/Tcg-Collection/list/#d=$payload")!!.lines)
    }

    @Test
    fun sharedListLink_rejectsMissingOrDamagedLinks() {
        assertNull(SharedListLink.decodeFirstIn("2x Sol Ring"))
        assertNull(SharedListLink.decodeFirstIn("tcgvault://list?d=AAAA"))
        assertNull(SharedListLink.decodeFirstIn("tcgvault://list?z=AAAA"))
        assertNull(SharedListLink.decodeFirstIn("tcgvault://list?r=XX_1.M10.146"))
        assertNull(SharedListLink.decodePayload("not base64!"))
        // A plain list still reads as text.
        assertEquals(1, SharedListLink.readList("2x Sol Ring").lines.size)
    }

    @Test
    fun textFormat_marksAndReadsHoloAndFoil() {
        val text = SharedCardListText.format(
            CardListType.TRADE,
            TcgGame.YUGIOH,
            listOf(SharedListLine(1, "Dark Magician", "LOB", "LOB-EN005", foil = true))
        )
        assertTrue(text, text.endsWith("1x Dark Magician [LOB #LOB-EN005] *Holo*"))
        assertEquals(
            SharedListLine(1, "Dark Magician", "LOB", "LOB-EN005", foil = true),
            SharedCardListText.parse(text).lines.single()
        )
        assertEquals(true, SharedCardListText.parseCardLine("1 Sol Ring (C21) 263 *F*")!!.foil)
    }

    @Test
    fun base64Url_roundTripsEveryLength() {
        for (size in 0..10) {
            val bytes = ByteArray(size) { (it * 37 - 5).toByte() }
            assertTrue(bytes.contentEquals(Base64Url.decode(Base64Url.encode(bytes))))
        }
    }
}
