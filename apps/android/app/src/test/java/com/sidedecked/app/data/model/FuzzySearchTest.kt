package com.sidedecked.app.data.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FuzzySearchTest {

    private fun matches(query: String, vararg fields: String) = FuzzySearch.matches(query, fields.toList())

    @Test
    fun matchesSubstringsPrefixesAndWordsInAnyOrder() {
        assertTrue(matches("bolt", "Lightning Bolt"))
        assertTrue(matches("light", "Lightning Bolt"))
        assertTrue(matches("bolt lightning", "Lightning Bolt"))
        assertTrue(matches("ash joyous", "Ash Blossom & Joyous Spring"))
    }

    @Test
    fun ignoresCaseAccentsAndPunctuation() {
        assertTrue(matches("blue eyes", "Blue-Eyes White Dragon"))
        assertTrue(matches("urzas saga", "Urza's Saga"))
        assertTrue(matches("jotun", "Jötun Grunt"))
    }

    @Test
    fun toleratesTypos() {
        assertTrue(matches("lightnign bolt", "Lightning Bolt"))
        assertTrue(matches("drgon", "Blue-Eyes White Dragon"))
        assertTrue(matches("dragn", "Blue-Eyes White Dragon"))
        assertFalse(matches("xyz", "Lightning Bolt"))
        assertFalse(matches("bolt", "Counterspell"))
    }

    @Test
    fun matchesInitials() {
        assertTrue(matches("bewd", "Blue-Eyes White Dragon"))
        assertTrue(matches("lobewd", "Legend of Blue Eyes White Dragon"))
    }

    @Test
    fun matchesAcrossFields() {
        // Card name in the first field, set code in the second.
        assertTrue(matches("bolt m10", "Lightning Bolt", "M10", "Magic 2010"))
    }

    @Test
    fun filterRanksBestMatchesFirstAndKeepsAllForBlankQuery() {
        val names = listOf("Sol Talisman", "Solemn Simulacrum", "Sol Ring", "Ring of Ma'rûf")
        assertEquals("Sol Ring", FuzzySearch.filter(names, "sol ring") { listOf(it) }.first())
        assertEquals("Ring of Ma'rûf", FuzzySearch.filter(names, "ring") { listOf(it) }.first())
        assertEquals(names, FuzzySearch.filter(names, "  ") { listOf(it) })
        assertEquals(
            listOf("Sol Talisman", "Sol Ring"),
            FuzzySearch.filterKeepingOrder(names, "sol") { listOf(it) }.filter { it.startsWith("Sol ") }
        )
    }

    @Test
    fun boundedDistanceStopsEarly() {
        assertEquals(1, FuzzySearch.boundedDistance("drgon", "dragon", 1))
        assertEquals(1, FuzzySearch.boundedDistance("lgiht", "light", 1))
        assertEquals(null, FuzzySearch.boundedDistance("abcdef", "uvwxyz", 2))
    }
}
