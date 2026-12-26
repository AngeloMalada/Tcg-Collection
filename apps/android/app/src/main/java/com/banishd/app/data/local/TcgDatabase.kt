package com.banishd.app.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverter
import androidx.room.TypeConverters
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.banishd.app.data.local.dao.SyncDao
import com.banishd.app.data.local.dao.TcgDao
import com.banishd.app.data.local.entity.CardListEntity
import com.banishd.app.data.local.entity.CollectionEntryEntity
import com.banishd.app.data.local.entity.LastImportEntity
import com.banishd.app.data.local.entity.ListCardEntity
import com.banishd.app.data.local.entity.PreconCardEntity
import com.banishd.app.data.local.entity.PreconDeckEntity
import com.banishd.app.data.local.entity.SentChangeEntity
import com.banishd.app.data.local.entity.SyncItemEntity
import com.banishd.app.data.local.entity.SyncStateEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.entity.TcgSetEntity
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.TcgGame

class TcgConverters {
    @TypeConverter
    fun fromGame(game: TcgGame): String = game.name

    @TypeConverter
    fun toGame(value: String): TcgGame = TcgGame.valueOf(value)

    @TypeConverter
    fun fromListType(type: CardListType): String = type.name

    @TypeConverter
    fun toListType(value: String): CardListType = CardListType.valueOf(value)
}

@Database(
    entities = [
        TcgSetEntity::class,
        TcgCardEntity::class,
        CollectionEntryEntity::class,
        PreconDeckEntity::class,
        PreconCardEntity::class,
        CardListEntity::class,
        ListCardEntity::class,
        SyncItemEntity::class,
        SyncStateEntity::class,
        SentChangeEntity::class,
        LastImportEntity::class
    ],
    version = 11,
    exportSchema = false
)
@TypeConverters(TcgConverters::class)
abstract class TcgDatabase : RoomDatabase() {
    abstract fun tcgDao(): TcgDao
    abstract fun syncDao(): SyncDao

