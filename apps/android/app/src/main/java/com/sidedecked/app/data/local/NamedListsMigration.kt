package com.sidedecked.app.data.local

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.sidedecked.app.data.model.CardListType
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.sync.CardListData
import com.sidedecked.app.data.sync.ListCardData
import com.sidedecked.app.data.sync.SyncItems
import com.sidedecked.app.data.sync.SyncKind
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.security.MessageDigest
import java.util.UUID

/**
 * Turns the one want list and the one trade list everybody had into lists of their own, one per
 * game. The backend did the same with the copy in the account, under the same ids.
 */
internal object NamedListsMigration : Migration(6, 7) {
    /** What the synced copy of a list entry looked like. */
    @Serializable
    private data class OldEntry(
        val entryKey: String,
        val listType: CardListType,
        val foil: Boolean,
        val cardId: String?,
        val cardName: String,
        val game: TcgGame,
        val quantity: Int,
        val updatedAt: Long
    )

    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS `card_lists` (" +
                "`id` TEXT NOT NULL, `name` TEXT NOT NULL, `game` TEXT NOT NULL, `type` TEXT NOT NULL, " +
                "`isPublic` INTEGER NOT NULL, `createdAt` INTEGER NOT NULL, PRIMARY KEY(`id`))"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS `card_list_cards` (" +
                "`listId` TEXT NOT NULL, `entryKey` TEXT NOT NULL, `foil` INTEGER NOT NULL, `cardId` TEXT, " +
                "`cardName` TEXT NOT NULL, `quantity` INTEGER NOT NULL, `updatedAt` INTEGER NOT NULL, " +
                "PRIMARY KEY(`listId`, `entryKey`, `foil`))"
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_card_list_cards_cardId` ON `card_list_cards` (`cardId`)")

        val userId = db.rows("SELECT userId FROM sync_state") { it[0] }.firstOrNull()
        val idOf = { type: String, game: String ->
            if (userId != null) legacyListId(userId, type, game) else UUID.randomUUID().toString()
        }
        for ((type, game) in db.rows("SELECT DISTINCT listType, game FROM card_list_entries") { it[0] to it[1] }) {
            val id = idOf(type, game)
            db.execSQL(
                "INSERT INTO card_lists (id, name, game, type, isPublic, createdAt) VALUES (?, ?, ?, ?, 0, 0)",
                arrayOf(id, CardListType.valueOf(type).label, game, type)
            )
            db.execSQL(
                "INSERT INTO card_list_cards (listId, entryKey, foil, cardId, cardName, quantity, updatedAt) " +
                    "SELECT ?, entryKey, foil, cardId, cardName, quantity, updatedAt FROM card_list_entries " +
                    "WHERE listType = ? AND game = ?",
                arrayOf(id, type, game)
            )
        }
        db.execSQL("DROP TABLE card_list_entries")

        // What the account is known to have, in its new form, so changes not uploaded yet stay visible as such.
        val json = Json { ignoreUnknownKeys = true }
        for ((data, applied) in db.rows("SELECT data, applied FROM sync_items WHERE kind = 'list'") { it[0] to it[1] }) {
            val old = json.decodeFromString<OldEntry>(data)
            val listId = idOf(old.listType.name, old.game.name)
            val list = CardListData(old.listType.label, old.game, old.listType, isPublic = false, createdAt = 0)
            val card = ListCardData(
                listId, old.entryKey, old.foil, old.cardId, old.cardName, old.quantity, old.updatedAt
            )
            db.addSyncItem(SyncKind.CARD_LIST, listId, SyncItems.encode(SyncKind.CARD_LIST, list), "1")
            db.addSyncItem(
                SyncKind.LIST_CARD, SyncItems.listCardKey(listId, old.foil, old.entryKey),
                SyncItems.encode(SyncKind.LIST_CARD, card), applied
            )
        }
        db.execSQL("DELETE FROM sync_items WHERE kind = 'list'")
        // Fetch everything again: this version of the app understands more of it.
        db.execSQL("UPDATE sync_state SET rev = 0")
    }

    /** The id the backend gave the list that took the place of an old one: legacyListId() in apps/api/src/items.ts. */
    private fun legacyListId(userId: String, type: String, game: String): String {
        val hash = MessageDigest.getInstance("MD5").digest("$userId:$type:$game".toByteArray())
            .joinToString("") { "%02x".format(it) }
        return listOf(0..7, 8..11, 12..15, 16..19, 20..31).joinToString("-") { hash.substring(it) }
    }

    private fun SupportSQLiteDatabase.addSyncItem(kind: SyncKind, key: String, data: String, applied: String) =
        execSQL(
            "INSERT OR REPLACE INTO sync_items (kind, `key`, data, applied) VALUES (?, ?, ?, ?)",
            arrayOf<Any>(kind.wireName, key, data, applied.toInt())
        )

    private fun <T> SupportSQLiteDatabase.rows(sql: String, read: (List<String>) -> T): List<T> =
        query(sql).use { cursor ->
            buildList {
                while (cursor.moveToNext()) add(read(List(cursor.columnCount) { cursor.getString(it) }))
            }
        }
}
