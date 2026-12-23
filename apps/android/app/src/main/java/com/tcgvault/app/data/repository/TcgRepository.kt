package com.tcgvault.app.data.repository

import com.tcgvault.app.data.local.dao.TcgDao
import com.tcgvault.app.data.local.entity.CardListEntryEntity
import com.tcgvault.app.data.local.entity.PreconCardEntity
import com.tcgvault.app.data.local.entity.PreconDeckEntity
import com.tcgvault.app.data.local.entity.TcgCardEntity
import com.tcgvault.app.data.local.entity.TcgSetEntity
import com.tcgvault.app.data.local.model.CardListItem
import com.tcgvault.app.data.local.model.CardListQuantities
import com.tcgvault.app.data.local.model.CardWithCollection
import com.tcgvault.app.data.local.model.CollectionStats
import com.tcgvault.app.data.local.model.PreconCardDetail
import com.tcgvault.app.data.local.model.PreconWithSummary
import com.tcgvault.app.data.local.model.SetWithProgress
import com.tcgvault.app.data.local.seed.OfflineSeedCatalog
import com.tcgvault.app.data.model.CardListType
import com.tcgvault.app.data.model.CustomPrecon
import com.tcgvault.app.data.model.FuzzySearch
import com.tcgvault.app.data.model.SharedCardList
import com.tcgvault.app.data.model.TradeMatcher
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.ApiClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.util.UUID

