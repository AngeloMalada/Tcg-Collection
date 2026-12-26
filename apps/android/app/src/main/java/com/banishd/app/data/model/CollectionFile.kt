package com.banishd.app.data.model

import com.banishd.app.data.local.model.CardWithCollection

/** The collection as a CSV file, with the same columns as the web app's (apps/api/src/transfer.ts), which also reads files. */
object CollectionFile {
    private val columns = listOf("Quantity", "Name", "Set code", "Set name", "Collector number", "Rarity", "Card ID", "Foil")

    /** What the server accepts. */
    const val MAX_SIZE = 3_000_000

    fun write(cards: List<CardWithCollection>): String =
        (listOf(columns) + cards.sortedWith(compareBy({ it.setCode }, { it.card.collectorNumber })).flatMap { card ->
            // A line for each kind of copies.
            CopyKind.entries.filter { card.copies(it) > 0 }.map { kind ->
                listOf(
                    card.copies(kind).toString(), card.card.name, card.setCode, card.setName, card.card.collectorNumber,
                    card.card.rarity, card.card.id, if (kind == CopyKind.FOIL) "foil" else ""
                )
            }
        }).joinToString("") { row -> row.joinToString(",", postfix = "\r\n", transform = ::quoted) }

    private fun quoted(value: String) =
        if (value.any { it in ",\"\r\n" }) "\"${value.replace("\"", "\"\"")}\"" else value
}
