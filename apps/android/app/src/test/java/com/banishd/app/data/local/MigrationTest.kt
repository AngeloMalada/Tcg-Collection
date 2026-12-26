package com.banishd.app.data.local

import android.app.Application
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.banishd.app.data.local.entity.CollectionEntryEntity
import com.banishd.app.data.local.entity.PreconCardEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.TcgGame
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class MigrationTest {

    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val name = "migration.db"

    private fun open() = Room.databaseBuilder(context, TcgDatabase::class.java, name)
        .addMigrations(*TcgDatabase.MIGRATIONS)
        .allowMainThreadQueries()
        .build()

    /** A database with [prepare]d data, as version 6 of the app would have left it. */
    private fun version6(prepare: SQLiteDatabase.() -> Unit) {
        open().apply {
            runBlocking { tcgDao().upsertCollectionEntry(CollectionEntryEntity("mtg:lea:1", 4)) }
            close()
        }
        SQLiteDatabase.openDatabase(context.getDatabasePath(name).path, null, SQLiteDatabase.OPEN_READWRITE).use {
            it.execSQL("DROP TABLE card_lists")
            it.execSQL("DROP TABLE card_list_cards")
            it.execSQL(
                "CREATE TABLE `card_list_entries` (`entryKey` TEXT NOT NULL, `listType` TEXT NOT NULL, " +
                    "`foil` INTEGER NOT NULL, `cardId` TEXT, `cardName` TEXT NOT NULL, `game` TEXT NOT NULL, " +
                    "`quantity` INTEGER NOT NULL, `updatedAt` INTEGER NOT NULL, " +
                    "PRIMARY KEY(`entryKey`, `listType`, `foil`))"
            )
            it.execSQL(
                "INSERT INTO card_list_entries VALUES " +
                    "('mtg:lea:1', 'WANT', 0, 'mtg:lea:1', 'Opt', 'MTG', 3, 10), " +
                    "('any:MTG:ponder', 'WANT', 1, NULL, 'Ponder', 'MTG', 1, 11), " +
                    "('any:YUGIOH:kuriboh', 'TRADE', 0, NULL, 'Kuriboh', 'YUGIOH', 2, 12)"
            )
            it.version = 6
            it.prepare()
        }
    }

    @Test
    fun collectionsSurviveTheUpdateThatAddsAccounts() = runBlocking {
        // Version 5 was the same without the sync tables.
        version6 {
            execSQL("DROP TABLE sync_items")
            execSQL("DROP TABLE sync_state")
            version = 5
        }
        val migrated = open() // throws if the tables do not match the entities
        assertEquals(4, migrated.tcgDao().getCollectionEntry("mtg:lea:1")?.quantity)
        assertNull(migrated.syncDao().getState())
        migrated.close()
    }

    @Test
    fun collectionsSurviveTheUpdateThatAddsUpChanges() = runBlocking {
        version6 {
            for (table in listOf("sync_sent", "last_import")) execSQL("DROP TABLE $table")
        }
        val migrated = open()
        assertEquals(4, migrated.tcgDao().getCollectionEntry("mtg:lea:1")?.quantity)
        assertEquals(emptyList<Any>(), migrated.syncDao().getSentChanges())
        assertEquals(emptyList<Any>(), migrated.tcgDao().getLastImport())
        migrated.close()
    }

    @Test
    fun theWantAndTradeListsBecomeListsOfTheirOwn() = runBlocking {
        version6 { }
        val migrated = open()
        val lists = migrated.syncDao().getLists().associateBy { it.name }
        assertEquals(setOf("Want list", "Trade list"), lists.keys)
        assertEquals(TcgGame.MTG to CardListType.WANT, lists.getValue("Want list").run { game to type })
        val cards = migrated.syncDao().getListCards()
        assertEquals(setOf("Opt", "Ponder"), cards.filter { it.listId == lists["Want list"]?.id }.map { it.cardName }.toSet())
        assertEquals(listOf(2), cards.filter { it.listId == lists["Trade list"]?.id }.map { it.quantity })
        migrated.close()
    }

    @Test
    fun listsOfAnAccountGetTheIdsTheBackendGaveThem() = runBlocking {
        version6 {
            execSQL("INSERT INTO sync_state VALUES (1, '11111111-2222-3333-4444-555555555555', 'ash', 8)")
            execSQL(
                "INSERT INTO sync_items VALUES ('list', 'WANT|false|mtg:lea:1', '{\"entryKey\":\"mtg:lea:1\"," +
                    "\"listType\":\"WANT\",\"foil\":false,\"cardId\":\"mtg:lea:1\",\"cardName\":\"Opt\"," +
                    "\"game\":\"MTG\",\"quantity\":2,\"updatedAt\":9}', 1)"
            )
        }
        val migrated = open()
        val want = migrated.syncDao().getLists().single { it.type == CardListType.WANT }
        assertEquals("c2df7c0d-863d-161e-2050-279b4a49998e", want.id)
        assertEquals(0, migrated.syncDao().getState()?.rev)
        val synced = migrated.syncDao().getSyncItems().associateBy { it.kind }
        assertEquals(setOf("card_list", "list_card"), synced.keys)
        assertEquals("${want.id}|false|mtg:lea:1", synced["list_card"]?.key)
        migrated.close()
    }

    @Test
    fun cardsThatWereInTheCatalogTwiceAreCountedOnce() = runBlocking {
        val old = "ygo:SDAZ:59438930"
        val kept = "ygo:SDAZ:59438931"
        open().apply {
            fun card(id: String, name: String, number: String) =
                TcgCardEntity(id, "ygo:SDAZ", TcgGame.YUGIOH, name, number, "Common", "", "", "", isFavorite = id == old)
            tcgDao().upsertCardsRaw(
                listOf(card(old, "Ghost Ogre", "SDAZ-EN017"), card(kept, "Ghost Ogre", "SDAZ-EN017"), card("ygo:SDAZ:1", "Albaz", "SDAZ-EN001"))
            )
            tcgDao().insertPreconCards(listOf(old, kept, "ygo:SDAZ:1").map { PreconCardEntity(preconId = "deck", cardId = it, cardName = "", quantityInDeck = 1) })
            for (id in listOf(old, kept, "ygo:SDAZ:1")) tcgDao().upsertCollectionEntry(CollectionEntryEntity(id, 3))
            close()
        }
        SQLiteDatabase.openDatabase(context.getDatabasePath(name).path, null, SQLiteDatabase.OPEN_READWRITE).use { it.version = 8 }

        val migrated = open()
        assertEquals(mapOf(kept to 3, "ygo:SDAZ:1" to 3), migrated.syncDao().getCollection().associate { it.cardId to it.quantity })
        assertEquals(setOf(kept, "ygo:SDAZ:1"), migrated.tcgDao().getPreconCards("deck").map { it.cardId }.toSet())
        assertEquals(listOf(kept), migrated.syncDao().getFavoriteCards())
        assertEquals(2, migrated.tcgDao().getCardCountForSet("ygo:SDAZ"))
        migrated.close()
    }
}
