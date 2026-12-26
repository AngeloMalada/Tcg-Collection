package com.banishd.app.data.remote

import com.banishd.app.data.model.TcgGame
import kotlinx.serialization.Serializable

/** What the collection is worth, now and before; see apps/api/src/portfolio.ts. */
@Serializable
data class Portfolio(
    val value: Double,
    val copies: Int,
    /** Copies whose price is not known. */
    val unpriced: Int,
    /** Oldest first, at most one a day; the last one is now. */
    val history: List<PortfolioDay>,
    /** Since the first day of [history]; null when that is today. */
    val change: PortfolioChange? = null,
    val gained: List<PortfolioMove>,
    val lost: List<PortfolioMove>,
    /** The cards worth the most, and how many [different] ones there are in all. */
    val top: List<PortfolioTop>,
    val different: Int = top.size,
    /** Null when the user did not say what they paid for any card. */
    val profit: PortfolioProfit? = null,
    /** Gained or lost with cards that were traded or sold; null when that is not known of any. */
    val realised: Double? = null
)

/** [day] as in 2026-12-25. */
@Serializable
data class PortfolioDay(val day: String, val value: Double)

/** How much the value changed, and which parts of that come from prices and from cards that came or went. */
@Serializable
data class PortfolioChange(val total: Double, val prices: Double, val cards: Double)

@Serializable
data class PortfolioCard(
    val id: String,
    val name: String,
    val game: TcgGame,
    val imageUrl: String? = null,
    val setCode: String,
    val quantity: Int,
    /** Part of [quantity]. */
    val foilQuantity: Int = 0,
    val price: CardPrice? = null
)

/** A card whose price went [from] one amount [to] another; [change] is for all copies. */
@Serializable
data class PortfolioMove(val card: PortfolioCard, val from: Double, val to: Double, val change: Double)

/** What the [copies] with a purchase cost, and are worth now. */
@Serializable
data class PortfolioProfit(
    val copies: Int,
    val paid: Double,
    val worth: Double,
    val change: Double,
    /** The greatest gain first. */
    val cards: List<CardOfProfit>
)

@Serializable
data class CardOfProfit(val card: PortfolioCard, val copies: Int, val paid: Double, val worth: Double, val change: Double)

@Serializable
data class PortfolioTop(val card: PortfolioCard, val worth: Double)
