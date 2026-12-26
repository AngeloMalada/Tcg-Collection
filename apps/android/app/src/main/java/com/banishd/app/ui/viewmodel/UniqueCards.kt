package com.banishd.app.ui.viewmodel

import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.local.model.CollectionStats
import com.banishd.app.data.local.model.SetWithProgress
import com.banishd.app.data.model.CopyKind

/**
 * "Unique cards only" mode: every printing of the same card within a set (alternate art,
 * showcase, borderless, extended art, ...) is condensed into one entry. The entry shows the
 * base printing (lowest collector number) and the owned counts of all printings combined.
 */
object UniqueCards {

    /** A condensed list plus, for each condensed entry, the printings it stands for. */
    data class Condensed(
        val cards: List<CardWithCollection>,
        val membersByRepresentativeId: Map<String, List<CardWithCollection>>
    )

    fun naturalNumber(raw: String): Int =
        Regex("\\d+").find(raw)?.value?.toIntOrNull() ?: Int.MAX_VALUE

    private val basePrintingOrder: Comparator<CardWithCollection> =
        compareBy<CardWithCollection> { naturalNumber(it.card.collectorNumber) }
            .thenBy { it.card.collectorNumber }
            .thenBy { it.card.id }

    /** Groups by set + card name, keeping the order in which each card first appears. */
    fun condense(cards: List<CardWithCollection>): Condensed {
        val groups = cards.groupBy { it.card.setId to it.card.name }
        val members = HashMap<String, List<CardWithCollection>>(groups.size)
        val condensed = groups.values.map { group ->
            val base = group.minWith(basePrintingOrder)
            members[base.card.id] = group
            if (group.size == 1) {
                base
            } else {
                base.copy(
                    ownedQuantity = group.sumOf { it.ownedQuantity },
                    foilQuantity = group.sumOf { it.foilQuantity },
                    variantCount = group.size
                )
            }
        }
        return Condensed(condensed, members)
    }

    /**
     * Which printing a "-1" on a condensed entry should remove: the base printing if it is
     * owned, otherwise the owned variant with the highest collector number. With a [kind], only
     * copies of that kind count.
     */
    fun cardIdToDecrement(representativeId: String, members: List<CardWithCollection>, kind: CopyKind? = null): String? {
        members.firstOrNull { it.card.id == representativeId && it.copies(kind) > 0 }
            ?.let { return it.card.id }
        return members
            .filter { it.copies(kind) > 0 }
            .maxWithOrNull(basePrintingOrder)
            ?.card?.id
    }

    fun setProgress(item: SetWithProgress): SetWithProgress {
        // Until a set's cards are downloaded only the official (variant-inclusive) count is known.
        val total = if (item.set.cardsLoaded && item.distinctNameCount > 0) {
            item.distinctNameCount
        } else {
            item.set.cardCount
        }
        return item.copy(
            set = item.set.copy(cardCount = total),
            collectedUniqueCount = item.collectedDistinctNameCount
        )
    }

    fun stats(stats: CollectionStats): CollectionStats =
        stats.copy(uniqueCards = stats.uniqueNameCards)
}
