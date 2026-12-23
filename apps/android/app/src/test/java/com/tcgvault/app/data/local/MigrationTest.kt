package com.tcgvault.app.data.local

import android.app.Application
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tcgvault.app.data.local.entity.CollectionEntryEntity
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

    @Test
    fun collectionsSurviveTheUpdateThatAddsAccounts() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val name = "tcg_vault_local.db"
        Room.databaseBuilder(context, TcgDatabase::class.java, name).build().apply {
            tcgDao().upsertCollectionEntry(CollectionEntryEntity("mtg:lea:1", 4))
            close()
        }
        // Version 5 was the same without the sync tables.
        SQLiteDatabase.openDatabase(context.getDatabasePath(name).path, null, SQLiteDatabase.OPEN_READWRITE).use {
            it.execSQL("DROP TABLE sync_items")
            it.execSQL("DROP TABLE sync_state")
            it.version = 5
        }

        val migrated = TcgDatabase.getInstance(context) // throws if the tables do not match the entities
        assertEquals(4, migrated.tcgDao().getCollectionEntry("mtg:lea:1")?.quantity)
        assertNull(migrated.syncDao().getState())
        migrated.close()
    }
}
