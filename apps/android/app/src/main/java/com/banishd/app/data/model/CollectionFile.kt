package com.banishd.app.data.model

import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.remote.CopyGroup

/** The collection as a CSV file, with the same columns as the web app's (apps/api/src/transfer.ts), which also reads files. */
object CollectionFile {
    private val columns =
        listOf("Quantity", "Name", "Set code", "Set name", "Collector number", "Rarity", "Card ID", "Foil", "Condition", "Language")

    /** What the server accepts. */
    const val MAX_SIZE = 3_000_000

    /** Copies are near mint and English unless [unusual], by card id, says what all copies of a card are like. */
    fun write(cards: List<CardWithCollection>, unusual: Map<String, List<CopyGroup>> = emptyMap()): String =
        (listOf(columns) + cards.sortedWith(compareBy({ it.setCode }, { it.card.collectorNumber })).flatMap { card ->
            // A line for each kind of copies.
            kindsOf(card, unusual[card.card.id].orEmpty()).map { kind ->
                listOf(
                    kind.quantity.toString(), card.card.name, card.setCode, card.setName, card.card.collectorNumber,
                    card.card.rarity, card.card.id, if (kind.foil) "foil" else "", kind.condition.nameInFile, kind.language.label
                )
            }
        }).joinToString("") { row -> row.joinToString(",", postfix = "\r\n", transform = ::quoted) }

    private fun kindsOf(card: CardWithCollection, known: List<CopyGroup>): List<CopyGroup> =
        if (known.isNotEmpty() && known.sumOf { it.quantity } == card.ownedQuantity) {
            // Files do not say which binder copies are in.
            known.groupBy { it.details.copy(binderId = null) }
                .map { (kind, same) -> CopyGroup(kind.foil, kind.condition, kind.language, quantity = same.sumOf { it.quantity }) }
                .sortedWith(compareBy({ it.foil }, { it.condition }, { it.language }))
        } else {
            CopyKind.entries.filter { card.copies(it) > 0 }.map { CopyGroup(foil = it == CopyKind.FOIL, quantity = card.copies(it)) }
        }

    private fun quoted(value: String) =
        if (value.any { it in ",\"\r\n" }) "\"${value.replace("\"", "\"\"")}\"" else value
}
