package com.sidedecked.app.data.model

import kotlinx.serialization.Serializable
import kotlin.math.max

enum class DuelMode(val title: String, val starts: List<Int>, val playerCounts: List<Int>, /** How many play it, most of the time. */ val usualCount: Int) {
    YUGIOH("Yu-Gi-Oh!", listOf(8000, 4000), listOf(2), 2),
    COMMANDER("Commander", listOf(40), listOf(2, 3, 4), 4),
    MAGIC("Standard", listOf(20), listOf(2, 3, 4), 2);

    companion object {
        /** The first is the usual one. */
        fun of(game: TcgGame): List<DuelMode> = when (game) {
            TcgGame.YUGIOH -> listOf(YUGIOH)
            TcgGame.MTG -> listOf(COMMANDER, MAGIC)
        }
    }
}

@Serializable
data class DuelPlayer(
    val life: Int,
    val poison: Int = 0,
    /** The damage from the commander of each player, by their place at the table. */
    val commander: List<Int>
)

/** A game that is being counted. The web app counts the same way, see lib/duel.ts. */
@Serializable
data class Duel(
    val mode: DuelMode,
    /** The life everyone starts with. */
    val start: Int,
    val players: List<DuelPlayer>,
    /** The players before each change, to go back. */
    val past: List<List<DuelPlayer>> = emptyList()
) {
    constructor(mode: DuelMode, count: Int, start: Int = mode.starts.first()) :
        this(mode, start, List(count) { DuelPlayer(start, commander = List(count) { 0 }) })

    private fun change(index: Int, next: DuelPlayer): Duel =
        if (next == players[index]) this
        else copy(players = players.with(index, next), past = (past + listOf(players)).takeLast(STEPS_BACK))

    /** Life can go below zero in Magic, where some cards keep a player in the game. */
    fun changeLife(index: Int, delta: Int): Duel {
        val least = if (mode == DuelMode.YUGIOH) 0 else -MOST_LIFE
        val player = players[index]
        return change(index, player.copy(life = (player.life + delta).coerceIn(least, MOST_LIFE)))
    }

    fun halveLife(index: Int): Duel = change(index, players[index].let { it.copy(life = (it.life + 1) / 2) })

    fun changePoison(index: Int, delta: Int): Duel =
        change(index, players[index].let { it.copy(poison = max(0, it.poison + delta)) })

    /** Damage from the commander of player [from], which also costs life. */
    fun changeCommanderDamage(index: Int, from: Int, delta: Int): Duel {
        val player = players[index]
        val before = player.commander[from]
        val damage = max(0, before + delta)
        return change(index, player.copy(life = player.life - (damage - before), commander = player.commander.with(from, damage)))
    }

    fun undo(): Duel = if (past.isEmpty()) this else copy(players = past.last(), past = past.dropLast(1))

    fun isOut(player: DuelPlayer): Boolean = player.life <= 0 ||
        (mode != DuelMode.YUGIOH && player.poison >= POISON_LIMIT) ||
        (mode == DuelMode.COMMANDER && player.commander.any { it >= COMMANDER_LIMIT })

    /** The players on the far side of the screen, who look at it upside down, from left to right. */
    val far: List<Int> get() = players.indices.drop(near.size).reversed()
    val near: List<Int> get() = players.indices.take((players.size + 1) / 2)

    companion object {
        const val POISON_LIMIT = 10
        const val COMMANDER_LIMIT = 21
        private const val MOST_LIFE = 999_999
        private const val STEPS_BACK = 200
    }
}

private fun <T> List<T>.with(index: Int, value: T): List<T> = mapIndexed { i, old -> if (i == index) value else old }
