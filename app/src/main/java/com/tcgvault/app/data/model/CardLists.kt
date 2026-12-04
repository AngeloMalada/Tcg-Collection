package com.tcgvault.app.data.model

/** The two personal card lists a collector keeps next to their collection. */
enum class CardListType(val label: String, val shortLabel: String) {
    WANT("Want list", "Want"),
    TRADE("Trade list", "Trade")
}

/** One card as written in a shared list: a quantity, a name and, when known, its printing. */
data class SharedListLine(
    val quantity: Int,
    val name: String,
    val setCode: String? = null,
    val collectorNumber: String? = null
)

/** A list someone shared as plain text, with the list type and game read from its header when present. */
data class SharedCardList(
    val listType: CardListType?,
    val game: TcgGame?,
    val lines: List<SharedListLine>
)

/**
 * Want and trade lists are swapped as plain text (chat apps, email, notes), so no server is
 * needed. The format reads naturally to a person and parses back reliably:
 *
 * ```
 * TCG Vault · Want list · Magic: The Gathering
 * 2x Lightning Bolt [M10 #146]
 * 1x Sol Ring [C21 #263]
 * ```
 *
 * Parsing is lenient so lists written by hand or exported from other apps also work:
 * "2 Sol Ring", "Sol Ring", "1 Sol Ring (C21) 263" and "- 3x Ash Blossom" are all read.
 */
object SharedCardListText {
    const val HEADER_PREFIX = "TCG Vault"

    fun format(listType: CardListType, game: TcgGame, lines: List<SharedListLine>): String = buildString {
        append("$HEADER_PREFIX · ${listType.label} · ${game.displayName}")
        lines
            .filter { it.quantity > 0 && it.name.isNotBlank() }
            .sortedWith(compareBy({ it.name.lowercase() }, { it.setCode.orEmpty() }, { it.collectorNumber.orEmpty() }))
            .forEach { line ->
                append('\n')
                append("${line.quantity}x ${line.name.trim()}")
                val set = line.setCode?.trim().orEmpty()
                val number = line.collectorNumber?.trim().orEmpty()
                if (set.isNotEmpty() && number.isNotEmpty()) append(" [$set #$number]")
                else if (set.isNotEmpty()) append(" [$set]")
            }
    }

    // "[SET #123]" or "[SET]" as written by format().
    private val bracketPrinting = Regex("""\s*\[\s*([^\]#]*?)\s*(?:#\s*([^\]]*?)\s*)?]\s*$""")

    // "(SET) 123" or "(SET)" as written by Arena, Moxfield, Archidekt and similar exports.
    private val parenPrinting = Regex("""\s+\(([A-Za-z0-9]{2,8})\)(?:\s+([A-Za-z0-9★\-]+))?\s*$""")

    // A leading quantity: "2x ", "2 x ", "2X ", "2 ".
    private val leadingQuantity = Regex("""^(\d{1,3})\s*[xX]?\s+(.+)$""")

    // Foil / condition markers some exporters append, e.g. "*F*", "*Foil*".
    private val trailingMarkers = Regex("""(\s+\*[^*]+\*)+\s*$""")

    fun parse(text: String): SharedCardList {
        var listType: CardListType? = null
        var game: TcgGame? = null
        val lines = mutableListOf<SharedListLine>()
        var seenCard = false

        for (rawLine in text.lineSequence()) {
            val line = rawLine.trim().removePrefix("﻿")
            if (line.isEmpty()) continue
            if (line.startsWith("//") || line.startsWith("#")) continue

            if (!seenCard && isHeader(line)) {
                listType = listType ?: detectListType(line)
                game = game ?: detectGame(line)
                continue
            }
            // Section headings such as "Sideboard:" or "Main Deck:" carry no card.
            if (line.endsWith(":")) continue

            parseCardLine(line)?.let {
                lines += it
                seenCard = true
            }
        }
        return SharedCardList(listType, game, lines)
    }

    private fun isHeader(line: String): Boolean {
        if (line.startsWith(HEADER_PREFIX, ignoreCase = true)) return true
        if (line.first().isDigit()) return false
        return detectListType(line) != null && (line.contains("list", ignoreCase = true) || line.contains("·") || line.endsWith(":"))
    }

    private fun detectListType(line: String): CardListType? {
        val lower = line.lowercase()
        val wants = Regex("""\bwants?\b|\bwishlist\b|\bwish list\b|\blooking for\b""").containsMatchIn(lower)
        val trades = Regex("""\btrades?\b|\bfor trade\b|\btradelist\b|\bhaves?\b""").containsMatchIn(lower)
        return when {
            wants && !trades -> CardListType.WANT
            trades && !wants -> CardListType.TRADE
            else -> null
        }
    }

    private fun detectGame(line: String): TcgGame? {
        val lower = line.lowercase()
        return when {
            lower.contains("yu-gi-oh") || lower.contains("yugioh") || Regex("""\bygo\b""").containsMatchIn(lower) -> TcgGame.YUGIOH
            lower.contains("magic") || Regex("""\bmtg\b""").containsMatchIn(lower) -> TcgGame.MTG
            else -> null
        }
    }

