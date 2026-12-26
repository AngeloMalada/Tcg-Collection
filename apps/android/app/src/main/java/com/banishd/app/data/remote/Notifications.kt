package com.banishd.app.data.remote

import com.banishd.app.data.model.TcgGame
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Something the user was told. */
@Serializable
data class StoredNotification(
    val id: Int,
    val title: String,
    val body: String,
    /** Where it leads in the web app. */
    val url: String,
    /** Begins with what it is about, such as "friend:". */
    val tag: String,
    /** In milliseconds. */
    val sentAt: Long,
    val seen: Boolean
)

@Serializable
data class StoredNotifications(val notifications: List<StoredNotification>)

enum class PriceDirection(val label: String) { BELOW("Below"), ABOVE("Above") }

/** A price the user waits for. */
@Serializable
data class PriceTarget(
    val id: Int,
    val cardId: String,
    val game: TcgGame,
    val foil: Boolean,
    val direction: PriceDirection,
    val price: Double,
    /** What it cost when it got there; null until then. */
    val reachedPrice: Double? = null,
    val cardName: String,
    val collectorNumber: String,
    val imageUrl: String? = null,
    /** What it costs today. */
    val now: Double? = null
)

@Serializable
data class NewPriceTarget(val cardId: String, val foil: Boolean, val direction: PriceDirection, val price: Double)

/** The user's page on the web, for everyone with the link. */
@Serializable
data class PublicPage(val username: String, @SerialName("public") val isPublic: Boolean, val about: String)
