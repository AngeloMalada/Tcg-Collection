package com.sidedecked.app

import com.sidedecked.app.data.model.TotalPrice
import com.sidedecked.app.data.remote.CardPrice
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TotalPriceTest {
    @Test
    fun `every copy counts, and what has no price is told apart`() {
        val entries = listOf(3 to CardPrice(1.5, false), 1 to CardPrice(2.0, true), 2 to null)
        assertEquals(TotalPrice(6.5, unpriced = 2), TotalPrice.of(entries))
        assertEquals(TotalPrice(4.5, unpriced = 0), TotalPrice.of(entries.take(1)))
        assertNull(TotalPrice.of(entries.takeLast(1)))
    }
}
