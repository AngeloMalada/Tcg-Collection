package com.sidedecked.app.data.remote

import kotlinx.serialization.Serializable

/** The last message with a friend, and how many of theirs the user has not seen. */
@Serializable
data class ChatSummary(val name: String, val text: String, val mine: Boolean, val unread: Int)

@Serializable
data class Message(
    val id: Int,
    /** Written by the user. */
    val mine: Boolean,
    val text: String,
    /** In milliseconds. */
    val sentAt: Long
)

/** Part of a chat, oldest first. */
@Serializable
data class Messages(val messages: List<Message>, /** Whether there are older ones. */ val more: Boolean)

/** What to notify of, and the [cursor] to ask with the next time. */
@Serializable
data class News(val cursor: String, val notifications: List<NewsNotification>)

@Serializable
data class NewsNotification(
    val title: String,
    val body: String,
    /** Where it leads in the web app. */
    val url: String,
    /** A newer notification takes the place of one with the same tag. */
    val tag: String
)

/** Puts the latest, or older, messages with these. What is missing between a page's first and last was deleted. */
fun List<Message>.merge(page: List<Message>, isLatest: Boolean): List<Message> {
    val first = page.firstOrNull()?.id ?: if (isLatest) 0 else Int.MAX_VALUE
    val last = if (isLatest) Int.MAX_VALUE else page.lastOrNull()?.id ?: 0
    return (filter { it.id < first || it.id > last } + page).sortedBy { it.id }
}

// A full stop or bracket after a link is not part of it.
private val LINK = Regex("""https?://[^\s<>"]*[^\s<>".,;:!?)\]}']""")

/** Where the links in a message are. */
fun linksIn(text: String): List<IntRange> = LINK.findAll(text).map { it.range }.toList()

/** The chosen cards of both sides of a trade as a message, from the user. As in apps/web/lib/trade.ts. */
fun Trade.asOffer(giving: (TradeCard) -> Int, getting: (TradeCard) -> Int, euros: (Double) -> String): String {
    fun side(title: String, cards: List<TradeCard>, chosen: (TradeCard) -> Int): String {
        val lines = cards.filter { chosen(it) > 0 }.map { card ->
            "${chosen(card)}x ${card.cardName}" + card.card?.setCode?.let { " ($it)" }.orEmpty() + if (card.foil) " foil" else ""
        }
        if (lines.isEmpty()) return "$title: nothing"
        return "$title, worth ${euros(cards.total(chosen).amount)}:\n" + lines.joinToString("\n")
    }
    return "Shall we trade?\n\n${side("You get", give, giving)}\n\n${side("I get", get, getting)}"
}
