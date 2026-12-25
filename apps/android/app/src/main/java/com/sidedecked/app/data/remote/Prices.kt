package com.sidedecked.app.data.remote

import com.sidedecked.app.data.model.TcgGame
import kotlinx.serialization.Serializable

/** What a card costs, sold for on average in the last 7 and 30 days, and cost on each day the server knows of. */
@Serializable
data class CardPriceHistory(
    val price: CardPrice? = null,
    val week: Double? = null,
    val month: Double? = null,
    /** Oldest first; the last one is now. */
    val history: List<PortfolioDay>
)

/** Copies of a card the user bought; [price] is that of one. */
@Serializable
data class Purchase(val id: Int, val copies: Int, val price: Double)

@Serializable
data class CardProfit(val copies: Int, val paid: Double, val worth: Double, val change: Double)

/** What the user paid for a card; [profit] is null when they no longer have it or its price is not known. */
@Serializable
data class CardPurchases(val purchases: List<Purchase>, val profit: CardProfit? = null)

/** From how many percent on the user is told about a price change; null for never. */
@Serializable
data class AlertPercentages(val collection: Int?, val wants: Int?) {
    val isOn: Boolean get() = collection != null || wants != null
}

/** The user's choice, and which price changes they were told about lately, the newest first. */
@Serializable
data class PriceAlerts(val collection: Int? = null, val wants: Int? = null, val alerts: List<PriceAlert>) {
    val percentages get() = AlertPercentages(collection, wants)
}

@Serializable
data class PriceAlert(
    val id: Int,
    val day: String,
    /** COLLECTION or WANTS. */
    val source: String,
    val game: TcgGame,
    val cardName: String,
    val foil: Boolean,
    val from: Double,
    val to: Double,
    /** Null when it is about any version of the card. */
    val card: ApiCard? = null
)
