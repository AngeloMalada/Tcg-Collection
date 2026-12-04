package com.tcgvault.app.data.model

import java.io.ByteArrayOutputStream
import java.util.zip.DataFormatException
import java.util.zip.Deflater
import java.util.zip.Inflater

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

/** One card from a friend's shared list, next to what the user has of it. */
data class SharedListEntry(
    val line: SharedListLine,
    val myWantQuantity: Int,
    val myTradeQuantity: Int,
    val myOwnedQuantity: Int,
    /** The user's local catalog card that best fits this line (same printing first), for images and details. */
    val localCardId: String?
) {
    /** Their trade card is on my want list, or their want is on my trade list. */
    fun isMatch(theirListType: CardListType): Boolean = when (theirListType) {
        CardListType.TRADE -> myWantQuantity > 0
        CardListType.WANT -> myTradeQuantity > 0
    }
}

/** A friend's list as the Shared list screen shows it: every card, matches first. */
data class SharedListView(
    val theirListType: CardListType,
    val detectedListType: CardListType?,
    val game: TcgGame?,
    val entries: List<SharedListEntry>
) {
    val matchCount: Int get() = entries.count { it.isMatch(theirListType) }

    /** Their wants that I own but have not put on my trade list. */
    val ownedNotListedCount: Int
        get() = if (theirListType == CardListType.WANT) {
            entries.count { !it.isMatch(theirListType) && it.myOwnedQuantity > 0 }
        } else {
            0
        }

    val totalQuantity: Int get() = entries.sumOf { it.line.quantity }

    companion object {
        fun build(
            shared: SharedCardList,
            theirListType: CardListType,
            game: TcgGame?,
            myWantList: List<OwnListCard>,
            myTradeList: List<OwnListCard>,
            myCollection: List<OwnListCard>,
            localCatalog: List<OwnListCard>
        ): SharedListView {
            fun totals(cards: List<OwnListCard>) = cards
                .groupBy { TradeMatcher.normalizeName(it.name) }
                .mapValues { (_, list) -> list.sumOf { it.quantity } }

            val want = totals(myWantList)
            val trade = totals(myTradeList)
            val owned = totals(myCollection)
            val ownedIds = myCollection.filter { it.quantity > 0 }.map { it.cardId }.toSet()
            val catalogByName = localCatalog.groupBy { TradeMatcher.normalizeName(it.name) }

            val entries = shared.lines.map { line ->
                val key = TradeMatcher.normalizeName(line.name)
                val candidates = catalogByName[key].orEmpty()
                val local = candidates.firstOrNull { card ->
                    line.setCode != null && line.collectorNumber != null &&
                        card.setCode.equals(line.setCode, ignoreCase = true) &&
                        card.collectorNumber.equals(line.collectorNumber, ignoreCase = true)
                } ?: candidates.firstOrNull { it.cardId in ownedIds } ?: candidates.firstOrNull()
                SharedListEntry(
                    line = line,
                    myWantQuantity = want[key] ?: 0,
                    myTradeQuantity = trade[key] ?: 0,
                    myOwnedQuantity = owned[key] ?: 0,
                    localCardId = local?.cardId
                )
            }.sortedWith(
                compareByDescending<SharedListEntry> { it.isMatch(theirListType) }
                    .thenByDescending { theirListType == CardListType.WANT && it.myOwnedQuantity > 0 }
                    .thenBy { it.line.name.lowercase() }
            )
            return SharedListView(theirListType, shared.listType, game, entries)
        }
    }
}

/**
 * Packs a shared list into a link. The list travels inside the link itself, compressed, so no
 * server is involved.
 *
 * Shared links are `https://…/list/#d=…`, because chat apps such as WhatsApp only make http(s)
 * links tappable. That static page (docs/list/index.html, served by GitHub Pages) hands the list
 * to the app through `tcgvault://list?d=…`, or shows it in the browser when the app is missing.
 * The data sits after `#`, which browsers never send to the server.
 */
