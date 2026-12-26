package com.banishd.app.data.remote

import com.banishd.app.data.model.TotalPrice
import kotlinx.serialization.Serializable
import kotlin.math.abs
import kotlin.math.roundToLong

/** Usernames of the user's friends, and of people whose request, or to whom the user's, is unanswered. */
@Serializable
data class Friends(
    val friends: List<String> = emptyList(),
    val received: List<String> = emptyList(),
    val sent: List<String> = emptyList(),
    /** Those the user has written with, the latest first. */
    val chats: List<ChatSummary> = emptyList(),
    val blocked: List<String> = emptyList()
) {
    /** How many requests and messages the user has not seen to. */
    val news: Int get() = received.size + chats.sumOf { it.unread }
}

/** A friend, with their lists that the user may see. */
@Serializable
data class Friend(val username: String, val lists: List<ApiListSummary>)

/** What the user has that a friend wants, and what the friend offers that the user wants. */
@Serializable
data class Trade(val give: List<TradeCard>, val get: List<TradeCard>)

@Serializable
data class TradeCard(
    /** Null for any version of the card. */
    val cardId: String? = null,
    val cardName: String,
    val foil: Boolean,
    /** As many as could change hands, */
    val quantity: Int,
    /** and as many as to start with. */
    val suggested: Int,
    /** Whether it is on a trade list, and not only in the collection. */
    val listed: Boolean,
    val price: CardPrice? = null,
    val card: ApiCard? = null
) {
    val key get() = "$foil|${cardId ?: cardName}"
}

/** Which side of a trade is worth more, in words. As in apps/web/lib/trade.ts. */
fun balanceOf(give: Double, get: Double, name: String, euros: (Double) -> String): String {
    val cents = ((give - get) * 100).roundToLong()
    val amount = euros(abs(cents) / 100.0)
    return when {
        cents == 0L && give == 0.0 -> "Choose cards to compare both sides."
        cents == 0L -> "Both sides are worth the same."
        cents > 0 -> "You give $amount more than you get."
        else -> "$name gives $amount more than you do."
    }
}

/** What the chosen number of copies of each card cost together. */
fun List<TradeCard>.total(chosen: (TradeCard) -> Int): TotalPrice =
    TotalPrice.of(map { chosen(it) to it.price }) ?: TotalPrice(0.0, sumOf(chosen))
