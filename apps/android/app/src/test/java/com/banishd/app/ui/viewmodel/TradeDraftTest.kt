package com.banishd.app.ui.viewmodel

import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.CardPrice
import com.banishd.app.data.remote.CopyDetails
import com.banishd.app.data.remote.TradeBalance
import org.junit.Assert.assertEquals
import org.junit.Test

class TradeDraftTest {
    private fun card(key: Int, id: String, quantity: Int, foil: Boolean = false) = DraftCard(key, id, id, null, "", quantity, CopyDetails(foil))

    @Test
    fun moneyCountsAndUnknownPricesDoNot() {
        val (sold, wanted, unknown) = listOf(card(1, "a", 2), card(2, "b", 1), card(3, "a", 1, foil = true))
        val draft = TradeDraft(TcgGame.MTG, given = listOf(sold), received = listOf(wanted, unknown))
        val prices = mapOf(sold.price to CardPrice(5.0, false), wanted.price to CardPrice(8.0, false))
        assertEquals(TradeBalance(gave = 10.0, got = 8.0, result = 1.0), draft.balance(moneyIn = 3.0, moneyOut = 0.0, prices))
    }
}