class TcgRepository(
    private val dao: TcgDao,
    private val api: ApiClient = ApiClient()
) {
    suspend fun ensureSeeded() {
        if (dao.getSetCount() == 0) {
            dao.insertSetsIgnore(OfflineSeedCatalog.initialSets)
            dao.insertCardsIgnore(OfflineSeedCatalog.initialCards)
        } else {
            // Backfill artwork URLs for previously seeded cards without touching user collection data
            for (card in OfflineSeedCatalog.initialCards) {
                val url = card.imageUrl
                if (!url.isNullOrBlank()) {
                    dao.updateCardImageIfMissing(card.id, url)
                }
            }
        }
        if (dao.getPreconCount() == 0) {
            dao.insertPreconsIgnore(OfflineSeedCatalog.initialPrecons)
            dao.insertPreconCards(OfflineSeedCatalog.initialPreconCards)
        } else {
            // Ensure newly added official precons / boxed collections appear without touching user data
            dao.insertPreconsIgnore(OfflineSeedCatalog.initialPrecons)
            // Upgrade Foundations Starter Collection to the full MTGJSON StarterCollection_FDN decklist
            val upgraded = dao.setPreconDeckFileNameIfMissing(
                "precon:mtg:fdn-starter-collection",
                "StarterCollection_FDN"
            )
            if (upgraded > 0) {
                dao.clearPreconCards("precon:mtg:fdn-starter-collection")
            }
        }
        dao.pruneReplacedMtgSeedStubs()
        dao.pruneReplacedSeedPrecons()
        dao.pruneOrphanedPreconCards()
        dao.decodeHtmlEntitiesInSets()
        dao.decodeHtmlEntitiesInPrecons()
    }

    fun observeSets(game: TcgGame?, query: String): Flow<List<SetWithProgress>> =
        dao.observeSetsWithProgress(game, query.trim())

    fun observeSet(setId: String): Flow<SetWithProgress?> =
        dao.observeSetWithProgress(setId)

    fun observeCardsInSet(setId: String, query: String): Flow<List<CardWithCollection>> =
        dao.observeCardsInSet(setId, query.trim())

    fun observeOwnedCards(game: TcgGame?, query: String): Flow<List<CardWithCollection>> =
        dao.observeOwnedCards(game, query.trim())

    fun observeCollectionStats(): Flow<CollectionStats> =
        dao.observeCollectionStats()

    fun observePrecons(game: TcgGame?, query: String): Flow<List<PreconWithSummary>> =
        dao.observePrecons(game, query.trim())

    fun observePreconCards(preconId: String): Flow<List<PreconCardDetail>> =
        dao.observePreconCardDetails(preconId)

    suspend fun toggleOrAddCard(cardId: String) {
        val current = dao.getCollectionEntry(cardId)?.quantity ?: 0
        if (current == 0) {
            dao.setCardQuantity(cardId, 1)
        } else {
            dao.adjustCardQuantity(cardId, 1)
        }
    }

    suspend fun adjustCardQuantity(cardId: String, delta: Int) {
        dao.adjustCardQuantity(cardId, delta)
    }

    suspend fun setCardQuantity(cardId: String, quantity: Int) {
        dao.setCardQuantity(cardId, quantity)
    }

    fun observeListItems(listType: CardListType, game: TcgGame?): Flow<List<CardListItem>> =
        dao.observeListItems(listType, game)

    /** Want / trade copies of each specific printing (non-holo), keyed by card id, for the card detail sheet. */
    fun observeListQuantities(): Flow<Map<String, CardListQuantities>> =
        dao.observeAllListEntries().map { entries ->
            entries.filter { it.cardId != null && !it.foil }.groupBy { it.cardId!! }.mapValues { (_, forCard) ->
                CardListQuantities(
                    want = forCard.filter { it.listType == CardListType.WANT }.sumOf { it.quantity },
                    trade = forCard.filter { it.listType == CardListType.TRADE }.sumOf { it.quantity }
                )
            }
        }

    /** Local catalog cards named in a shared list; names beyond SQLite's parameter limit are skipped. */
    fun observeCardsByNames(game: TcgGame?, names: Collection<String>): Flow<List<CardWithCollection>> =
        dao.observeCardsByNames(game, names.map { it.trim().lowercase() }.distinct().take(900))

    /** Changes the non-holo count of one printing on a list (from the card detail sheet). */
    suspend fun adjustListQuantity(cardId: String, listType: CardListType, delta: Int) {
        val card = dao.getCardById(cardId) ?: return
        dao.adjustListEntry(listEntryFor(card, listType, foil = false), delta)
    }

    /** Changes the count of an entry shown on the Lists screen. */
    suspend fun adjustListItem(item: CardListItem, delta: Int) {
        dao.adjustListEntry(
            CardListEntryEntity(
                entryKey = item.entryKey,
                listType = item.listType,
                foil = item.foil,
                cardId = item.card?.id,
                cardName = item.cardName,
                game = item.game,
                quantity = 0
            ),
            delta
        )
    }

    /**
     * Adds [quantity] copies to a list: a specific [printing], or any version of [name] when
     * [printing] is null. A printing found online is saved to the local catalog first.
     */
    suspend fun addToList(
        listType: CardListType,
        game: TcgGame,
        name: String,
        printing: TcgCardEntity?,
        foil: Boolean,
        quantity: Int
    ) {
        if (quantity <= 0) return
        val template = if (printing != null) {
            dao.insertCardsIgnore(listOf(printing))
            listEntryFor(printing, listType, foil)
        } else {
            CardListEntryEntity(
                entryKey = CardListEntryEntity.anyVersionKey(game, name),
                listType = listType,
                foil = foil,
                cardId = null,
                cardName = name.trim(),
                game = game,
                quantity = 0
            )
        }
        dao.adjustListEntry(template, quantity)
    }

    private fun listEntryFor(card: TcgCardEntity, listType: CardListType, foil: Boolean) = CardListEntryEntity(
        entryKey = card.id,
        listType = listType,
        foil = foil,
        cardId = card.id,
        cardName = card.name,
        game = card.game,
        quantity = 0
    )

    /**
     * Card names for the "Add card" search: names in the local catalog that fuzzy-match [query],
     * merged with an online search when there is a connection.
     */
    suspend fun searchCardNames(game: TcgGame, query: String): CardNameSearch {
        val trimmed = query.trim()
        if (trimmed.length < 2) return CardNameSearch(emptyList(), online = true)
        val local = withContext(Dispatchers.Default) {
            FuzzySearch.filter(dao.getCardNames(game), trimmed) { listOf(it) }.take(30)
        }
        val remote = runCatching { api.searchCardNames(game, trimmed) }
        val merged = (local + remote.getOrDefault(emptyList()))
            .distinctBy { TradeMatcher.normalizeName(it) }
        // Rank everything together so typos still put the intended card first.
        val ranked = FuzzySearch.filter(merged, trimmed) { listOf(it) }
        val unranked = merged.filter { it !in ranked } // online matches the local matcher can't explain
        return CardNameSearch((ranked + unranked).take(40), online = remote.isSuccess)
    }

    /** Every printing of [name]: the local catalog, plus the server's when online. Newest sets first. */
    suspend fun findPrintings(game: TcgGame, name: String): List<CardPrintingOption> {
        val local = dao.getPrintingsByName(game, name)
        val localIds = local.map { it.card.id }.toSet()
        val releaseBySet = dao.getSetsByIds(local.map { it.card.setId }.distinct().take(900))
            .associate { it.id to it.releaseDate }
        val localOptions = local.map {
            CardPrintingOption(it.card, it.setName, it.setCode, it.ownedQuantity, releaseBySet[it.card.setId].orEmpty())
        }
        val remoteOptions = runCatching { api.fetchPrintings(game, name) }.getOrDefault(emptyList())
            .filter { it.card.id !in localIds }
            .map { CardPrintingOption(it.card.toEntity(), it.setName, it.setCode, ownedQuantity = 0, it.releaseDate) }
        return (localOptions + remoteOptions)
            .sortedWith(compareByDescending<CardPrintingOption> { it.releaseDate }.thenBy { it.setCode }.thenBy { it.card.collectorNumber })
    }

    /**
     * Fills in the names of printings in a compact shared link, from the local catalog or by
     * loading the printing's set (once per set). Unknown printings keep "SET #number" as name.
     */
    suspend fun resolveSharedList(shared: SharedCardList, fallbackGame: TcgGame): SharedCardList {
        val game = shared.game ?: fallbackGame
        val loadedSets = mutableSetOf<String>()
        val lines = shared.lines.map { line ->
            if (line.name.isNotBlank() || !line.hasPrinting) return@map line
            val setCode = line.setCode!!
            val number = line.collectorNumber!!
            suspend fun lookup() = dao.findPrinting(game, setCode, number, number.padStart(3, '0'))
            val card = lookup() ?: run {
                val set = dao.findSetByCode(game, setCode)
                if (set != null && loadedSets.add(set.id)) ensureSetCardsLoaded(set.id)
                lookup()
            }
            line.copy(
                name = card?.name ?: "$setCode #$number",
                setCode = setCode,
                collectorNumber = card?.collectorNumber ?: number
            )
        }
        return shared.copy(game = game, lines = lines)
    }

    suspend fun toggleSetFavorite(setId: String) {
        dao.toggleSetFavorite(setId)
    }

    suspend fun togglePreconFavorite(preconId: String) {
        dao.togglePreconFavorite(preconId)
    }

    suspend fun toggleCardFavorite(cardId: String) {
        dao.toggleCardFavorite(cardId)
    }

    /** Brings the local lists of sets and precons up to date with the server's catalog. */
    suspend fun syncAllCatalogSets(): Result<Int> = runCatching {
        val sets = api.fetchSets()
        dao.insertSetsIgnore(sets)
        for (set in sets) {
            dao.refreshSetMetadata(
                setId = set.id,
                name = set.name,
                releaseDate = set.releaseDate,
                officialCardCount = set.cardCount,
                setType = set.setType,
                iconUrl = set.iconUrl
            )
        }
        // Replace legacy whole-set MTG precons with the actual individual decks
        dao.deleteUnownedLegacyMtgSetPrecons()
        dao.insertPreconsIgnore(api.fetchPrecons())
        dao.pruneReplacedSeedPrecons()
        dao.pruneOrphanedPreconCards()
        sets.size
    }

    /** Downloads a set's cards into Room unless they are already there. */
    suspend fun ensureSetCardsLoaded(setId: String): Result<Int> = runCatching {
        val set = dao.getSetById(setId) ?: return@runCatching 0
        val existingCount = dao.getCardCountForSet(setId)
        if (set.cardsLoaded && existingCount > 0) {
            return@runCatching existingCount
        }
        val fetched = api.fetchSetCards(setId)
        if (fetched.isNotEmpty()) {
            dao.upsertCards(fetched)
            dao.pruneReplacedMtgSeedStubs()
            dao.markSetCardsLoaded(setId, fetched.size)
        }
        fetched.size
    }

    /**
     * Fetches cards the user owns on another device but that this one has never seen, by loading
     * their sets. A failed set is simply tried again after the next sync.
     */
    suspend fun loadMissingCards(cardIds: List<String>) = coroutineScope {
        val missing = cardIds.toSet()
        dao.insertCardsIgnore(OfflineSeedCatalog.initialCards.filter { it.id in missing })
        missing.map { it.substringBeforeLast(':') }.distinct().chunked(4).forEach { setIds ->
            setIds.map { async { ensureSetCardsLoaded(it) } }.awaitAll()
        }
    }

    /** Downloads a precon's decklist into Room unless it is already there. */
    suspend fun ensurePreconCardsLoaded(preconId: String): Result<Unit> = runCatching {
        val precon = dao.getPreconById(preconId) ?: return@runCatching
        if (precon.isCustom || dao.getPreconCards(preconId).isNotEmpty()) return@runCatching

        val deckCards = api.fetchPreconCards(preconId)
        if (deckCards.isEmpty()) return@runCatching
        // Every card's set must exist for the collection screen to show the card.
        val placeholderSets = deckCards.map { it.first.setId }.distinct().map { setId ->
            TcgSetEntity(
                id = setId,
                game = precon.game,
                code = setId.substringAfter(':').uppercase(),
                name = precon.name,
                releaseDate = "${precon.releaseYear}-01-01",
                cardCount = deckCards.size,
                setType = "commander",
                cardsLoaded = false
            )
        }
        dao.insertSetsIgnore(placeholderSets)
        dao.upsertCards(deckCards.map { it.first })
        dao.pruneReplacedMtgSeedStubs()
        dao.insertPreconCards(
            deckCards.map { (card, quantity) ->
                PreconCardEntity(preconId = preconId, cardId = card.id, cardName = card.name, quantityInDeck = quantity)
            }
        )
    }

    /**
     * Adds a precon deck to the user's collection.
     * Loads its real decklist cards first if not cached locally, then increments every card's
     * quantity in the local collection.
     */
    suspend fun addPreconToCollection(preconId: String): Result<Unit> = runCatching {
        ensurePreconCardsLoaded(preconId).getOrThrow()
        dao.addPreconToCollection(preconId)
    }

    suspend fun removePreconFromCollection(preconId: String) {
        dao.removePreconFromCollection(preconId)
    }

    /**
     * Allows the user to create and immediately add a custom precon deck (with optional
     * newline-separated card list like "3 Blue-Eyes White Dragon" or "1 Sol Ring").
     */
    suspend fun createAndAddCustomPrecon(
        name: String,
        game: TcgGame,
        category: String,
        releaseYear: Int,
        cardLines: String,
        addImmediatelyToCollection: Boolean
    ) {
        val cleanName = name.trim()
        if (cleanName.isBlank()) return

        val shortId = UUID.randomUUID().toString().take(8)
        val preconId = CustomPrecon.PRECON_PREFIX + shortId
        val parsedLines = parseDecklistLines(cardLines)
        saveCustomPrecon(
            preconId,
            CustomPrecon(
                setId = CustomPrecon.setIdFor(game, preconId),
                name = cleanName,
                game = game,
                category = category.ifBlank { "Custom Precon" },
                releaseYear = releaseYear,
                setCode = "PRE-$shortId".uppercase().take(8),
                description = "Custom preconstructed deck (${parsedLines.sumOf { it.first }} cards).",
                cards = parsedLines.map { (quantity, cardName) -> CustomPrecon.Card(cardName, quantity) }
            )
        )
        if (addImmediatelyToCollection) {
            dao.addPreconToCollection(preconId)
        }
    }

    /** Stores a custom deck together with the set and cards made up for it. Decks never change once made. */
    suspend fun saveCustomPrecon(preconId: String, deck: CustomPrecon) {
        if (dao.getPreconById(preconId) != null) return
        dao.upsertSet(
            TcgSetEntity(
                id = deck.setId,
                game = deck.game,
                code = deck.setCode,
                name = deck.name,
                releaseDate = "${deck.releaseYear}-01-01",
                cardCount = deck.cards.size.coerceAtLeast(1),
                setType = deck.category,
                cardsLoaded = true
            )
        )
        val cards = deck.cards.mapIndexed { index, card ->
            TcgCardEntity(
                id = "${deck.setId}:${index + 1}",
                setId = deck.setId,
                game = deck.game,
                name = card.name,
                collectorNumber = (index + 1).toString().padStart(3, '0'),
                rarity = "Precon",
                cardType = "${deck.game.displayName} Precon Card",
                manaOrStats = "x${card.quantity} in deck",
                description = "Included in ${deck.name} (${deck.category})."
            )
        }
        dao.upsertCards(cards)
        dao.upsertPrecon(
            PreconDeckEntity(
                id = preconId,
                game = deck.game,
                name = deck.name,
                category = deck.category,
                releaseYear = deck.releaseYear,
                setCode = deck.setCode,
                description = deck.description,
                isCustom = true
            )
        )
        dao.insertPreconCards(
            cards.mapIndexed { index, card ->
                PreconCardEntity(
                    preconId = preconId,
                    cardId = card.id,
                    cardName = card.name,
                    quantityInDeck = deck.cards[index].quantity
                )
            }
        )
    }

    suspend fun readCustomPrecon(precon: PreconDeckEntity) = CustomPrecon(
        setId = CustomPrecon.setIdFor(precon.game, precon.id),
        name = precon.name,
        game = precon.game,
        category = precon.category,
        releaseYear = precon.releaseYear,
        setCode = precon.setCode,
        description = precon.description,
        cards = dao.getPreconCards(precon.id)
            .sortedBy { it.cardId.substringAfterLast(':').toIntOrNull() ?: Int.MAX_VALUE }
            .map { CustomPrecon.Card(it.cardName, it.quantityInDeck) }
    )

    companion object {
        fun parseDecklistLines(raw: String): List<Pair<Int, String>> {
            return raw.lines()
                .map { it.trim() }
                .filter { it.isNotBlank() }
                .mapNotNull { line ->
                    val match = Regex("^(\\d+)\\s*[xX]?\\s+(.+)$").find(line)
                    if (match != null) {
                        val qty = match.groupValues[1].toIntOrNull()?.coerceIn(1, 99) ?: 1
                        val name = match.groupValues[2].trim()
                        if (name.isNotBlank()) qty to name else null
                    } else {
                        1 to line
                    }
                }
        }
    }
}

/** Card names found by the "Add card" search; [online] is false when the online search failed. */
data class CardNameSearch(val names: List<String>, val online: Boolean)

/** One printing offered when adding a card to a list. */
data class CardPrintingOption(
    val card: TcgCardEntity,
    val setName: String,
    val setCode: String,
    val ownedQuantity: Int,
    val releaseDate: String = ""
)
