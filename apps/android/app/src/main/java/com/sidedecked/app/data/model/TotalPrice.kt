package com.sidedecked.app.data.model

import com.sidedecked.app.data.remote.CardPrice

/** What all copies on a list cost together. */
data class TotalPrice(
    val amount: Double,
    /** Copies whose price is not known, which are not in [amount]. */
    val unpriced: Int
) {
    companion object {
        /** Null when no price is known at all, such as without a connection. */
        fun of(entries: List<Pair<Int, CardPrice?>>): TotalPrice? {
            val priced = entries.mapNotNull { (quantity, price) -> price?.let { quantity to it } }
            if (priced.isEmpty()) return null
            return TotalPrice(
                amount = priced.sumOf { (quantity, price) -> quantity * price.amount },
                unpriced = entries.sumOf { it.first } - priced.sumOf { it.first }
            )
        }
    }
}
