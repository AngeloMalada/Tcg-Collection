package com.banishd.app.data.remote

import com.banishd.app.data.model.TcgGame
import kotlinx.serialization.Serializable

/** Cards that changed hands; [price] is that of one on that day, and [now] today's. */
@Serializable
data class TradedCard(
    val cardId: String,
    val name: String,
    val foil: Boolean,
    val condition: CardCondition,
    val language: CardLanguage,
    val quantity: Int,
    val price: Double? = null,
    val now: Double? = null,
    val imageUrl: String? = null
)

/** What the cards of both sides are worth, and how much better or worse the user came out, money included. */
@Serializable
data class TradeBalance(val gave: Double, val got: Double, val result: Double)

/** A trade, sale or purchase the user wrote down. */
@Serializable
data class RecordedTrade(
    val id: Int,
    val partner: String,
    val note: String,
    val day: String,
    val moneyIn: Double,
    val moneyOut: Double,
    val given: List<TradedCard>,
    val received: List<TradedCard>,
    /** At the prices of that day, */
    val then: TradeBalance,
    /** and at today's. */
    val now: TradeBalance,
    /** What came in for the cards given away, over what they had cost; null if that is not known. */
    val realised: Double? = null,
    /** Copies whose price was not known that day. */
    val unpriced: Int
) {
    val title: String
        get() {
            val kind = tradeKind(given.size, received.size)
            val word = when (kind) {
                "Sale" -> "to"
                "Purchase" -> "from"
                else -> "with"
            }
            return if (partner.isEmpty()) kind else "$kind $word $partner"
        }
}

/** Without cards on one side it is a sale or a purchase. */
fun tradeKind(given: Int, received: Int): String = if (received == 0) "Sale" else if (given == 0) "Purchase" else "Trade"

@Serializable
data class TradeTotals(val then: Double, val now: Double, val realised: Double? = null)

@Serializable
data class RecordedTrades(val trades: List<RecordedTrade>, val totals: TradeTotals)

@Serializable
data class NewTradedCard(
    val cardId: String,
    val foil: Boolean,
    val condition: CardCondition,
    val language: CardLanguage,
    val quantity: Int
)

@Serializable
data class NewTrade(
    val game: TcgGame,
    val partner: String,
    val note: String,
    val day: String,
    val given: List<NewTradedCard>,
    val received: List<NewTradedCard>,
    val moneyIn: Double,
    val moneyOut: Double
)
