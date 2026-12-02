package com.tcgvault.app.data.local.model

import androidx.room.Embedded
import com.tcgvault.app.data.local.entity.PreconDeckEntity
import com.tcgvault.app.data.local.entity.TcgCardEntity
import com.tcgvault.app.data.local.entity.TcgSetEntity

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
