package com.banishd.app.data.remote

import com.banishd.app.data.model.OwnedMetaDeck
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.TradeMatcher
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class DeckFormat(val id: String, val name: String) {
    companion object {
        /** Has no rules to check. */
        const val CASUAL = "CASUAL"
        const val COMMANDER = "commander"
    }
}

/** A deck that a user built, as it appears in an overview. */
@Serializable
data class DeckSummary(
    val id: String,
    val name: String,
    val game: TcgGame,
    val formatName: String,
    @SerialName("public") val isPublic: Boolean,
    val owner: String,
    val cards: Int,
    /** How many of them the user has. */
    val owned: Int = 0,
    val imageUrl: String? = null
)

/** The user's decks for a game, and the public ones of others. */
@Serializable
data class DeckOverview(val own: List<DeckSummary>, val community: List<DeckSummary>, val formats: List<DeckFormat>)

/** A card of any version, in one part of a deck. */
@Serializable
data class DeckCard(
    val section: DeckSection,
    val name: String,
    val cardType: String,
    val imageUrl: String? = null,
    val quantity: Int,
    val owned: Int = 0,
    val price: CardPrice? = null
)

/** What is against the rules, and because of which cards. */
@Serializable
data class DeckProblem(val text: String, val cards: List<String> = emptyList())

/** A deck that a user built, next to what the viewer has. */
@Serializable
data class BuiltDeck(
    val id: String,
    val name: String,
    val game: TcgGame,
    val format: String,
    val formatName: String,
    @SerialName("public") val isPublic: Boolean,
    val owner: String,
    val mine: Boolean,
    val formats: List<DeckFormat>,
    val cards: List<DeckCard>,
    /** In euros, each card in its cheapest version. */
    val price: Double,
    val missingPrice: Double,
    /** Null when the rules could not be checked. */
    val problems: List<DeckProblem>? = null
) {
    val total: Int get() = cards.sumOf { it.quantity }
    val owned: Int get() = cards.sumOf { it.owned }

    /** The parts a deck like this has, and any others with cards in them. */
    val sections: List<DeckSection>
        get() {
            val usual = when {
                game == TcgGame.YUGIOH -> listOf(DeckSection.MAIN, DeckSection.EXTRA, DeckSection.SIDE)
                format == DeckFormat.COMMANDER -> listOf(DeckSection.COMMANDER, DeckSection.MAIN, DeckSection.SIDE)
                else -> listOf(DeckSection.MAIN, DeckSection.SIDE)
            }
            return DeckSection.entries.filter { section -> section in usual || cards.any { it.section == section } }
        }

    fun asText(): String = sections
        .associateWith { section -> cards.filter { it.section == section } }
        .filterValues { it.isNotEmpty() }
        .map { (section, inside) -> (listOf(section.label) + inside.map { "${it.quantity}x ${it.name}" }).joinToString("\n") }
        .joinToString("\n\n")

    /** With [delta] more copies of a card, which leaves the deck with the last one. */
    fun with(section: DeckSection, name: String, delta: Int): BuiltDeck = copy(
        cards = cards
            .map { if (it.section == section && it.name == name) it.copy(quantity = it.quantity + delta) else it }
            .filter { it.quantity > 0 }
    )

    /** For making a list from it, as from a tournament deck. */
    fun toOwnedDeck(): OwnedMetaDeck {
        val deck = MetaDeck(
            id, name, player = owner, tournament = "", placement = "", url = "",
            cards = cards.map { MetaCard(it.section, it.name, it.cardType, it.imageUrl, it.quantity) }
        )
        val owned = cards.groupBy({ TradeMatcher.normalizeName(it.name) }, { it.owned }).mapValues { (_, counts) -> counts.sum() }
        return OwnedMetaDeck(deck, owned, game)
    }
}

@Serializable
data class DeckSettings(val name: String, val format: String, @SerialName("public") val isPublic: Boolean)

@Serializable
internal data class NewDeck(
    val id: String,
    val game: TcgGame,
    val name: String,
    val format: String,
    @SerialName("public") val isPublic: Boolean,
    /** Its cards, one "3 Card Name" per line. */
    val text: String? = null,
    /** A tournament deck, or a deck of a user, to start from. */
    val copyOf: String? = null
)

/** What the web app and the server call the formats of tournament decks. */
private val FORMAT_OF = mapOf("edh" to DeckFormat.COMMANDER) +
    listOf("standard", "pioneer", "modern", "legacy", "vintage", "pauper").associateWith { it }

/** The format of a tournament deck: Magic's have it in their id, as in "mtg:commander:…". */
fun formatOfMetaDeck(id: String, game: TcgGame): String =
    if (game == TcgGame.YUGIOH) "TCG" else FORMAT_OF[id.split(':').getOrNull(1)?.lowercase()] ?: DeckFormat.CASUAL
