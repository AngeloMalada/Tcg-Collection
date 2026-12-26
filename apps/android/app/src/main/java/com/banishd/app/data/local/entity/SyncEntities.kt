package com.banishd.app.data.local.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * The server's copy of one user item as this device last saw it. Comparing these with the live
 * tables tells what changed here since the last sync, so nothing else has to track edits.
 */
@Entity(tableName = "sync_items", primaryKeys = ["kind", "key"])
data class SyncItemEntity(
    val kind: String,
    val key: String,
    /** Canonical JSON, as produced by SyncItems. */
    val data: String,
    /**
     * False while the item cannot be stored yet because the set, card or deck it marks is not in
     * the local catalog. Such an item is retried later and is never mistaken for a removal.
     */
    val applied: Boolean
)

/**
 * A change that was sent to the server, until its answer has been stored. If the answer gets lost,
 * exactly the same is sent again with the same [batch], which the server never counts twice.
 */
@Entity(tableName = "sync_sent", primaryKeys = ["kind", "key"])
data class SentChangeEntity(
    val kind: String,
    val key: String,
    /** Null for a removal. */
    val data: String?,
    val batch: String
)

/** Whose collection is on this device and up to which server revision it is current. */
@Entity(tableName = "sync_state")
data class SyncStateEntity(
    @PrimaryKey val id: Int = 0,
    val userId: String,
    val username: String,
    val rev: Int
)
