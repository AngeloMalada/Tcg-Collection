package com.tcgvault.app.data.remote

import com.tcgvault.app.data.model.TcgGame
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

/** A notification to show about the latest alerts, if there are any, and the id of the last one. */
@Serializable
data class AlertNews(val last: Int, val notification: AlertNotification? = null)

@Serializable
data class AlertNotification(val title: String, val body: String, /** Where it leads in the web app. */ val url: String)
