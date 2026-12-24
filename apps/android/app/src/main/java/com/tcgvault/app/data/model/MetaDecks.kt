package com.tcgvault.app.data.model

import com.tcgvault.app.data.remote.MetaCard
import com.tcgvault.app.data.remote.MetaDeck

/** A card in a deck and how many of the copies there the user has. */
data class OwnedMetaCard(val card: MetaCard, val owned: Int)

/** A card with the number of copies to put on a list. */
data class ListedCard(val name: String, val quantity: Int)

/** A tournament deck next to what the user owns: copies of any version count. */
class OwnedMetaDeck(val deck: MetaDeck, ownedByName: Map<String, Int>) {

    /** The user's copies are handed out over the places a card has in the deck, as in the backend's meta.ts. */
    val cards: List<OwnedMetaCard> = run {
        val left = ownedByName.toMutableMap()
        deck.cards.map { card ->
            val name = TradeMatcher.normalizeName(card.name)
            val available = left[name] ?: 0
            val have = minOf(card.quantity, available)
            left[name] = available - have
            OwnedMetaCard(card, have)
        }
    }

    val total: Int = cards.sumOf { it.card.quantity }
    val owned: Int = cards.sumOf { it.owned }
    val missing: Int = total - owned

    /** The cards for a list made from this deck: all of them, or the copies the user does not have. */
    fun forList(missingOnly: Boolean): List<ListedCard> = cards
        .groupBy({ it.card.name }) { if (missingOnly) it.card.quantity - it.owned else it.card.quantity }
        .map { (name, quantities) -> ListedCard(name, quantities.sum()) }
        .filter { it.quantity > 0 }
}
