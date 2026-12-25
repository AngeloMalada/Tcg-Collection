package com.sidedecked.app.data.model

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class DuelTest {
    private val Duel.lives get() = players.map { it.life }

    @Test
    fun yugiohLifePointsStopAtZeroAndGoBack() {
        val duel = Duel(DuelMode.YUGIOH, 2).changeLife(1, -2550).halveLife(1)
        assertEquals(listOf(8000, 2725), duel.lives)
        assertEquals(listOf(8000, 1363), duel.halveLife(1).lives)
        val lost = duel.changeLife(1, -9000)
        assertEquals(listOf(8000, 0), lost.lives)
        assertEquals(listOf(false, true), lost.players.map(lost::isOut))
        assertSame(lost, lost.changeLife(1, -100)) // nothing to undo
        assertEquals(listOf(8000, 8000), lost.undo().undo().undo().undo().lives)
    }

    @Test
    fun commanderDamageCostsLife() {
        var duel = Duel(DuelMode.COMMANDER, 4).changeCommanderDamage(0, 2, 20)
        assertEquals(DuelPlayer(20, 0, listOf(0, 0, 20, 0)), duel.players[0])
        val another = duel.changeCommanderDamage(0, 1, 1)
        assertFalse(another.isOut(another.players[0]))
        duel = duel.changeCommanderDamage(0, 2, 1)
        assertTrue(duel.isOut(duel.players[0]))
        assertEquals(Duel(DuelMode.COMMANDER, 4).players, duel.changeCommanderDamage(0, 2, -30).players)
    }

    @Test
    fun poisonEndsAGameOfMagicAndLifeMayGoBelowZero() {
        val duel = Duel(DuelMode.MAGIC, 2).changeLife(0, -22).changePoison(1, 10)
        assertEquals(listOf(-2, 20), duel.lives)
        assertTrue(duel.players.all(duel::isOut))
        assertEquals(duel, Json.decodeFromString<Duel>(Json.encodeToString(duel)))
    }

    @Test
    fun playersSitAroundTheScreen() {
        fun seats(count: Int) = Duel(DuelMode.MAGIC, count).let { it.near to it.far }
        assertEquals(listOf(0) to listOf(1), seats(2))
        assertEquals(listOf(0, 1) to listOf(2), seats(3))
        assertEquals(listOf(0, 1) to listOf(3, 2), seats(4))
    }
}
