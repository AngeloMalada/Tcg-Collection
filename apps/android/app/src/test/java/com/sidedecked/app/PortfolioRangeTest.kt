package com.sidedecked.app

import com.sidedecked.app.data.model.PortfolioRange
import com.sidedecked.app.data.model.ticksFor
import com.sidedecked.app.data.remote.PortfolioDay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PortfolioRangeTest {
    private fun history(vararg days: String) = days.map { PortfolioDay(it, 1.0) }

    @Test
    fun `a period is only named once it has been recorded from end to end`() {
        assertEquals("in the last 7 days", PortfolioRange.WEEK.periodOf(history("2026-12-18", "2026-12-25")))
        assertEquals("since 20 Dec 2026", PortfolioRange.WEEK.periodOf(history("2026-12-20", "2026-12-25")))
        assertEquals("since 1 Dec 2026", PortfolioRange.MAX.periodOf(history("2026-12-01", "2026-12-25")))
    }

    @Test
    fun `the axis has a few round numbers around all values`() {
        assertEquals(listOf(35.0, 40.0, 45.0, 50.0), ticksFor(listOf(38.2, 47.0)))
        for (values in listOf(listOf(0.0), listOf(39.12), listOf(1234.5, 1234.6), listOf(0.02, 9800.0))) {
            val ticks = ticksFor(values)
            assertTrue("$ticks", ticks.size in 2..5 && ticks.first() <= values.min() && ticks.last() >= values.max())
        }
    }
}
