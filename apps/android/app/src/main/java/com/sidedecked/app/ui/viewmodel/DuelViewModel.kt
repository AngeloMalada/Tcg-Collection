package com.sidedecked.app.ui.viewmodel

import android.content.Context
import android.content.SharedPreferences
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import com.sidedecked.app.SidedeckedApp
import com.sidedecked.app.data.model.Duel
import com.sidedecked.app.data.model.DuelMode
import com.sidedecked.app.data.model.TcgGame
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** The game being counted. It stays on this device, one for each card game, until a new one is started. */
class DuelViewModel(private val prefs: SharedPreferences, private val game: TcgGame) : ViewModel() {
    private val modes = DuelMode.of(game)
    private val last = saved()
    private val _duel = MutableStateFlow(last ?: modes.first().let { Duel(it, it.usualCount) })

    /** Whether to ask what to play, as nothing was played yet and there is a choice. */
    val asksFormat = last == null && modes.size > 1
    val duel: StateFlow<Duel> = _duel.asStateFlow()

    fun update(change: (Duel) -> Duel) {
        _duel.value = change(_duel.value)
        prefs.edit().putString(game.name, Json.encodeToString(_duel.value)).apply()
    }

    private fun saved(): Duel? = runCatching { Json.decodeFromString<Duel>(prefs.getString(game.name, null)!!) }
        .getOrNull()?.takeIf { it.mode in modes }

    class Factory(private val app: SidedeckedApp, private val game: TcgGame) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            DuelViewModel(app.getSharedPreferences("duel", Context.MODE_PRIVATE), game) as T
    }
}
