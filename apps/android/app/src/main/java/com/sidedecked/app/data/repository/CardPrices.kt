package com.sidedecked.app.data.repository

import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiClient
import com.sidedecked.app.data.remote.CardPrice
import com.sidedecked.app.data.remote.PriceRequest
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.IOException

/** Prices from Cardmarket, remembered while the app runs. Without a connection there are none. */
class CardPrices(private val api: ApiClient, private val now: () -> Long = System::currentTimeMillis) {

    private data class Key(val game: TcgGame, val card: PriceRequest)
    private data class Known(val price: CardPrice?, val at: Long)

    private val known = MutableStateFlow<Map<Key, Known>>(emptyMap())
    private val loading = Mutex()

    /** The known prices of [cards], as they come in. */
    fun observe(game: TcgGame, cards: Collection<PriceRequest>): Flow<Map<PriceRequest, CardPrice>> = channelFlow {
        launch { load(game, cards) }
        known.collect { all ->
            send(cards.mapNotNull { card -> all[Key(game, card)]?.price?.let { card to it } }.toMap())
        }
    }

    private suspend fun load(game: TcgGame, cards: Collection<PriceRequest>) = loading.withLock {
        val missing = cards.distinct().filter { card ->
            // Cardmarket has new prices once a day; one the server did not know yet may be there soon.
            known.value[Key(game, card)]?.let { now() - it.at > if (it.price != null) 12 * HOUR else HOUR / 60 } ?: true
        }
        try {
            // As many as the server finds without putting some off until later.
            for (part in missing.chunked(300)) {
                val prices = api.fetchPrices(game, part)
                known.update { all -> all + part.zip(prices) { card, price -> Key(game, card) to Known(price, now()) } }
            }
        } catch (e: IOException) {
            // Cards are shown without a price, and asked for again next time.
        }
    }

    companion object {
        private const val HOUR = 3_600_000L

        /** The cheapest of [prices], for an entry that stands for all of them. */
        fun cheapest(prices: List<CardPrice?>): CardPrice? =
            prices.filterNotNull().minByOrNull { it.amount }?.let { it.copy(from = it.from || prices.size > 1) }
    }
}