    fun parseCardLine(raw: String): SharedListLine? {
        var line = raw.trim()
            .removePrefix("-").removePrefix("•").removePrefix("*").trim()
        if (line.isEmpty()) return null

        var quantity = 1
        leadingQuantity.matchEntire(line)?.let { match ->
            quantity = match.groupValues[1].toInt()
            line = match.groupValues[2].trim()
        }
        if (quantity <= 0) return null

        line = trailingMarkers.replace(line, "").trim()

        var setCode: String? = null
        var number: String? = null
        val bracket = bracketPrinting.find(line)
        if (bracket != null) {
            setCode = bracket.groupValues[1].trim().ifEmpty { null }
            number = bracket.groupValues[2].trim().ifEmpty { null }
            line = line.substring(0, bracket.range.first).trim()
        } else {
            parenPrinting.find(line)?.let { paren ->
                setCode = paren.groupValues[1].trim().ifEmpty { null }
                number = paren.groupValues[2].trim().ifEmpty { null }
                line = line.substring(0, paren.range.first).trim()
            }
        }

        if (line.isEmpty()) return null
        return SharedListLine(quantity = quantity, name = line, setCode = setCode, collectorNumber = number)
    }
}

/** A card on one of the user's own lists, or in their collection, reduced to what matching needs. */
data class OwnListCard(
    val cardId: String,
    val name: String,
    val quantity: Int,
    val setCode: String,
    val collectorNumber: String
)

/** One card name that appears on both sides of a comparison. */
data class TradeMatch(
    val name: String,
    val theirQuantity: Int,
    val myQuantity: Int,
    /** Printings the friend named, e.g. "M10 #146"; empty when they gave names only. */
    val theirPrintings: List<String>,
    /** The user's own matching cards, for opening their details. */
    val myCards: List<OwnListCard>,
    /** True when at least one printing (set + number) is the same on both sides. */
    val samePrinting: Boolean
) {
    val tradeableQuantity: Int get() = minOf(theirQuantity, myQuantity)
}

data class TradeComparison(
    val theirListType: CardListType,
    val detectedListType: CardListType?,
    val game: TcgGame?,
    val parsedCardCount: Int,
    /** Their trade list against my want list, or their want list against my trade list. */
    val listMatches: List<TradeMatch>,
    /** Only for their want list: cards I own that are not on my trade list. */
    val collectionMatches: List<TradeMatch>
)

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

    fun match(theirs: List<SharedListLine>, mine: List<OwnListCard>): List<TradeMatch> {
        val mineByName = mine.filter { it.quantity > 0 }.groupBy { normalizeName(it.name) }
        return theirs
            .filter { it.quantity > 0 }
            .groupBy { normalizeName(it.name) }
            .mapNotNull { (key, theirLines) ->
                val myCards = mineByName[key] ?: return@mapNotNull null
                val theirPrintings = theirLines.mapNotNull { printingLabel(it.setCode, it.collectorNumber) }.distinct()
                val samePrinting = theirLines.any { line ->
                    val set = line.setCode ?: return@any false
                    val number = line.collectorNumber ?: return@any false
                    myCards.any { it.setCode.equals(set, ignoreCase = true) && it.collectorNumber.equals(number, ignoreCase = true) }
                }
                TradeMatch(
                    name = myCards.first().name,
                    theirQuantity = theirLines.sumOf { it.quantity },
                    myQuantity = myCards.sumOf { it.quantity },
                    theirPrintings = theirPrintings,
                    myCards = myCards,
                    samePrinting = samePrinting
                )
            }
            .sortedBy { it.name.lowercase() }
    }

    /**
     * Compares a friend's shared list with the user's own lists.
     * Their trade list is matched against my want list; their want list against my trade
     * list, and also against the rest of my collection so cards I could part with show up.
     */
    fun compare(
        shared: SharedCardList,
        theirListType: CardListType,
        myWantList: List<OwnListCard>,
        myTradeList: List<OwnListCard>,
        myCollection: List<OwnListCard>
    ): TradeComparison {
        val listMatches: List<TradeMatch>
        val collectionMatches: List<TradeMatch>
        when (theirListType) {
            CardListType.TRADE -> {
                listMatches = match(shared.lines, myWantList)
                collectionMatches = emptyList()
            }
            CardListType.WANT -> {
                listMatches = match(shared.lines, myTradeList)
                val listedForTrade = listMatches.map { normalizeName(it.name) }.toSet()
                val notListed = myCollection.filter { normalizeName(it.name) !in listedForTrade }
                collectionMatches = match(shared.lines, notListed)
            }
        }
        return TradeComparison(
            theirListType = theirListType,
            detectedListType = shared.listType,
            game = shared.game,
            parsedCardCount = shared.lines.size,
            listMatches = listMatches,
            collectionMatches = collectionMatches
        )
    }

    fun printingLabel(setCode: String?, collectorNumber: String?): String? {
        val set = setCode?.trim().orEmpty()
        val number = collectorNumber?.trim().orEmpty()
        return when {
            set.isNotEmpty() && number.isNotEmpty() -> "$set #$number"
            set.isNotEmpty() -> set
            else -> null
        }
    }
}
