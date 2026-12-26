package com.banishd.app.ui.screens

import org.junit.Assert.assertEquals
import org.junit.Test

class TimeAgoTest {
    @Test
    fun saysHowLongAgo() {
        val now = 1_800_000_000_000
        val minute = 60_000L
        assertEquals(
            listOf("Just now", "5 min ago", "3 h ago"),
            listOf(10L, 5 * minute, 200 * minute).map { timeAgo(now - it, now) }
        )
    }
}