object SharedListLink {
    const val SCHEME = "tcgvault"
    const val HOST = "list"
    const val WEB_HOST = "angelomalada.github.io"
    const val WEB_PATH = "/Tcg-Collection/list/"
    private const val WEB_PREFIX = "https://$WEB_HOST$WEB_PATH#d="

    // Matches both the https share link and the tcgvault:// app link (including older messages).
    private val linkPattern = Regex(
        """(?:tcgvault://list/?\?d=|angelomalada\.github\.io/Tcg-Collection/list/?#d=)([A-Za-z0-9_-]+)""",
        RegexOption.IGNORE_CASE
    )

    // A decoded list is at most this large; guards against a hostile link inflating to gigabytes.
    private const val MAX_DECODED_BYTES = 512 * 1024

    /** The tappable https link to send to friends. */
    fun encode(listText: String): String = WEB_PREFIX + encodePayload(listText)

    fun encodePayload(listText: String): String = Base64Url.encode(deflate(listText.toByteArray(Charsets.UTF_8)))

    /** The list text inside the first share link found in [text], or null when there is none or it is damaged. */
    fun decodeFirstIn(text: String): String? {
        val payload = linkPattern.find(text)?.groupValues?.get(1) ?: return null
        return decodePayload(payload)
    }

    fun decodePayload(payload: String): String? {
        val bytes = Base64Url.decode(payload) ?: return null
        return inflate(bytes)?.toString(Charsets.UTF_8)
    }

    private fun deflate(input: ByteArray): ByteArray {
        val deflater = Deflater(Deflater.BEST_COMPRESSION, true)
        try {
            deflater.setInput(input)
            deflater.finish()
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(4096)
            while (!deflater.finished()) {
                out.write(buffer, 0, deflater.deflate(buffer))
            }
            return out.toByteArray()
        } finally {
            deflater.end()
        }
    }

    private fun inflate(input: ByteArray): ByteArray? {
        val inflater = Inflater(true)
        try {
            inflater.setInput(input)
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(4096)
            while (!inflater.finished()) {
                val n = inflater.inflate(buffer)
                if (n == 0 && (inflater.needsInput() || inflater.needsDictionary())) break
                out.write(buffer, 0, n)
                if (out.size() > MAX_DECODED_BYTES) return null
            }
            return if (inflater.finished()) out.toByteArray() else null
        } catch (e: DataFormatException) {
            return null
        } finally {
            inflater.end()
        }
    }
}

/** URL-safe Base64 without padding; java.util.Base64 needs Android 8 and the app supports Android 7. */
internal object Base64Url {
    private const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

    fun encode(bytes: ByteArray): String {
        val out = StringBuilder((bytes.size * 4 + 2) / 3)
        var i = 0
        while (i < bytes.size) {
            val b0 = bytes[i].toInt() and 0xFF
            val b1 = if (i + 1 < bytes.size) bytes[i + 1].toInt() and 0xFF else 0
            val b2 = if (i + 2 < bytes.size) bytes[i + 2].toInt() and 0xFF else 0
            val chunk = (b0 shl 16) or (b1 shl 8) or b2
            val chars = when (bytes.size - i) { 1 -> 2; 2 -> 3; else -> 4 }
            for (k in 0 until chars) out.append(ALPHABET[(chunk shr (18 - 6 * k)) and 0x3F])
            i += 3
        }
        return out.toString()
    }

    fun decode(text: String): ByteArray? {
        if (text.length % 4 == 1) return null
        val out = ByteArrayOutputStream(text.length * 3 / 4)
        var buffer = 0
        var bits = 0
        for (ch in text) {
            val value = ALPHABET.indexOf(ch)
            if (value < 0) return null
            buffer = (buffer shl 6) or value
            bits += 6
            if (bits >= 8) {
                bits -= 8
                out.write((buffer shr bits) and 0xFF)
            }
        }
        return out.toByteArray()
    }
}
