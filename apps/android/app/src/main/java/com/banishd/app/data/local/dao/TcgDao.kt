package com.banishd.app.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import com.banishd.app.data.local.entity.CardListEntity
import com.banishd.app.data.local.entity.CollectionEntryEntity
import com.banishd.app.data.local.entity.LastImportEntity
import com.banishd.app.data.local.entity.ListCardEntity
import com.banishd.app.data.local.entity.PreconCardEntity
import com.banishd.app.data.local.entity.PreconDeckEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.entity.TcgSetEntity
import com.banishd.app.data.local.model.CardListItem
import com.banishd.app.data.local.model.CardListWithCount
import com.banishd.app.data.local.model.CardOnList
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.local.model.CollectionStats
import com.banishd.app.data.local.model.CustomDeck
import com.banishd.app.data.local.model.ImportedCard
import com.banishd.app.data.local.model.LastImport
import com.banishd.app.data.local.model.NameCount
import com.banishd.app.data.local.model.PreconCardDetail
import com.banishd.app.data.local.model.PreconWithSummary
import com.banishd.app.data.local.model.SetWithProgress
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.TcgGame
import kotlinx.coroutines.flow.Flow

/**
 * How many copies of the card [ListCardEntity] `lc` its list `l` shows: a list of missing cards
 * leaves out those the user has by now, of any version. The backend does the same in lists.ts.
 */
private const val SHOWN_QUANTITY = """
    (CASE WHEN l.missingOnly = 1 AND lc.cardId IS NULL AND lc.foil = 0 THEN MAX(0, lc.quantity - COALESCE(
        (SELECT SUM(o.quantity) FROM collection_entries o INNER JOIN tcg_cards oc ON oc.id = o.cardId
         WHERE oc.game = l.game AND LOWER(oc.name) = LOWER(lc.cardName)), 0))
     ELSE lc.quantity END)"""

@Dao
interface TcgDao {

