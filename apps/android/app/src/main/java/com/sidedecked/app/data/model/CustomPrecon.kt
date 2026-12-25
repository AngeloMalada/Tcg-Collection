package com.sidedecked.app.data.model

import kotlinx.serialization.Serializable

/** A preconstructed deck the user typed in. Its cards belong to a set of their own, [setId]. */
@Serializable
data class CustomPrecon(
    val setId: String,
    val name: String,
    val game: TcgGame,
    val category: String,
    val releaseYear: Int,
    val setCode: String,
    val description: String,
    val cards: List<Card>
) {
    @Serializable
    data class Card(val name: String, val quantity: Int)

    companion object {
        const val PRECON_PREFIX = "precon:custom:"

        fun setIdFor(game: TcgGame, preconId: String): String =
            "custom:${game.shortName.lowercase()}:${preconId.removePrefix(PRECON_PREFIX)}"
    }
}
