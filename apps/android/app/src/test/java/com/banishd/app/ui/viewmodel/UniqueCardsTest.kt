package com.banishd.app.ui.viewmodel

import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.model.CopyKind
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.CardPrice
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class UniqueCardsTest {

    private fun card(id: String, name: String, number: String, owned: Int = 0, foil: Int = 0, setId: String = "mtg:ltr") =
        CardWithCollection(
            card = TcgCardEntity(
                id = id,
                setId = setId,
                game = TcgGame.MTG,
                name = name,
                collectorNumber = number,
                rarity = "Mythic",
                cardType = "Creature",
                manaOrStats = "",
                description = ""
            ),
            ownedQuantity = owned,
            foilQuantity = foil
        )

    @Test
    fun setCardsSortByPriceWithUnpricedOnesLast() {
        val cards = listOf(card("none", "A", "1"), card("cheap", "B", "2"), card("dear", "C", "3"))
        val prices = mapOf("cheap" to CardPrice(0.1, false), "dear" to CardPrice(32.0, false))
        fun sorted(sort: CardSortOrder) = TcgViewModel.sortByPrice(cards, prices, sort).map { it.card.id }
        assertEquals(listOf("dear", "cheap", "none"), sorted(CardSortOrder.PRICE_DESC))
        assertEquals(listOf("cheap", "dear", "none"), sorted(CardSortOrder.PRICE_ASC))
        assertEquals(listOf("none", "cheap", "dear"), sorted(CardSortOrder.NUMBER))
    }

    @Test
    fun condense_mergesVariantsIntoBasePrintingAndSumsCounts() {
        val cards = listOf(
            card("smaug-showcase", "Smaug, the Magnificent", "418", owned = 1),
            card("frodo", "Frodo Baggins", "205", owned = 2),
            card("smaug-base", "Smaug, the Magnificent", "238"),
            card("smaug-borderless", "Smaug, the Magnificent", "721", owned = 2, foil = 1)
        )

        val result = UniqueCards.condense(cards)

        assertEquals(listOf("smaug-base", "frodo"), result.cards.map { it.card.id })
        val smaug = result.cards.first()
        assertEquals(3, smaug.ownedQuantity)
        assertEquals(1, smaug.foilQuantity)
        assertEquals(3, smaug.variantCount)
        assertEquals(1, result.cards[1].variantCount)
        assertEquals(3, result.membersByRepresentativeId.getValue("smaug-base").size)
    }

    @Test
    fun condense_keepsSameNameInDifferentSetsSeparate() {
        val cards = listOf(
            card("a", "Sol Ring", "001", setId = "mtg:c21"),
            card("b", "Sol Ring", "001", setId = "mtg:cmm")
        )

        assertEquals(2, UniqueCards.condense(cards).cards.size)
    }

    @Test
    fun cardIdToDecrement_prefersBaseThenHighestOwnedVariant() {
        val members = listOf(
            card("base", "Smaug", "238"),
            card("showcase", "Smaug", "418", owned = 1),
            card("borderless", "Smaug", "721", owned = 1)
        )

        assertEquals("borderless", UniqueCards.cardIdToDecrement("base", members))
        assertEquals(
            "base",
            UniqueCards.cardIdToDecrement("base", members.map { if (it.card.id == "base") it.copy(ownedQuantity = 1) else it })
        )
        assertEquals(
            "showcase",
            UniqueCards.cardIdToDecrement("base", members.map { if (it.card.id == "showcase") it.copy(foilQuantity = 1) else it }, CopyKind.FOIL)
        )
        assertNull(UniqueCards.cardIdToDecrement("base", members.map { it.copy(ownedQuantity = 0) }))
    }
}
