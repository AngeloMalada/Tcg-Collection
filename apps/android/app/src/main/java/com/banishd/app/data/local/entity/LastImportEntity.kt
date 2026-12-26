package com.banishd.app.data.local.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

/** What the last import from a file did to the copies of a card, for taking it back. */
@Entity(tableName = "last_import")
data class LastImportEntity(
    @PrimaryKey val cardId: String,
    val quantity: Int,
    val foilQuantity: Int,
    val importedAt: Long
)
