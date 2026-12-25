package com.sidedecked.app.ui.viewmodel

import com.sidedecked.app.data.remote.CardPrice
import org.junit.Assert.assertEquals
import org.junit.Test

class EntrySortTest {
    private fun entry(name: String, price: Double?, set: String?, number: String = "1", rarity: String = "Common", quantity: Int = 1) =
        EntrySort.Fields(name, price?.let { CardPrice(it, false) }, rarity.takeIf { set != null }, set, number, quantity)

    private val entries = listOf(
        entry("any", 3.0, null),
        entry("b", null, "Beta", "10", "Secret Rare"),
        entry("a", 1.0, "Beta", "9", "Super Rare", 4),
        entry("c", 20.0, "Alpha")
    )

    private fun order(sort: EntrySort) = sort.sort(entries) { it }.joinToString(" ") { it.name }

    @Test
    fun whatIsUnknownComesLast() {
        assertEquals("any b a c", order(EntrySort.DEFAULT))
        assertEquals("a any b c", order(EntrySort.NAME))
        assertEquals("c b any a", order(EntrySort.NAME_DESC))
        assertEquals("c any a b", order(EntrySort.PRICE))
        assertEquals("a any c b", order(EntrySort.PRICE_ASC))
        assertEquals("b a c any", order(EntrySort.RARITY))
        assertEquals("c a b any", order(EntrySort.SET))
        assertEquals("a any b c", order(EntrySort.COPIES))
    }

    @Test
    fun favouritesComeFirst() {
        assertEquals("b", EntrySort.PRICE.sort(entries) { it.copy(isFavorite = it.name == "b") }.first().name)
    }
}
