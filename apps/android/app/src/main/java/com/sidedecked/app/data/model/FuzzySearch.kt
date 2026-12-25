package com.sidedecked.app.data.model

import java.text.Normalizer

/**
 * Forgiving search used by every search field. A query matches when each of its words is found
 * in the searched fields, as a word prefix, inside a word, as the initials of consecutive words
 * ("bewd" → Blue-Eyes White Dragon), or with a typo or two ("drgon", "lightnign").
 * Accents, case and punctuation are ignored. Results are ranked best match first.
 */
object FuzzySearch {

    /** Score of [query] against [fields] (most important first), or null when it does not match. */
    fun score(query: String, fields: List<String>): Int? {
        val q = normalize(query)
        if (q.isEmpty()) return 0
        val normalizedFields = fields.map(::normalize).filter { it.isNotEmpty() }
        if (normalizedFields.isEmpty()) return null

        // Whole-query matches on a single field rank highest; the first field outranks later ones.
        var best: Int? = null
        normalizedFields.forEachIndexed { index, field ->
            val fieldPenalty = index * 25
            val whole = when {
                field == q -> 1000
                field.startsWith(q) -> 920
                field.contains(" $q") -> 880
                field.contains(q) -> 840
                else -> null
            }
            if (whole != null) best = maxOf(best ?: Int.MIN_VALUE, whole - fieldPenalty)
        }
        if (best != null) return best

        // Otherwise every query word must match some word of some field.
        val fieldWords = normalizedFields.mapIndexed { index, field -> index to field.split(' ') }
        var total = 0
        for (token in q.split(' ')) {
            var tokenBest: Int? = null
            for ((index, words) in fieldWords) {
                val s = tokenScore(token, words) ?: continue
                val adjusted = s - index * 25
                if (tokenBest == null || adjusted > tokenBest) tokenBest = adjusted
            }
            total += tokenBest ?: return null
        }
        return total / q.split(' ').size
    }

    fun matches(query: String, fields: List<String>): Boolean = score(query, fields) != null

    /**
     * The items matching [query], best first; ties keep their original order. A blank query keeps
     * every item in its original order.
     */
    fun <T> filter(items: List<T>, query: String, fields: (T) -> List<String>): List<T> {
        if (normalize(query).isEmpty()) return items
        return items
            .mapIndexedNotNull { index, item -> score(query, fields(item))?.let { Triple(item, it, index) } }
            .sortedWith(compareByDescending<Triple<T, Int, Int>> { it.second }.thenBy { it.third })
            .map { it.first }
    }

    /** Like [filter] but keeps the items' original order, for lists the user sorted themselves. */
    fun <T> filterKeepingOrder(items: List<T>, query: String, fields: (T) -> List<String>): List<T> {
        if (normalize(query).isEmpty()) return items
        return items.filter { score(query, fields(it)) != null }
    }

    private fun tokenScore(token: String, words: List<String>): Int? {
        var best: Int? = null
        fun offer(score: Int) {
            if (best == null || score > best!!) best = score
        }
        for (word in words) {
            when {
                word == token -> offer(700)
                word.startsWith(token) -> offer(650)
                token.length >= 3 && word.contains(token) -> offer(520)
            }
        }
        if (best != null) return best

        // Initials of consecutive words: "bewd" → "blue eyes white dragon".
        if (token.length >= 2 && token.all { it.isLetterOrDigit() }) {
            val initials = words.mapNotNull { it.firstOrNull() }.joinToString("")
            if (initials.contains(token)) offer(560)
        }

        // Typos: compare with whole words and with word prefixes of the same length (still typing).
        val allowed = when {
            token.length <= 3 -> 0
            token.length <= 6 -> 1
            else -> 2
        }
        if (allowed > 0) {
            for (word in words) {
                val whole = boundedDistance(token, word, allowed)
                if (whole != null) offer(480 - whole * 60)
                if (word.length > token.length) {
                    val prefix = boundedDistance(token, word.substring(0, token.length), allowed)
                    if (prefix != null) offer(450 - prefix * 60)
                }
            }
        }
        return best
    }

    /** Lower case, no accents, punctuation turned into spaces. */
    fun normalize(text: String): String {
        val stripped = Normalizer.normalize(text, Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .lowercase()
        val sb = StringBuilder(stripped.length)
        var lastSpace = true
        for (ch in stripped) {
            when {
                ch.isLetterOrDigit() -> {
                    sb.append(ch)
                    lastSpace = false
                }
                // "Blue-Eyes" and "Blue Eyes" should match; "Urza's" and "Urzas" too.
                ch == '\'' || ch == '’' -> Unit
                !lastSpace -> {
                    sb.append(' ')
                    lastSpace = true
                }
            }
        }
        return sb.toString().trim()
    }

    /** Optimal string alignment distance, or null as soon as it must exceed [max]. */
    internal fun boundedDistance(a: String, b: String, max: Int): Int? {
        if (kotlin.math.abs(a.length - b.length) > max) return null
        val prevPrev = IntArray(b.length + 1)
        var prev = IntArray(b.length + 1) { it }
        var cur = IntArray(b.length + 1)
        for (i in 1..a.length) {
            cur[0] = i
            var rowMin = cur[0]
            for (j in 1..b.length) {
                val cost = if (a[i - 1] == b[j - 1]) 0 else 1
                var v = minOf(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) {
                    v = minOf(v, prevPrev[j - 2] + 1)
                }
                cur[j] = v
                if (v < rowMin) rowMin = v
            }
            if (rowMin > max) return null
            System.arraycopy(prev, 0, prevPrev, 0, prev.size)
            val tmp = prev
            prev = cur
            cur = tmp
        }
        return prev[b.length].takeIf { it <= max }
    }
}
