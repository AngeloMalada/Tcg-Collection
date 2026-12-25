package com.sidedecked.app

import android.app.Application
import android.content.Context
import coil.ImageLoader
import coil.ImageLoaderFactory
import coil.map.Mapper
import com.sidedecked.app.data.local.TcgDatabase
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiClient
import com.sidedecked.app.data.remote.ClerkSession
import com.sidedecked.app.data.remote.ownPicture
import com.sidedecked.app.data.repository.TcgRepository
import com.sidedecked.app.data.sync.NewsNotifier
import com.sidedecked.app.data.sync.SyncManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.OkHttpClient

class SidedeckedApp : Application(), ImageLoaderFactory {
    val api: ApiClient by lazy { ApiClient() }
    val database: TcgDatabase by lazy { TcgDatabase.getInstance(this) }
    val repository: TcgRepository by lazy { TcgRepository(database.tcgDao(), api) }
    val syncManager: SyncManager by lazy {
        SyncManager(
            database = database,
            repository = repository,
            api = api,
            session = ClerkSession,
            prefs = getSharedPreferences("account", Context.MODE_PRIVATE),
            scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        )
    }

    val newsNotifier: NewsNotifier by lazy { NewsNotifier(this, getSharedPreferences("alerts", Context.MODE_PRIVATE)) }

    override fun onCreate() {
        super.onCreate()
        ClerkSession.initialize(this)
        newsNotifier.resume()
    }

    private val prefs by lazy { getSharedPreferences("settings", Context.MODE_PRIVATE) }

    fun getLastSelectedGame(): TcgGame {
        val saved = prefs.getString("selected_game", null)
        return saved?.let { runCatching { TcgGame.valueOf(it) }.getOrNull() } ?: TcgGame.YUGIOH
    }

    fun saveLastSelectedGame(game: TcgGame) {
        prefs.edit().putString("selected_game", game.name).apply()
    }

    fun isLightMode(): Boolean = prefs.getBoolean("light_mode", false)

    fun saveLightMode(enabled: Boolean) {
        prefs.edit().putBoolean("light_mode", enabled).apply()
    }

    fun isUniqueCardsOnly(): Boolean = prefs.getBoolean("unique_cards_only", false)

    fun saveUniqueCardsOnly(enabled: Boolean) {
        prefs.edit().putBoolean("unique_cards_only", enabled).apply()
    }

    /** Whether the invitation to create an account still has to be shown, once per installation. */
    fun takeAccountInvitation(): Boolean {
        val show = !prefs.getBoolean("account_invitation_shown", false)
        prefs.edit().putBoolean("account_invitation_shown", true).apply()
        return show
    }

    fun isTourSeen(): Boolean = prefs.getBoolean("tour_seen", false)

    fun saveTourSeen() {
        prefs.edit().putBoolean("tour_seen", true).apply()
    }

    override fun newImageLoader(): ImageLoader {
        val okHttpClient = OkHttpClient.Builder()
            .followRedirects(true)
            .followSslRedirects(true)
            .addInterceptor { chain ->
                val request = chain.request().newBuilder()
                    .header("User-Agent", "SidedeckedAndroid/1.0")
                    .header("Accept", "*/*")
                    .build()
                chain.proceed(request)
            }
            .build()

        return ImageLoader.Builder(this)
            .okHttpClient(okHttpClient)
            .crossfade(true)
            // Cards stored by earlier versions still have the address at YGOPRODeck.
            .components { add(Mapper<String, String> { url, _ -> ownPicture(url) }) }
            .build()
    }
}