    companion object {
        @Volatile
        private var INSTANCE: TcgDatabase? = null

        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE precon_decks ADD COLUMN deckFileName TEXT")
            }
        }

        private val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE tcg_sets ADD COLUMN isFavorite INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE precon_decks ADD COLUMN isFavorite INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE tcg_cards ADD COLUMN isFavorite INTEGER NOT NULL DEFAULT 0")
            }
        }

        private val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `card_list_entries` (" +
                        "`cardId` TEXT NOT NULL, `listType` TEXT NOT NULL, `quantity` INTEGER NOT NULL, " +
                        "`updatedAt` INTEGER NOT NULL, PRIMARY KEY(`cardId`, `listType`))"
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_card_list_entries_listType` ON `card_list_entries` (`listType`)")
            }
        }

        // Lists gain "any version" and holo / foil entries; SQLite cannot change a primary key,
        // so the table is rebuilt and every existing entry copied across as a non-foil printing.
        private val MIGRATION_4_5 = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `card_list_entries_new` (" +
                        "`entryKey` TEXT NOT NULL, `listType` TEXT NOT NULL, `foil` INTEGER NOT NULL, " +
                        "`cardId` TEXT, `cardName` TEXT NOT NULL, `game` TEXT NOT NULL, " +
                        "`quantity` INTEGER NOT NULL, `updatedAt` INTEGER NOT NULL, " +
                        "PRIMARY KEY(`entryKey`, `listType`, `foil`))"
                )
                db.execSQL(
                    "INSERT INTO `card_list_entries_new` " +
                        "(entryKey, listType, foil, cardId, cardName, game, quantity, updatedAt) " +
                        "SELECT le.cardId, le.listType, 0, le.cardId, c.name, c.game, le.quantity, le.updatedAt " +
                        "FROM `card_list_entries` le INNER JOIN `tcg_cards` c ON c.id = le.cardId"
                )
                db.execSQL("DROP TABLE `card_list_entries`")
                db.execSQL("ALTER TABLE `card_list_entries_new` RENAME TO `card_list_entries`")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_card_list_entries_listType` ON `card_list_entries` (`listType`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_card_list_entries_cardId` ON `card_list_entries` (`cardId`)")
            }
        }

        // Accounts: what the server knows, for working out what changed on this device.
        private val MIGRATION_5_6 = object : Migration(5, 6) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `sync_items` (" +
                        "`kind` TEXT NOT NULL, `key` TEXT NOT NULL, `data` TEXT NOT NULL, " +
                        "`applied` INTEGER NOT NULL, PRIMARY KEY(`kind`, `key`))"
                )
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `sync_state` (" +
                        "`id` INTEGER NOT NULL, `userId` TEXT NOT NULL, `username` TEXT NOT NULL, " +
                        "`rev` INTEGER NOT NULL, PRIMARY KEY(`id`))"
                )
            }
        }

        private val MIGRATION_7_8 = object : Migration(7, 8) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE card_lists ADD COLUMN missingOnly INTEGER NOT NULL DEFAULT 0")
                // The app may have dropped this from lists made elsewhere, so it asks for everything
                // again. Not from 0, which is for new devices and leaves out what was deleted.
                db.execSQL("UPDATE sync_state SET rev = 1 WHERE rev > 1")
            }
        }

        // Some Yu-Gi-Oh! cards were in the catalog twice, under two ids, and adding a deck added both. Of
        // each pair the higher id stays, as on the server (0008_duplicate_cards.sql).
        private val MIGRATION_8_9 = object : Migration(8, 9) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TEMP TABLE twins AS SELECT c.id AS old, (SELECT MAX(k.id) FROM tcg_cards k " +
                        "WHERE k.setId = c.setId AND k.collectorNumber = c.collectorNumber AND LOWER(k.name) = LOWER(c.name)) AS kept " +
                        "FROM tcg_cards c WHERE c.game = 'YUGIOH' AND c.setId NOT LIKE 'custom:%'"
                )
                db.execSQL("DELETE FROM twins WHERE old = kept")
                // The copies were counted under both ids, so the counts are not added up.
                db.execSQL(
                    "INSERT OR REPLACE INTO collection_entries (cardId, quantity, foilQuantity, updatedAt) " +
                        "SELECT t.kept, MAX(e.quantity), e.foilQuantity, e.updatedAt FROM twins t " +
                        "INNER JOIN collection_entries e ON e.cardId IN (t.old, t.kept) GROUP BY t.kept"
                )
                db.execSQL("DELETE FROM collection_entries WHERE cardId IN (SELECT old FROM twins)")
                db.execSQL(
                    "UPDATE tcg_cards SET isFavorite = 1 WHERE id IN (SELECT t.kept FROM twins t " +
                        "INNER JOIN tcg_cards c ON c.id = t.old WHERE c.isFavorite = 1)"
                )
                db.execSQL(
                    "DELETE FROM precon_cards WHERE cardId IN (SELECT old FROM twins) AND EXISTS (SELECT 1 FROM precon_cards p " +
                        "INNER JOIN twins t ON t.kept = p.cardId WHERE t.old = precon_cards.cardId AND p.preconId = precon_cards.preconId)"
                )
                db.execSQL("UPDATE precon_cards SET cardId = (SELECT kept FROM twins WHERE old = cardId) WHERE cardId IN (SELECT old FROM twins)")
                db.execSQL("DELETE FROM tcg_cards WHERE id IN (SELECT old FROM twins)")
                db.execSQL("DROP TABLE twins")
            }
        }

        // Yu-Gi-Oh! sets now have their cards in every rarity, and promos too, so they are downloaded again when opened.
        private val MIGRATION_9_10 = object : Migration(9, 10) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("UPDATE tcg_sets SET cardsLoaded = 0 WHERE game = 'YUGIOH' AND id NOT LIKE 'custom:%'")
                // Decks now have the right number of copies in the right rarity.
                db.execSQL("DELETE FROM precon_cards WHERE preconId LIKE 'precon:ygo:set:%'")
            }
        }

        // Changes that wait for an answer, and what the last import added.
        private val MIGRATION_10_11 = object : Migration(10, 11) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `sync_sent` (`kind` TEXT NOT NULL, `key` TEXT NOT NULL, `data` TEXT, " +
                        "`batch` TEXT NOT NULL, PRIMARY KEY(`kind`, `key`))"
                )
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `last_import` (`cardId` TEXT NOT NULL, `quantity` INTEGER NOT NULL, " +
                        "`foilQuantity` INTEGER NOT NULL, `importedAt` INTEGER NOT NULL, PRIMARY KEY(`cardId`))"
                )
            }
        }

        internal val MIGRATIONS = arrayOf(
            MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6, NamedListsMigration, MIGRATION_7_8, MIGRATION_8_9,
            MIGRATION_9_10, MIGRATION_10_11
        )

        fun getInstance(context: Context): TcgDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    TcgDatabase::class.java,
                    "banishd.db"
                )
                    .addMigrations(*MIGRATIONS)
                    // Never wipe user data on upgrade: a schema change without a migration
                    // should fail loudly in testing rather than silently erase collections.
                    .fallbackToDestructiveMigrationOnDowngrade()
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
