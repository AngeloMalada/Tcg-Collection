package com.banishd.app.data.remote

import com.banishd.app.data.model.TcgGame
import org.junit.Assert.assertEquals
import org.junit.Test

class DecksAndCopiesTest {
    private val deck = BuiltDeck(
        id = "d", name = "Test", game = TcgGame.YUGIOH, format = "TCG", formatName = "TCG", isPublic = false, owner = "yugi", mine = true,
        formats = emptyList(), price = 0.0, missingPrice = 0.0,
        cards = listOf(
            DeckCard(DeckSection.MAIN, "Kuriboh", "Monster", quantity = 3, owned = 2),
            DeckCard(DeckSection.SIDE, "Kuriboh", "Monster", quantity = 1),
            DeckCard(DeckSection.MAIN, "Raigeki", "Spell", quantity = 1, owned = 1)
        )
    )

    @Test
    fun aDeckCanBeChangedAndShared() {
        assertEquals(listOf(DeckSection.MAIN, DeckSection.EXTRA, DeckSection.SIDE), deck.sections)
        assertEquals("Main deck\n3x Kuriboh\n1x Raigeki\n\nSide deck\n1x Kuriboh", deck.asText())
        assertEquals(6, deck.with(DeckSection.SIDE, "Kuriboh", 1).total)
        assertEquals(2, deck.with(DeckSection.MAIN, "Raigeki", -1).cards.size)
        val asList = deck.toOwnedDeck()
        assertEquals(listOf(5, 3, 2), listOf(asList.total, asList.owned, asList.missing))
    }

    @Test
    fun tournamentDecksKeepTheirFormat() {
        assertEquals("TCG", formatOfMetaDeck("123", TcgGame.YUGIOH))
        assertEquals(DeckFormat.COMMANDER, formatOfMetaDeck("mtg:EDH:abc", TcgGame.MTG))
        assertEquals("modern", formatOfMetaDeck("mtg:Modern:abc", TcgGame.MTG))
        assertEquals(DeckFormat.CASUAL, formatOfMetaDeck("mtg:Premodern:abc", TcgGame.MTG))
    }

    @Test
    fun onlyUnusualCopiesAreNamed() {
        val copies = listOf(
            CopyGroup(quantity = 3),
            CopyGroup(condition = CardCondition.EX, quantity = 1),
            CopyGroup(condition = CardCondition.EX, binderId = "red", quantity = 1),
            CopyGroup(condition = CardCondition.LP, language = CardLanguage.DE, quantity = 1)
        )
        assertEquals("2 EX, 1 LP DE", copies.unusualAsText())
        assertEquals("", listOf(CopyGroup(foil = true, binderId = "red", quantity = 2)).unusualAsText())
    }

    @Test
    fun tradesWithoutCardsOnOneSideAreSalesOrPurchases() {
        assertEquals(listOf("Sale", "Purchase", "Trade"), listOf(tradeKind(1, 0), tradeKind(0, 2), tradeKind(1, 1)))
    }
}
