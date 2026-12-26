package com.banishd.app.ui.theme

import org.junit.Assert.assertEquals
import org.junit.Test

class LookTest {
    @Test
    fun `a theme starts with its first accent`() {
        for (theme in AppTheme.entries) assertEquals(theme.palette, Look(theme).palette)
        assertEquals(Accent.YELLOW.color, Look(AppTheme.PURPLE).palette.accent)
    }

    @Test
    fun `each theme keeps its own accent`() {
        val look = Look(AppTheme.PURPLE, mapOf(AppTheme.PURPLE to Accent.MINT, AppTheme.GREEN to Accent.GOLD))
        assertEquals(Accent.MINT.color, look.palette.accent)
        assertEquals(Accent.GOLD.color, look.copy(theme = AppTheme.GREEN).palette.accent)
        assertEquals(Accent.SKY.color, look.copy(theme = AppTheme.ORANGE).palette.accent)
    }

    @Test
    fun `an accent that a theme does not offer is left out`() {
        assertEquals(AppTheme.WHITE.palette, Look(AppTheme.WHITE, mapOf(AppTheme.WHITE to Accent.MINT)).palette)
    }
}
