package com.sidedecked.app.ui.viewmodel

import com.sidedecked.app.data.local.entity.TcgCardEntity
import com.sidedecked.app.data.remote.CardPrice

/** A way to sort cards, as the sort menu shows it. */
interface SortOption {
    val label: String
    val shortLabel: String
}

/** How the entries of the collection or a list are sorted. */
enum class EntrySort(override val label: String, override val shortLabel: String) : SortOption {
    /** The latest first in the collection, possible trades first on the lists of others. */
    DEFAULT("Recently added", "Recent"),
    NAME("Name (A–Z)", "A–Z"),
    NAME_DESC("Name (Z–A)", "Z–A"),
    PRICE("Price (High → Low)", "Price ↓"),
    PRICE_ASC("Price (Low → High)", "Price ↑"),
    RARITY("Rarity (High → Low)", "Rarity"),
    SET("Set (A–Z)", "Set"),
    COPIES("Copies (Most First)", "Copies");

    /** Entries that lack a price, or a rarity or set because they stand for any version, come last. */
    data class Fields(
        val name: String,
        val price: CardPrice?,
        val rarity: String?,
        val setName: String?,
        val collectorNumber: String,
        val quantity: Int,
        val isFavorite: Boolean = false
    ) {
        constructor(name: String, price: CardPrice?, card: TcgCardEntity?, setName: String?, quantity: Int, isFavorite: Boolean = false) :
            this(name, price, card?.rarity, setName.takeIf { card != null }, card?.collectorNumber.orEmpty(), quantity, isFavorite)
    }

    /** Favourites always come first, and equal entries go by name. */
    fun <T> sort(entries: List<T>, fieldsOf: (T) -> Fields): List<T> {
        if (this == DEFAULT) return entries
        val byName = compareBy<Fields, String>(String.CASE_INSENSITIVE_ORDER) { it.name }
        val order: Comparator<Fields> = when (this) {
            DEFAULT, NAME -> byName
            NAME_DESC -> byName.reversed()
            PRICE -> compareBy(nullsLast(reverseOrder())) { it.price?.amount }
            PRICE_ASC -> compareBy(nullsLast()) { it.price?.amount }
            RARITY -> compareBy(nullsLast(reverseOrder())) { it.rarity?.let(::rarityRank) }
            SET -> compareBy<Fields, String?>(nullsLast(String.CASE_INSENSITIVE_ORDER)) { it.setName }
                .thenBy { UniqueCards.naturalNumber(it.collectorNumber) }
                .thenBy { it.collectorNumber }
            COPIES -> compareByDescending { it.quantity }
        }
        return entries.map { it to fieldsOf(it) }
            .sortedWith(compareBy(compareByDescending<Fields> { it.isFavorite }.then(order).then(byName)) { it.second })
            .map { it.first }
    }

    companion object {
        fun rarityRank(rarity: String): Int {
            val r = rarity.trim().lowercase()
            return when {
                r.contains("grand master") -> 8
                r.contains("quarter century") || r.contains("starlight") || r.contains("ghost") -> 7
                r.contains("mythic") || r.contains("secret") || r.contains("collector") || r.contains("ultimate") -> 6
                r.contains("special") || r.contains("bonus") || r.contains("timeshifted") -> 5
                r.contains("ultra") -> 5
                r.contains("super") -> 4
                r.contains("rare") && !r.contains("uncommon") -> 3
                r.contains("uncommon") -> 2
                else -> 1
            }
        }
    }
}
