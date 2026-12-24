package com.tcgvault.app.data.local.model

import androidx.room.Embedded
import com.tcgvault.app.data.local.entity.CardListEntity
import com.tcgvault.app.data.local.entity.PreconDeckEntity
import com.tcgvault.app.data.local.entity.TcgCardEntity
import com.tcgvault.app.data.local.entity.TcgSetEntity
import com.tcgvault.app.data.model.CardListType
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.PriceRequest

data class SetWithProgress(
    @Embedded val set: TcgSetEntity,
    val collectedUniqueCount: Int,
    val totalOwnedCopies: Int,
    /** Distinct card names in the set: alternate arts / variants of one card count once. */
    val distinctNameCount: Int = 0,
    val collectedDistinctNameCount: Int = 0
) {
    val displayTotalCards: Int
        get() = maxOf(set.cardCount, collectedUniqueCount).coerceAtLeast(1)

    val progressFraction: Float
        get() = (collectedUniqueCount.toFloat() / displayTotalCards.toFloat()).coerceIn(0f, 1f)
}

data class CardWithCollection(
    @Embedded val card: TcgCardEntity,
    val ownedQuantity: Int,
    val foilQuantity: Int,
    val setName: String = "",
    val setCode: String = "",
    /** How many printings (alternate arts, showcase, etc.) this entry stands for in unique mode. */
    val variantCount: Int = 1
) {
    val isCollected: Boolean get() = ownedQuantity > 0
}

data class PreconWithSummary(
    @Embedded val precon: PreconDeckEntity,
    val totalCardsInDeck: Int,
    val uniqueCardsInDeck: Int
)

data class PreconCardDetail(
    val cardId: String,
    val cardName: String,
    val quantityInDeck: Int,
    val ownedQuantity: Int,
    val cardType: String,
    val rarity: String,
    val imageUrl: String?
)

data class CollectionStats(
    val totalCopies: Int = 0,
    val uniqueCards: Int = 0,
    /** Owned cards counted once per name within each set, ignoring variant printings. */
    val uniqueNameCards: Int = 0,
    val yugiohCopies: Int = 0,
    val mtgCopies: Int = 0,
    val ownedPrecons: Int = 0,
    val setsStarted: Int = 0
)

/** One of the user's lists with the number of copies on it. */
data class CardListWithCount(@Embedded val list: CardListEntity, val cards: Int)

/** One of the user's lists with how many copies of a certain card are on it. */
data class CardOnList(val id: String, val name: String, val type: CardListType, val quantity: Int)

/** Copies of the card called [name], over all printings. */
data class NameCount(val name: String, val quantity: Int)

/**
 * An entry of one of the user's lists: a specific printing ([card] set) or any version of [cardName]
 * ([card] null), with how many the user owns for context.
 */
data class CardListItem(
    val entryKey: String,
    val foil: Boolean,
    val listQuantity: Int,
    val cardName: String,
    val game: TcgGame,
    @Embedded(prefix = "card_") val card: TcgCardEntity?,
    val setCode: String?,
    val setName: String?,
    val imageUrl: String?,
    val ownedQuantity: Int,
    val foilQuantity: Int
) {
    val isAnyVersion: Boolean get() = card == null

    fun toPriceRequest() = PriceRequest(entryKey.takeUnless { it.startsWith("any:") }, cardName, foil)

    /** The printing in the shape the shared card detail sheet expects, or null for "any version". */
    fun asCardWithCollection(): CardWithCollection? = card?.let {
        CardWithCollection(
            card = it,
            ownedQuantity = ownedQuantity,
            foilQuantity = foilQuantity,
            setName = setName.orEmpty(),
            setCode = setCode.orEmpty()
        )
    }
}
