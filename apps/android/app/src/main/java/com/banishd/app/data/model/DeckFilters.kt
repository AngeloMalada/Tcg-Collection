package com.banishd.app.data.model

import com.banishd.app.data.remote.Banlist
import com.banishd.app.ui.viewmodel.SortOption
import java.text.SimpleDateFormat
import java.util.Locale

/** How tournament decks are sorted; [key] is what the API calls it. */
enum class DeckSort(val key: String, override val label: String, override val shortLabel: String) : SortOption {
    NEW("new", "Newest first", "New"),
    PLACE("place", "Best place first", "Place"),
    PLAYERS("players", "Largest tournament first", "Players")
}

/** Which tournament decks to show. Null is all of them, or for the [banlist] the current format. */
data class DeckFilters(
    /** The worst place to include: 1 leaves only the winners. */
    val top: Int? = null,
    val days: Int? = null,
    /** The day it came into force. */
    val banlist: String? = null,
    val sort: DeckSort = DeckSort.NEW
) {
    val isFiltering: Boolean get() = top != null || days != null || banlist != null

    /** A banlist that is over has no last week. */
    fun withBanlist(chosen: Banlist?) = copy(banlist = chosen?.since, days = if (chosen?.until != null) null else days)

    /** Only Yu-Gi-Oh! decks are kept by banlist. */
    fun of(game: TcgGame) = if (game == TcgGame.YUGIOH) this else copy(banlist = null)

    companion object {
        val TOPS = listOf(null to "All places", 1 to "Winners", 4 to "Top 4", 8 to "Top 8")
        val TIMES = listOf(null to "Any time", 7 to "Last week", 14 to "Last 2 weeks", 30 to "Last month", 90 to "Last 3 months")
    }
}

/** "19 Oct 2026 to now". */
fun periodName(banlist: Banlist): String = "${shortDate(banlist.since)} to ${banlist.until?.let(::shortDate) ?: "now"}"

private fun shortDate(iso: String): String = runCatching {
    SimpleDateFormat("d MMM yyyy", Locale.US).format(SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(iso)!!)
}.getOrDefault(iso)
