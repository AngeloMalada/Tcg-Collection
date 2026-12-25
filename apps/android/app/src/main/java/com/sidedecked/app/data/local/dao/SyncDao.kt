package com.sidedecked.app.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import com.sidedecked.app.data.local.entity.CardListEntity
import com.sidedecked.app.data.local.entity.CollectionEntryEntity
import com.sidedecked.app.data.local.entity.ListCardEntity
import com.sidedecked.app.data.local.entity.PreconDeckEntity
import com.sidedecked.app.data.local.entity.SyncItemEntity
import com.sidedecked.app.data.local.entity.SyncStateEntity

/** Reads and writes the user's own data as a whole, for syncing it with their account. */
@Dao
interface SyncDao {
    @Query("SELECT * FROM sync_state")
    suspend fun getState(): SyncStateEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun setState(state: SyncStateEntity)

    @Query("SELECT * FROM sync_items")
    suspend fun getSyncItems(): List<SyncItemEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSyncItems(items: List<SyncItemEntity>)

    @Query("DELETE FROM sync_items WHERE kind = :kind AND `key` = :key")
    suspend fun deleteSyncItem(kind: String, key: String)

    // --- The user's data ---

    @Query("SELECT * FROM collection_entries WHERE quantity > 0")
    suspend fun getCollection(): List<CollectionEntryEntity>

    @Query("SELECT * FROM card_lists")
    suspend fun getLists(): List<CardListEntity>

    @Query("SELECT * FROM card_list_cards WHERE quantity > 0")
    suspend fun getListCards(): List<ListCardEntity>

    @Query("SELECT id FROM tcg_sets WHERE isFavorite = 1")
    suspend fun getFavoriteSets(): List<String>

    @Query("SELECT id FROM precon_decks WHERE isFavorite = 1")
    suspend fun getFavoritePrecons(): List<String>

    @Query("SELECT id FROM tcg_cards WHERE isFavorite = 1")
    suspend fun getFavoriteCards(): List<String>

    @Query("SELECT * FROM precon_decks WHERE ownedCount > 0")
    suspend fun getOwnedPrecons(): List<PreconDeckEntity>

    @Query("SELECT * FROM precon_decks WHERE isCustom = 1")
    suspend fun getCustomPrecons(): List<PreconDeckEntity>

    // Each returns how many rows changed: 0 when the set, deck or card is not in the catalog yet.
    @Query("UPDATE tcg_sets SET isFavorite = :favorite WHERE id = :id")
    suspend fun setSetFavorite(id: String, favorite: Boolean): Int

    @Query("UPDATE precon_decks SET isFavorite = :favorite WHERE id = :id")
    suspend fun setPreconFavorite(id: String, favorite: Boolean): Int

    @Query("UPDATE tcg_cards SET isFavorite = :favorite WHERE id = :id")
    suspend fun setCardFavorite(id: String, favorite: Boolean): Int

    @Query("UPDATE precon_decks SET ownedCount = :count WHERE id = :id")
    suspend fun setPreconOwnedCount(id: String, count: Int): Int

    @Query("SELECT EXISTS(SELECT 1 FROM tcg_sets WHERE id = :id)")
    suspend fun hasSet(id: String): Boolean

    @Query("SELECT EXISTS(SELECT 1 FROM precon_decks WHERE id = :id)")
    suspend fun hasPrecon(id: String): Boolean

    @Query("SELECT EXISTS(SELECT 1 FROM tcg_cards WHERE id = :id)")
    suspend fun hasCard(id: String): Boolean

    /** Cards the user has something on that are missing from the local catalog, so cannot be shown, or whose rarity may be outdated. */
    @Query(
        """
        SELECT cardId FROM collection_entries WHERE cardId NOT IN (SELECT id FROM tcg_cards)
        UNION SELECT cardId FROM card_list_cards
              WHERE cardId IS NOT NULL AND cardId NOT IN (SELECT id FROM tcg_cards)
        UNION SELECT `key` FROM sync_items
              WHERE kind = 'fav_card' AND `key` NOT IN (SELECT id FROM tcg_cards)
        UNION SELECT cardId FROM collection_entries WHERE cardId IN (
              SELECT c.id FROM tcg_cards c JOIN tcg_sets s ON s.id = c.setId WHERE s.game = 'YUGIOH' AND s.cardsLoaded = 0)
        """
    )
    suspend fun getMissingCardIds(): List<String>

    // --- Signing out ---

    @Query("DELETE FROM collection_entries")
    suspend fun clearCollection()

    @Query("DELETE FROM card_lists")
    suspend fun clearLists()

    @Query("DELETE FROM card_list_cards")
    suspend fun clearListCards()

    @Query("UPDATE tcg_sets SET isFavorite = 0 WHERE isFavorite = 1")
    suspend fun clearSetFavorites()

    @Query("UPDATE tcg_cards SET isFavorite = 0 WHERE isFavorite = 1")
    suspend fun clearCardFavorites()

    @Query("UPDATE precon_decks SET isFavorite = 0, ownedCount = 0 WHERE isFavorite = 1 OR ownedCount > 0")
    suspend fun clearPreconMarks()

    @Query("DELETE FROM precon_cards WHERE preconId = :id")
    suspend fun deletePreconCards(id: String)

    @Query("DELETE FROM precon_decks WHERE id = :id")
    suspend fun deletePrecon(id: String)

    @Query("DELETE FROM tcg_cards WHERE setId = :setId")
    suspend fun deleteCardsOfSet(setId: String)

    @Query("DELETE FROM tcg_sets WHERE id = :setId")
    suspend fun deleteSet(setId: String)

    @Query("DELETE FROM sync_items")
    suspend fun clearSyncItems()

    @Query("DELETE FROM sync_state")
    suspend fun clearState()

    @Transaction
    suspend fun deleteCustomPrecon(preconId: String, setId: String) {
        deletePreconCards(preconId)
        deletePrecon(preconId)
        deleteCardsOfSet(setId)
        deleteSet(setId)
    }
}
