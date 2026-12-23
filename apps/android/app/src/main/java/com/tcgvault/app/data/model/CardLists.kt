package com.tcgvault.app.data.model

/** What a list is for. */
enum class CardListType(val label: String, val shortLabel: String, val explanation: String) {
    WANT("Want list", "Want", "Cards you are looking for"),
    TRADE("Trade list", "Trade", "Cards you offer to others"),
    OTHER("List", "Other", "Any cards, for whatever you like")
}

fun cardCount(count: Int): String = "$count card${if (count == 1) "" else "s"}"

/** The address of a list. It opens in this app, or in the web app on devices without it. */
object ListLink {
    private const val WEB_LISTS = "https://tcg-collection-web.vercel.app/lists/"
    private val link = Regex(
        """^(?:https://tcg-collection-web\.vercel\.app/|tcgvault://)lists/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/?(?:[?#].*)?$""",
        RegexOption.IGNORE_CASE
    )

    fun to(listId: String): String = WEB_LISTS + listId

    fun listIdIn(url: String): String? = link.find(url)?.groupValues?.get(1)?.lowercase()
}

/** One row of a list written as text. No printing means any version will do. */
data class ListLine(
    val quantity: Int,
    val name: String,
    val setCode: String? = null,
    val collectorNumber: String? = null,
    val foil: Boolean = false
)

/** "My wants · Magic: The Gathering", then "2x Lightning Bolt [M10 #146]" and so on, for pasting into a chat. */
fun listAsText(name: String, game: TcgGame, lines: List<ListLine>): String =
    (listOf("$name · ${game.displayName}") + lines.map { line ->
        val printing = if (line.setCode != null) " [${line.setCode} #${line.collectorNumber}]" else ""
        val foil = if (!line.foil) "" else if (game == TcgGame.YUGIOH) " *Holo*" else " *Foil*"
        "${line.quantity}x ${line.name}$printing$foil"
    }).joinToString("\n")

object TradeMatcher {
    /** Lower-cases and unifies punctuation so "Ash Blossom & Joyous Spring" written different ways still matches. */
    fun normalizeName(name: String): String = name
        .lowercase()
        .replace('’', '\'')
        .replace('‘', '\'')
        .replace('“', '"')
        .replace('”', '"')
        .replace('–', '-')
        .replace('—', '-')
        // MTG double-faced cards are often written with only their front face.
        .substringBefore(" // ")
        .replace(Regex("""\s+"""), " ")
        .trim()
}

/** Copies the user has, wants and trades, by [TradeMatcher.normalizeName]: any printing counts. */
class MyCards(
    private val owned: Map<String, Int>,
    private val want: Map<String, Int>,
    private val trade: Map<String, Int>
) {
    /** What the user has of a card on someone's list of the given type. */
    fun compare(theirType: CardListType, cardName: String): TradeMatch {
        val key = TradeMatcher.normalizeName(cardName)
        val listed = when (theirType) {
            CardListType.TRADE -> want[key]
            CardListType.WANT -> trade[key]
            CardListType.OTHER -> null
        } ?: 0
        val ownedCopies = owned[key] ?: 0
        return TradeMatch(listed, ownedCopies, canOffer = theirType == CardListType.WANT && ownedCopies > 0)
    }
}

/**
 * How a card on someone's list compares to the user's own: [listed] copies on the lists that make
 * a trade possible (their trades that I want, or their wants that I trade).
 */
data class TradeMatch(val listed: Int, val owned: Int, val canOffer: Boolean) {
    val isMatch: Boolean get() = listed > 0

    companion object {
        /** Possible trades first, then wants the user could fill; otherwise the order stays. */
        val bestFirst: Comparator<TradeMatch> =
            compareByDescending<TradeMatch> { it.isMatch }.thenByDescending { it.canOffer }
    }
}