    // --- Sets ---
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertSetsIgnore(sets: List<TcgSetEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSet(set: TcgSetEntity)

    @Query("SELECT COUNT(*) FROM tcg_sets")
    suspend fun getSetCount(): Int

    @Query("SELECT * FROM tcg_sets WHERE id = :setId")
    suspend fun getSetById(setId: String): TcgSetEntity?

    @Query("UPDATE tcg_sets SET cardsLoaded = 1, cardCount = CASE WHEN :actualCount > 0 THEN :actualCount ELSE cardCount END WHERE id = :setId")
    suspend fun markSetCardsLoaded(setId: String, actualCount: Int)

    @Query(
        """
        UPDATE tcg_sets
        SET name = :name,
            releaseDate = :releaseDate,
            cardCount = CASE WHEN :officialCardCount > cardCount THEN :officialCardCount ELSE cardCount END,
            setType = :setType,
            iconUrl = COALESCE(:iconUrl, iconUrl),
            cardsLoaded = CASE WHEN :officialCardCount > cardCount THEN 0 ELSE cardsLoaded END
        WHERE id = :setId
        """
    )
    suspend fun refreshSetMetadata(
        setId: String,
        name: String,
        releaseDate: String,
        officialCardCount: Int,
        setType: String,
        iconUrl: String?
    )

    @Query("UPDATE tcg_sets SET cardCount = CASE WHEN :minCount > cardCount THEN :minCount ELSE cardCount END WHERE id = :setId")
    suspend fun ensureSetCardCountAtLeast(setId: String, minCount: Int)

    @Query("UPDATE tcg_sets SET isFavorite = CASE WHEN isFavorite = 1 THEN 0 ELSE 1 END WHERE id = :setId")
    suspend fun toggleSetFavorite(setId: String)

    @Query("UPDATE precon_decks SET isFavorite = CASE WHEN isFavorite = 1 THEN 0 ELSE 1 END WHERE id = :preconId")
    suspend fun togglePreconFavorite(preconId: String)

    @Query("UPDATE tcg_cards SET isFavorite = CASE WHEN isFavorite = 1 THEN 0 ELSE 1 END WHERE id = :cardId")
    suspend fun toggleCardFavorite(cardId: String)

    @Query(
        """
        SELECT s.*,
               COUNT(DISTINCT CASE WHEN ce.quantity > 0 THEN c.id END) AS collectedUniqueCount,
               COALESCE(SUM(CASE WHEN ce.quantity > 0 THEN ce.quantity ELSE 0 END), 0) AS totalOwnedCopies,
               COUNT(DISTINCT c.name) AS distinctNameCount,
               COUNT(DISTINCT CASE WHEN ce.quantity > 0 THEN c.name END) AS collectedDistinctNameCount
        FROM tcg_sets s
        LEFT JOIN tcg_cards c ON c.setId = s.id
        LEFT JOIN collection_entries ce ON ce.cardId = c.id
        WHERE (:game IS NULL OR s.game = :game)
          AND (:query = '' OR s.name LIKE '%' || :query || '%' OR s.code LIKE '%' || :query || '%')
        GROUP BY s.id
        ORDER BY s.releaseDate DESC, s.name ASC
        """
    )
    fun observeSetsWithProgress(game: TcgGame?, query: String): Flow<List<SetWithProgress>>

    @Query(
        """
        SELECT s.*,
               COUNT(DISTINCT CASE WHEN ce.quantity > 0 THEN c.id END) AS collectedUniqueCount,
               COALESCE(SUM(CASE WHEN ce.quantity > 0 THEN ce.quantity ELSE 0 END), 0) AS totalOwnedCopies,
               COUNT(DISTINCT c.name) AS distinctNameCount,
               COUNT(DISTINCT CASE WHEN ce.quantity > 0 THEN c.name END) AS collectedDistinctNameCount
        FROM tcg_sets s
        LEFT JOIN tcg_cards c ON c.setId = s.id
        LEFT JOIN collection_entries ce ON ce.cardId = c.id
        WHERE s.id = :setId
        GROUP BY s.id
        """
    )
    fun observeSetWithProgress(setId: String): Flow<SetWithProgress?>

    // --- Cards ---
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCardsRaw(cards: List<TcgCardEntity>)

    @Query("SELECT id FROM tcg_cards WHERE isFavorite = 1 AND id IN (:cardIds)")
    suspend fun getFavoriteCardIds(cardIds: List<String>): List<String>

    /**
     * Inserts or refreshes catalog cards without losing the user's favourite flag:
     * freshly fetched cards always arrive with isFavorite = false.
     */
    @Transaction
    suspend fun upsertCards(cards: List<TcgCardEntity>) {
        // Chunked to stay under SQLite's bound-parameter limit on older Android versions.
        val favoriteIds = cards.map { it.id }.chunked(500).flatMap { getFavoriteCardIds(it) }.toSet()
        upsertCardsRaw(cards.map { if (it.id in favoriteIds) it.copy(isFavorite = true) else it })
    }

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertCardsIgnore(cards: List<TcgCardEntity>)

    @Query("UPDATE tcg_cards SET imageUrl = :imageUrl WHERE id = :cardId AND (imageUrl IS NULL OR imageUrl = '')")
    suspend fun updateCardImageIfMissing(cardId: String, imageUrl: String)

    @Query(
        """
        DELETE FROM tcg_cards
        WHERE game = 'MTG'
          AND LENGTH(id) < 20
          AND id NOT IN (SELECT cardId FROM collection_entries WHERE quantity > 0)
          AND id NOT IN (SELECT cardId FROM card_list_cards WHERE cardId IS NOT NULL)
          AND setId IN (SELECT DISTINCT setId FROM tcg_cards WHERE game = 'MTG' AND LENGTH(id) >= 20)
        """
    )
    suspend fun pruneReplacedMtgSeedStubs()

    @Query("SELECT COUNT(*) FROM tcg_cards WHERE setId = :setId")
    suspend fun getCardCountForSet(setId: String): Int

    @Query(
        """
        SELECT c.*,
               COALESCE(ce.quantity, 0) AS ownedQuantity,
               COALESCE(ce.foilQuantity, 0) AS foilQuantity,
               s.name AS setName,
               s.code AS setCode,
               1 AS variantCount
        FROM tcg_cards c
        INNER JOIN tcg_sets s ON s.id = c.setId
        LEFT JOIN collection_entries ce ON ce.cardId = c.id
        WHERE c.setId = :setId
          AND (:query = '' OR c.name LIKE '%' || :query || '%' OR c.collectorNumber LIKE '%' || :query || '%' OR c.cardType LIKE '%' || :query || '%')
        ORDER BY c.isFavorite DESC, c.collectorNumber ASC, c.name ASC
        """
    )
    fun observeCardsInSet(setId: String, query: String): Flow<List<CardWithCollection>>

    // --- Collection ---
    @Query("SELECT * FROM collection_entries WHERE cardId = :cardId")
    suspend fun getCollectionEntry(cardId: String): CollectionEntryEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCollectionEntry(entry: CollectionEntryEntity)

    @Query("DELETE FROM collection_entries WHERE cardId = :cardId")
    suspend fun deleteCollectionEntry(cardId: String)

    /** Adds copies, or takes them away if negative: [quantity] in all, [foil] of them foil. Foil ones go last if that is not said. */
    @Transaction
    suspend fun changeCopies(cardId: String, quantity: Int, foil: Int) {
        val before = getCollectionEntry(cardId)
        setCopies(cardId, (before?.quantity ?: 0) + quantity, (before?.foilQuantity ?: 0) + foil)
    }

    suspend fun setCopies(cardId: String, quantity: Int, foil: Int) {
        if (quantity <= 0) deleteCollectionEntry(cardId)
        else upsertCollectionEntry(CollectionEntryEntity(cardId, quantity, foil.coerceIn(0, quantity)))
    }

    suspend fun adjustCardQuantity(cardId: String, delta: Int) = changeCopies(cardId, delta, foil = 0)

    @Transaction
    suspend fun setCardQuantity(cardId: String, quantity: Int) =
        setCopies(cardId, quantity, getCollectionEntry(cardId)?.foilQuantity ?: 0)

    /** Adds a copy of a card that may be new to the catalog. */
    @Transaction
    suspend fun addFoundCard(set: TcgSetEntity, card: TcgCardEntity) {
        insertSetsIgnore(listOf(set))
        upsertCards(listOf(card))
        adjustCardQuantity(card.id, 1)
    }

    /** Remembers what it did, for [undoImport]. */
    @Transaction
    suspend fun importCards(sets: List<TcgSetEntity>, cards: List<ImportedCard>, replace: Boolean) {
        insertSetsIgnore(sets)
        upsertCards(cards.map { it.card })
        val before = cards.map { it.card.id }.distinct().associateWith { getCollectionEntry(it) }
        for ((card, quantity, foil) in cards) {
            if (replace) setCopies(card.id, quantity, foil) else changeCopies(card.id, quantity, foil)
        }
        val now = System.currentTimeMillis()
        clearLastImport()
        insertLastImport(before.map { (id, had) ->
            val has = getCollectionEntry(id)
            LastImportEntity(
                id, (has?.quantity ?: 0) - (had?.quantity ?: 0), (has?.foilQuantity ?: 0) - (had?.foilQuantity ?: 0), now
            )
        })
    }

    @Query("SELECT * FROM last_import")
    suspend fun getLastImport(): List<LastImportEntity>

    @Query("SELECT importedAt, COUNT(*) AS cards FROM last_import GROUP BY importedAt LIMIT 1")
    fun observeLastImport(): Flow<LastImport?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertLastImport(changes: List<LastImportEntity>)

    @Query("DELETE FROM last_import")
    suspend fun clearLastImport()

    /** Takes back what the last import did. Changes made since then stay. */
    @Transaction
    suspend fun undoImport() {
        for (change in getLastImport()) changeCopies(change.cardId, -change.quantity, -change.foilQuantity)
        clearLastImport()
    }

    @Query(
        """
        SELECT c.*,
               ce.quantity AS ownedQuantity,
               ce.foilQuantity AS foilQuantity,
               s.name AS setName,
               s.code AS setCode,
               1 AS variantCount
        FROM collection_entries ce
        INNER JOIN tcg_cards c ON c.id = ce.cardId
        INNER JOIN tcg_sets s ON s.id = c.setId
        WHERE ce.quantity > 0
          AND (:game IS NULL OR c.game = :game)
          AND (:query = '' OR c.name LIKE '%' || :query || '%' OR s.name LIKE '%' || :query || '%' OR s.code LIKE '%' || :query || '%')
        ORDER BY c.isFavorite DESC, ce.updatedAt DESC, c.name ASC
        """
    )
    fun observeOwnedCards(game: TcgGame?, query: String): Flow<List<CardWithCollection>>

    @Query(
        """
        SELECT
            COALESCE((SELECT SUM(quantity) FROM collection_entries WHERE quantity > 0), 0) AS totalCopies,
            COALESCE((SELECT COUNT(*) FROM collection_entries WHERE quantity > 0), 0) AS uniqueCards,
            COALESCE((SELECT COUNT(*) FROM (SELECT DISTINCT c.setId, c.name FROM collection_entries ce INNER JOIN tcg_cards c ON c.id = ce.cardId WHERE ce.quantity > 0)), 0) AS uniqueNameCards,
            COALESCE((SELECT SUM(ce.quantity) FROM collection_entries ce INNER JOIN tcg_cards c ON c.id = ce.cardId WHERE ce.quantity > 0 AND c.game = 'YUGIOH'), 0) AS yugiohCopies,
            COALESCE((SELECT SUM(ce.quantity) FROM collection_entries ce INNER JOIN tcg_cards c ON c.id = ce.cardId WHERE ce.quantity > 0 AND c.game = 'MTG'), 0) AS mtgCopies,
            COALESCE((SELECT SUM(ownedCount) FROM precon_decks WHERE ownedCount > 0), 0) AS ownedPrecons,
            COALESCE((SELECT COUNT(DISTINCT c.setId) FROM collection_entries ce INNER JOIN tcg_cards c ON c.id = ce.cardId WHERE ce.quantity > 0), 0) AS setsStarted
        """
    )
    fun observeCollectionStats(): Flow<CollectionStats>

    // --- Lists ---
    @Query("SELECT * FROM card_lists WHERE id = :id")
    fun observeList(id: String): Flow<CardListEntity?>

    @Query(
        """
        SELECT l.*, COALESCE((SELECT SUM($SHOWN_QUANTITY) FROM card_list_cards lc WHERE lc.listId = l.id), 0) AS cards
        FROM card_lists l WHERE l.game = :game
        ORDER BY l.createdAt, l.type DESC, l.name
        """
    )
    fun observeLists(game: TcgGame): Flow<List<CardListWithCount>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertList(list: CardListEntity)

    @Query("DELETE FROM card_lists WHERE id = :id")
    suspend fun deleteListOnly(id: String)

    @Query("DELETE FROM card_list_cards WHERE listId = :id")
    suspend fun deleteCardsOfList(id: String)

    @Transaction
    suspend fun deleteList(id: String) {
        deleteCardsOfList(id)
        deleteListOnly(id)
    }

    /** The user's lists for [game], with how many copies of this printing (not foil) are on each. */
    @Query(
        """
        SELECT l.id, l.name, l.type, COALESCE(lc.quantity, 0) AS quantity
        FROM card_lists l
        LEFT JOIN card_list_cards lc ON lc.listId = l.id AND lc.entryKey = :cardId AND lc.foil = 0
        WHERE l.game = :game
        ORDER BY l.createdAt, l.type DESC, l.name
        """
    )
    fun observeListsOfCard(cardId: String, game: TcgGame): Flow<List<CardOnList>>

    @Query("SELECT * FROM card_list_cards WHERE listId = :listId AND entryKey = :entryKey AND foil = :foil")
    suspend fun getListCard(listId: String, entryKey: String, foil: Boolean): ListCardEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertListCard(card: ListCardEntity)

    @Query("DELETE FROM card_list_cards WHERE listId = :listId AND entryKey = :entryKey AND foil = :foil")
    suspend fun deleteListCard(listId: String, entryKey: String, foil: Boolean)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertListCards(cards: List<ListCardEntity>)

    @Transaction
    suspend fun insertListWithCards(list: CardListEntity, cards: List<ListCardEntity>) {
        upsertList(list)
        upsertListCards(cards)
    }

    @Query("SELECT * FROM card_lists WHERE id = :id")
    suspend fun getList(id: String): CardListEntity?

    @Query(
        """
        SELECT COALESCE(SUM(ce.quantity), 0)
        FROM collection_entries ce INNER JOIN tcg_cards c ON c.id = ce.cardId
        WHERE c.game = :game AND LOWER(c.name) = LOWER(:name)
        """
    )
    suspend fun countOwned(game: TcgGame, name: String): Int

    /** Adds [delta] copies to a card on a list, creating it from [template] or removing it at zero. */
    @Transaction
    suspend fun adjustListCard(template: ListCardEntity, delta: Int) {
        val existing = getListCard(template.listId, template.entryKey, template.foil)
        // What the user has is part of the number on a list of missing cards, so [delta] comes on top of it.
        val list = getList(template.listId)?.takeIf { it.missingOnly && template.cardId == null && !template.foil }
        val owned = list?.let { countOwned(it.game, template.cardName) } ?: 0
        val newQty = maxOf(existing?.quantity ?: 0, owned) + delta
        if (newQty <= 0) {
            deleteListCard(template.listId, template.entryKey, template.foil)
        } else {
            upsertListCard((existing ?: template).copy(quantity = newQty, updatedAt = System.currentTimeMillis()))
        }
    }

    /** Copies on all of the user's lists of one type, by card name. */
    @Query(
        """
        SELECT lc.cardName AS name, SUM($SHOWN_QUANTITY) AS quantity
        FROM card_list_cards lc INNER JOIN card_lists l ON l.id = lc.listId
        WHERE l.game = :game AND l.type = :type
        GROUP BY lc.cardName
        HAVING SUM($SHOWN_QUANTITY) > 0
        """
    )
    fun observeListedNames(game: TcgGame, type: CardListType): Flow<List<NameCount>>

    /** Copies in the collection, by card name. */
    @Query(
        """
        SELECT c.name AS name, SUM(ce.quantity) AS quantity
        FROM collection_entries ce INNER JOIN tcg_cards c ON c.id = ce.cardId
        WHERE c.game = :game AND ce.quantity > 0
        GROUP BY c.name
        """
    )
    fun observeOwnedNames(game: TcgGame): Flow<List<NameCount>>

    @Query(
        """
        SELECT c.*,
               COALESCE(ce.quantity, 0) AS ownedQuantity,
               COALESCE(ce.foilQuantity, 0) AS foilQuantity,
               COALESCE(s.name, '') AS setName,
               COALESCE(s.code, '') AS setCode,
               1 AS variantCount
        FROM tcg_cards c
        LEFT JOIN tcg_sets s ON s.id = c.setId
        LEFT JOIN collection_entries ce ON ce.cardId = c.id
        WHERE c.id = :cardId
        """
    )
    fun observeCard(cardId: String): Flow<CardWithCollection?>

    @Query("SELECT * FROM tcg_cards WHERE id = :cardId")
    suspend fun getCardById(cardId: String): TcgCardEntity?

    /**
     * List entries with the printing they name (if any). "Any version" entries borrow an image
     * from a printing of the same card and count every owned printing of it.
     */
    @Query(
        """
        SELECT lc.entryKey AS entryKey,
               lc.foil AS foil,
               $SHOWN_QUANTITY AS listQuantity,
               lc.cardName AS cardName,
               l.game AS game,
               c.id AS card_id, c.setId AS card_setId, c.game AS card_game, c.name AS card_name,
               c.collectorNumber AS card_collectorNumber, c.rarity AS card_rarity,
               c.cardType AS card_cardType, c.manaOrStats AS card_manaOrStats,
               c.description AS card_description, c.imageUrl AS card_imageUrl,
               c.isFavorite AS card_isFavorite,
               COALESCE(s.code, UPPER(SUBSTR(c.setId, INSTR(c.setId, ':') + 1))) AS setCode,
               s.name AS setName,
               COALESCE(
                   c.imageUrl,
                   (SELECT c2.imageUrl FROM tcg_cards c2
                    WHERE c2.game = l.game AND LOWER(c2.name) = LOWER(lc.cardName) AND c2.imageUrl IS NOT NULL
                    LIMIT 1)
               ) AS imageUrl,
               CASE WHEN lc.cardId IS NOT NULL THEN COALESCE(ce.quantity, 0)
                    ELSE COALESCE((SELECT SUM(ce2.quantity) FROM collection_entries ce2
                                   INNER JOIN tcg_cards c3 ON c3.id = ce2.cardId
                                   WHERE c3.game = l.game AND LOWER(c3.name) = LOWER(lc.cardName)), 0)
               END AS ownedQuantity,
               COALESCE(ce.foilQuantity, 0) AS foilQuantity
        FROM card_list_cards lc
        INNER JOIN card_lists l ON l.id = lc.listId
        LEFT JOIN tcg_cards c ON c.id = lc.cardId
        LEFT JOIN tcg_sets s ON s.id = c.setId
        LEFT JOIN collection_entries ce ON ce.cardId = lc.cardId
        WHERE lc.listId = :listId AND $SHOWN_QUANTITY > 0
        ORDER BY lc.cardName COLLATE NOCASE ASC, lc.cardId IS NOT NULL, setCode ASC, lc.foil ASC
        """
    )
    fun observeListItems(listId: String): Flow<List<CardListItem>>

    @Query("SELECT DISTINCT name FROM tcg_cards WHERE game = :game")
    suspend fun getCardNames(game: TcgGame): List<String>

    @Query("SELECT * FROM tcg_cards WHERE game = :game AND name IN (:names)")
    suspend fun getCardsByNames(game: TcgGame, names: List<String>): List<TcgCardEntity>

    @Query(
        """
        SELECT c.*,
               COALESCE(ce.quantity, 0) AS ownedQuantity,
               COALESCE(ce.foilQuantity, 0) AS foilQuantity,
               s.name AS setName,
               s.code AS setCode,
               1 AS variantCount
        FROM tcg_cards c
        INNER JOIN tcg_sets s ON s.id = c.setId
        LEFT JOIN collection_entries ce ON ce.cardId = c.id
        WHERE c.game = :game AND LOWER(c.name) = LOWER(:name)
        ORDER BY s.releaseDate DESC
        """
    )
    suspend fun getPrintingsByName(game: TcgGame, name: String): List<CardWithCollection>

    @Query("SELECT * FROM tcg_sets WHERE game = :game AND (UPPER(name) = UPPER(:setName) OR UPPER(code) = UPPER(:setCode)) LIMIT 1")
    suspend fun findSetByNameOrCode(game: TcgGame, setName: String, setCode: String): TcgSetEntity?

    @Query("SELECT * FROM tcg_sets WHERE id IN (:setIds)")
    suspend fun getSetsByIds(setIds: List<String>): List<TcgSetEntity>

    // --- Precons ---
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertPreconsIgnore(precons: List<PreconDeckEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPrecon(precon: PreconDeckEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPreconCards(cards: List<PreconCardEntity>)

    @Query("SELECT COUNT(*) FROM precon_decks")
    suspend fun getPreconCount(): Int

    @Query("DELETE FROM precon_decks WHERE id LIKE 'precon:mtg:set:%' AND ownedCount = 0")
    suspend fun deleteUnownedLegacyMtgSetPrecons()

    @Query(
        """
        DELETE FROM precon_decks
        WHERE id IN ('precon:ygo:sdwd', 'precon:ygo:sr14', 'precon:mtg:lcc-veloci', 'precon:mtg:blc-squirrel')
          AND ownedCount = 0
          AND EXISTS (
            SELECT 1 FROM precon_decks p2
            WHERE p2.game = precon_decks.game
              AND p2.id != precon_decks.id
              AND (
                LOWER(p2.setCode) = LOWER(precon_decks.setCode)
                OR LOWER(p2.name) = LOWER(precon_decks.name)
              )
          )
        """
    )
    suspend fun pruneReplacedSeedPrecons()

    @Query("DELETE FROM precon_cards WHERE preconId NOT IN (SELECT id FROM precon_decks)")
    suspend fun pruneOrphanedPreconCards()

    @Query(
        """
        UPDATE tcg_sets
        SET name = REPLACE(REPLACE(REPLACE(REPLACE(name, '&apos;', ''''), '&#039;', ''''), '&quot;', '"'), '&amp;', '&')
        WHERE name LIKE '%&apos;%' OR name LIKE '%&#039;%' OR name LIKE '%&quot;%' OR name LIKE '%&amp;%'
        """
    )
    suspend fun decodeHtmlEntitiesInSets()

    @Query(
        """
        UPDATE precon_decks
        SET name = REPLACE(REPLACE(REPLACE(REPLACE(name, '&apos;', ''''), '&#039;', ''''), '&quot;', '"'), '&amp;', '&'),
            description = REPLACE(REPLACE(REPLACE(REPLACE(description, '&apos;', ''''), '&#039;', ''''), '&quot;', '"'), '&amp;', '&')
        WHERE name LIKE '%&apos;%' OR name LIKE '%&#039;%' OR name LIKE '%&quot;%' OR name LIKE '%&amp;%'
           OR description LIKE '%&apos;%' OR description LIKE '%&#039;%' OR description LIKE '%&quot;%' OR description LIKE '%&amp;%'
        """
    )
    suspend fun decodeHtmlEntitiesInPrecons()

    @Query("UPDATE precon_decks SET deckFileName = :deckFileName WHERE id = :preconId AND (deckFileName IS NULL OR deckFileName = '')")
    suspend fun setPreconDeckFileNameIfMissing(preconId: String, deckFileName: String): Int

    @Query("DELETE FROM precon_cards WHERE preconId = :preconId")
    suspend fun clearPreconCards(preconId: String)

    @Query("SELECT * FROM precon_decks WHERE id = :preconId")
    suspend fun getPreconById(preconId: String): PreconDeckEntity?

    @Query("SELECT * FROM precon_cards WHERE preconId = :preconId")
    suspend fun getPreconCards(preconId: String): List<PreconCardEntity>

    @Query("UPDATE precon_decks SET ownedCount = :ownedCount WHERE id = :preconId")
    suspend fun updatePreconOwnedCount(preconId: String, ownedCount: Int)

    @Query(
        """
        SELECT p.*,
               COALESCE(SUM(pc.quantityInDeck), 0) AS totalCardsInDeck,
               COUNT(pc.id) AS uniqueCardsInDeck
        FROM precon_decks p
        LEFT JOIN precon_cards pc ON pc.preconId = p.id
        WHERE (:game IS NULL OR p.game = :game)
          AND (:query = '' OR p.name LIKE '%' || :query || '%' OR p.category LIKE '%' || :query || '%' OR p.setCode LIKE '%' || :query || '%')
        GROUP BY p.id
        ORDER BY p.isFavorite DESC, p.releaseYear DESC, p.name ASC
        """
    )
    fun observePrecons(game: TcgGame?, query: String): Flow<List<PreconWithSummary>>

    @Query(
        """
        SELECT pc.cardId AS cardId,
               pc.cardName AS cardName,
               pc.quantityInDeck AS quantityInDeck,
               COALESCE(ce.quantity, 0) AS ownedQuantity,
               COALESCE(c.cardType, 'Card') AS cardType,
               COALESCE(c.rarity, 'Common') AS rarity,
               c.imageUrl AS imageUrl
        FROM precon_cards pc
        LEFT JOIN tcg_cards c ON c.id = pc.cardId
        LEFT JOIN collection_entries ce ON ce.cardId = pc.cardId
        WHERE pc.preconId = :preconId
        ORDER BY pc.cardName ASC
        """
    )
    fun observePreconCardDetails(preconId: String): Flow<List<PreconCardDetail>>

    @Transaction
    suspend fun addPreconToCollection(preconId: String) {
        val precon = getPreconById(preconId) ?: return
        updatePreconOwnedCount(preconId, precon.ownedCount + 1)
        val deckCards = getPreconCards(preconId)
        for (deckCard in deckCards) {
            adjustCardQuantity(deckCard.cardId, deckCard.quantityInDeck)
        }
    }

    @Transaction
    suspend fun removePreconFromCollection(preconId: String) {
        val precon = getPreconById(preconId) ?: return
        if (precon.ownedCount <= 0) return
        updatePreconOwnedCount(preconId, (precon.ownedCount - 1).coerceAtLeast(0))
        val deckCards = getPreconCards(preconId)
        for (deckCard in deckCards) {
            adjustCardQuantity(deckCard.cardId, -deckCard.quantityInDeck)
        }
    }

    // --- Decks the user typed in. Their cards belong to them alone. ---

    @Transaction
    suspend fun insertCustomDeck(deck: CustomDeck) {
        upsertSet(deck.set)
        upsertCards(deck.cards)
        upsertPrecon(deck.precon)
        insertPreconCards(deck.contents)
    }

    @Query("DELETE FROM precon_decks WHERE id = :id")
    suspend fun deletePrecon(id: String)

    @Query("DELETE FROM tcg_cards WHERE setId = :setId")
    suspend fun deleteCardsOfSet(setId: String)

    @Query("DELETE FROM tcg_sets WHERE id = :setId")
    suspend fun deleteSet(setId: String)

    @Query("DELETE FROM collection_entries WHERE cardId LIKE :setId || ':%'")
    suspend fun deleteCopiesOfSet(setId: String)

    @Query("DELETE FROM card_list_cards WHERE cardId LIKE :setId || ':%'")
    suspend fun deleteListedOfSet(setId: String)

    @Query("SELECT * FROM card_list_cards WHERE cardId = :cardId")
    suspend fun getListedCopies(cardId: String): List<ListCardEntity>

    /** Only the deck; copies of its cards are items of their own when this comes from the account. */
    @Transaction
    suspend fun deleteCustomDeck(preconId: String, setId: String) {
        clearPreconCards(preconId)
        deletePrecon(preconId)
        deleteCardsOfSet(setId)
        deleteSet(setId)
    }

    /** The deck, and its cards from the collection and the lists. */
    @Transaction
    suspend fun deleteCustomDeckWithCopies(preconId: String, setId: String) {
        deleteCopiesOfSet(setId)
        deleteListedOfSet(setId)
        deleteCustomDeck(preconId, setId)
    }

    /**
     * Puts [deck] in the place of [old], with the copies, stars and list entries of the cards in both:
     * [same] has the old id for the new one. As replaceCustomPrecon does on the server.
     */
    @Transaction
    suspend fun replaceCustomDeck(old: PreconDeckEntity, oldSetId: String, deck: CustomDeck, same: Map<String, String>) {
        val inOldDeck = getPreconCards(old.id).associate { it.cardId to it.quantityInDeck }
        val copies = deck.contents.mapNotNull { (_, _, cardId, _, inDeck) ->
            val oldId = same[cardId]
            val had = oldId?.let { getCollectionEntry(it) }
            // Someone may have more or fewer than the decks they own hold; that difference stays.
            val quantity = (had?.quantity ?: 0) + old.ownedCount * (inDeck - (oldId?.let(inOldDeck::get) ?: 0))
            if (quantity <= 0) null
            else CollectionEntryEntity(
                cardId, quantity, minOf(had?.foilQuantity ?: 0, quantity), had?.updatedAt ?: System.currentTimeMillis()
            )
        }
        val cards = deck.cards.map { card ->
            card.copy(isFavorite = same[card.id]?.let { getCardById(it) }?.isFavorite == true)
        }
        val listed = same.flatMap { (id, oldId) -> getListedCopies(oldId).map { it.copy(entryKey = id, cardId = id) } }
        deleteCustomDeckWithCopies(old.id, oldSetId)
        upsertSet(deck.set)
        upsertCardsRaw(cards)
        upsertPrecon(deck.precon.copy(ownedCount = old.ownedCount, isFavorite = old.isFavorite))
        insertPreconCards(deck.contents)
        copies.forEach { upsertCollectionEntry(it) }
        upsertListCards(listed)
    }
}
