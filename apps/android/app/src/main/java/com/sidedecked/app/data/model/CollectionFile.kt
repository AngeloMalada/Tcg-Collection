package com.sidedecked.app.data.model

import com.sidedecked.app.data.local.model.CardWithCollection

/** The collection as a CSV file, with the same columns as the web app's (apps/api/src/transfer.ts), which also reads files. */
object CollectionFile {
    private val columns = listOf("Quantity", "Name", "Set code", "Set name", "Collector number", "Rarity", "Card ID")

    /** What the server accepts. */
    const val MAX_SIZE = 3_000_000

    fun write(cards: List<CardWithCollection>): String =
        (listOf(columns) + cards.sortedWith(compareBy({ it.setCode }, { it.card.collectorNumber })).map {
            listOf(
                it.ownedQuantity.toString(), it.card.name, it.setCode, it.setName, it.card.collectorNumber, it.card.rarity, it.card.id
            )
        }).joinToString("") { row -> row.joinToString(",", postfix = "\r\n", transform = ::quoted) }

    private fun quoted(value: String) =
        if (value.any { it in ",\"\r\n" }) "\"${value.replace("\"", "\"\"")}\"" else value
}
