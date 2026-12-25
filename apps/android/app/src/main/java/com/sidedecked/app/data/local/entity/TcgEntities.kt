package com.sidedecked.app.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import com.sidedecked.app.data.model.CardListType
import com.sidedecked.app.data.model.TcgGame

@Entity(
    tableName = "tcg_sets",
    indices = [Index(value = ["game"]), Index(value = ["code"])]
)
data class TcgSetEntity(
    @PrimaryKey val id: String,
    val game: TcgGame,
    val code: String,
    val name: String,
    val releaseDate: String,
    val cardCount: Int,
    val setType: String,
    val iconUrl: String? = null,
    val cardsLoaded: Boolean = false,
    val isFavorite: Boolean = false
)

@Entity(
    tableName = "tcg_cards",
    indices = [Index(value = ["setId"]), Index(value = ["game"]), Index(value = ["name"])]
)
data class TcgCardEntity(
    @PrimaryKey val id: String,
    val setId: String,
    val game: TcgGame,
    val name: String,
    val collectorNumber: String,
    val rarity: String,
    val cardType: String,
    val manaOrStats: String,
    val description: String,
    val imageUrl: String? = null,
    val isFavorite: Boolean = false
)

@Entity(tableName = "collection_entries")
data class CollectionEntryEntity(
    @PrimaryKey val cardId: String,
    val quantity: Int,
    val foilQuantity: Int = 0,
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "precon_decks",
    indices = [Index(value = ["game"])]
)
data class PreconDeckEntity(
    @PrimaryKey val id: String,
    val game: TcgGame,
    val name: String,
    val category: String,
    val releaseYear: Int,
    val setCode: String,
    val description: String,
    val ownedCount: Int = 0,
    val isCustom: Boolean = false,
    val deckFileName: String? = null,
    val isFavorite: Boolean = false
)

@Entity(
    tableName = "precon_cards",
    indices = [Index(value = ["preconId"]), Index(value = ["cardId"])]
)
data class PreconCardEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val preconId: String,
    val cardId: String,
    val cardName: String,
    val quantityInDeck: Int
)

/** One of the user's lists. It holds cards of one game. */
@Entity(tableName = "card_lists")
data class CardListEntity(
    /** A UUID, the same on every device and in the list's link. */
    @PrimaryKey val id: String,
    val name: String,
    val game: TcgGame,
    val type: CardListType,
    /** Everyone may see a public list; a private one only the people it is shared with. */
    val isPublic: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    /** Its any-version cards say how many are needed in all; it shows the ones the user still lacks. */
    val missingOnly: Boolean = false
)

/**
 * A card on one of the user's lists: either one printing ([cardId] set, [entryKey] = card id) or any
 * version of a card ([cardId] null, [entryKey] = [anyVersionKey]). Holo / foil copies are separate.
 */
@Entity(
    tableName = "card_list_cards",
    primaryKeys = ["listId", "entryKey", "foil"],
    indices = [Index(value = ["cardId"])]
)
data class ListCardEntity(
    val listId: String,
    val entryKey: String,
    val foil: Boolean,
    val cardId: String?,
    val cardName: String,
    val quantity: Int,
    val updatedAt: Long = System.currentTimeMillis()
) {
    companion object {
        fun anyVersionKey(game: TcgGame, name: String): String =
            "any:${game.name}:${name.trim().lowercase()}"
    }
}
