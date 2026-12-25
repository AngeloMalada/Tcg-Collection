package com.sidedecked.app.data.model

import com.sidedecked.app.data.remote.MetaCard
import com.sidedecked.app.data.remote.MetaDeck

/** A card in a deck and how many of the copies there the user has. */
data class OwnedMetaCard(val card: MetaCard, val owned: Int)

/** A card with the number of copies to put on a list. */
data class ListedCard(val name: String, val quantity: Int)

/**
 * What belongs to Magic among the tournament decks has an id that begins with this: an archetype is
 * `mtg:<format>:<name>`. Those of Yu-Gi-Oh! go by their name.
 */
private const val MAGIC = "mtg:"

fun gameOfMeta(id: String): TcgGame = if (id.startsWith(MAGIC)) TcgGame.MTG else TcgGame.YUGIOH
fun magicArchetype(format: String, name: String) = "$MAGIC$format:$name"
fun archetypeName(id: String): String = if (id.startsWith(MAGIC)) id.split(":", limit = 3).last() else id

/** A tournament deck next to what the user owns: copies of any version count. */
class OwnedMetaDeck(val deck: MetaDeck, ownedByName: Map<String, Int>) {
    val game: TcgGame = gameOfMeta(deck.id)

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

    /** The cards for a list made from this deck, one entry for all places a card has in it. */
    fun forList(): List<ListedCard> = deck.cards
        .groupBy({ it.name }, { it.quantity })
        .map { (name, quantities) -> ListedCard(name, quantities.sum()) }
}
