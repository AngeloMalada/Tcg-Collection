package com.tcgvault.app.ui.viewmodel

import android.content.Context
import android.content.SharedPreferences
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import com.tcgvault.app.TcgVaultApp
import com.tcgvault.app.data.model.Duel
import com.tcgvault.app.data.model.DuelMode
import com.tcgvault.app.data.model.TcgGame
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** The game being counted. It stays on this device, one for each card game, until a new one is started. */
class DuelViewModel(private val prefs: SharedPreferences, private val game: TcgGame) : ViewModel() {
    private val modes = DuelMode.of(game)
    private val _duel = MutableStateFlow(saved() ?: Duel(modes.first(), if (game == TcgGame.MTG) 4 else 2))
    val duel: StateFlow<Duel> = _duel.asStateFlow()

    fun update(change: (Duel) -> Duel) {
        _duel.value = change(_duel.value)
        prefs.edit().putString(game.name, Json.encodeToString(_duel.value)).apply()
    }

    private fun saved(): Duel? = runCatching { Json.decodeFromString<Duel>(prefs.getString(game.name, null)!!) }
        .getOrNull()?.takeIf { it.mode in modes }

    class Factory(private val app: TcgVaultApp, private val game: TcgGame) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            DuelViewModel(app.getSharedPreferences("duel", Context.MODE_PRIVATE), game) as T
    }
}
