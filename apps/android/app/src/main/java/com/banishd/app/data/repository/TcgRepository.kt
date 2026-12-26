package com.banishd.app.data.repository

import com.banishd.app.data.local.dao.TcgDao
import com.banishd.app.data.local.entity.CardListEntity
import com.banishd.app.data.local.entity.ListCardEntity
import com.banishd.app.data.local.entity.PreconCardEntity
import com.banishd.app.data.local.entity.PreconDeckEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.entity.TcgSetEntity
import com.banishd.app.data.local.model.CardListItem
import com.banishd.app.data.local.model.CardListWithCount
import com.banishd.app.data.local.model.CardOnList
import com.banishd.app.data.local.model.CustomDeck
import com.banishd.app.data.local.model.ImportedCard
import com.banishd.app.data.local.model.LastImport
import com.banishd.app.data.local.model.NameCount
import com.banishd.app.data.local.model.CardWithCollection
import com.banishd.app.data.local.model.CollectionStats
import com.banishd.app.data.local.model.PreconCardDetail
import com.banishd.app.data.local.model.PreconWithSummary
import com.banishd.app.data.local.model.SetWithProgress
import com.banishd.app.data.local.seed.OfflineSeedCatalog
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.CopyKind
import com.banishd.app.data.model.CustomPrecon
import com.banishd.app.data.model.FuzzySearch
import com.banishd.app.data.model.ListedCard
import com.banishd.app.data.model.MyCards
import com.banishd.app.data.model.TradeMatcher
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.ApiPrinting
import com.banishd.app.data.remote.ApiTextLine
import com.banishd.app.data.remote.EnglishCard
import com.banishd.app.data.remote.MarketCard
import com.banishd.app.data.remote.ScannedCard
import com.banishd.app.data.remote.FoundCard
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.util.UUID

class TcgRepository(
    private val dao: TcgDao,
    private val api: ApiClient = ApiClient()
) {
    val prices = CardPrices(api)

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

    /** With a [kind], changes the foil copies or the others; otherwise foil ones go last. */
    suspend fun adjustCardQuantity(cardId: String, delta: Int, kind: CopyKind? = null) {
        dao.changeCopies(cardId, delta, foil = if (kind == CopyKind.FOIL) delta else 0)
    }

    suspend fun setCardQuantity(cardId: String, quantity: Int) {
        dao.setCardQuantity(cardId, quantity)
    }

    suspend fun ownedCards(game: TcgGame): List<CardWithCollection> = dao.observeOwnedCards(game, "").first()

    /** Adds [cards] with their counts to the collection, or with [replace] sets the count of each. */
    suspend fun importCards(cards: List<ImportedCard>, replace: Boolean) =
        dao.importCards(cards.map { it.card }.distinctBy { it.setId }.map(::placeholderSet), cards, replace)

    /** The last import that [undoImport] can take back, if there is one. */
    fun observeLastImport(): Flow<LastImport?> = dao.observeLastImport()

    suspend fun undoImport() = dao.undoImport()

    /** Adds a copy of a card found online to the collection. */
    suspend fun addFoundCard(card: TcgCardEntity) = dao.addFoundCard(placeholderSet(card), card)

    /** Every card's set must exist for the collection screen to show the card. */
    private fun placeholderSet(card: TcgCardEntity): TcgSetEntity {
        val code = card.setId.substringAfter(':').uppercase()
        return TcgSetEntity(card.setId, card.game, code, name = code, releaseDate = "", cardCount = 0, setType = "")
    }

    // --- Lists ---

    fun observeLists(game: TcgGame): Flow<List<CardListWithCount>> = dao.observeLists(game)

    fun observeList(id: String): Flow<CardListEntity?> = dao.observeList(id)

    fun observeListItems(listId: String): Flow<List<CardListItem>> = dao.observeListItems(listId)

    fun observeListsOfCard(card: TcgCardEntity): Flow<List<CardOnList>> = dao.observeListsOfCard(card.id, card.game)

    /** What the user owns, wants and trades, for comparing with someone else's list. */
    fun observeMyCards(game: TcgGame): Flow<MyCards> = combine(
        dao.observeOwnedNames(game),
        dao.observeListedNames(game, CardListType.WANT),
        dao.observeListedNames(game, CardListType.TRADE)
    ) { owned, want, trade -> MyCards(owned.byName(), want.byName(), trade.byName()) }

    /** The user's copies of each card, of any version, by [TradeMatcher.normalizeName]. */
    fun observeOwnedByName(game: TcgGame): Flow<Map<String, Int>> = dao.observeOwnedNames(game).map { it.byName() }

    private fun List<NameCount>.byName(): Map<String, Int> =
        groupBy { TradeMatcher.normalizeName(it.name) }.mapValues { (_, same) -> same.sumOf { it.quantity } }

    fun observeCard(cardId: String): Flow<CardWithCollection?> = dao.observeCard(cardId)

    /** Makes a card found online part of the local catalog, so it can be collected and listed. */
    suspend fun saveCard(card: TcgCardEntity) = dao.insertCardsIgnore(listOf(card))

    /** Creates the list or replaces its settings. */
    suspend fun saveList(list: CardListEntity) = dao.upsertList(list)

    /** Creates a list with any version of these [cards] on it; [printings] are for showing them. */
    suspend fun createList(list: CardListEntity, cards: List<ListedCard>, printings: List<TcgCardEntity>) {
        dao.insertCardsIgnore(printings)
        dao.insertListWithCards(list, cards.map { (name, quantity) ->
            ListCardEntity(list.id, ListCardEntity.anyVersionKey(list.game, name), foil = false, null, name, quantity)
        })
    }

    suspend fun deleteList(id: String) = dao.deleteList(id)

    /** Changes the non-holo count of one printing on a list (from the card detail sheet). */
    suspend fun adjustCardOnList(card: TcgCardEntity, listId: String, delta: Int) =
        dao.adjustListCard(ListCardEntity(listId, card.id, foil = false, card.id, card.name, quantity = 0), delta)

    /** Changes the count of an entry shown on a list. */
    suspend fun adjustListItem(listId: String, item: CardListItem, delta: Int) = dao.adjustListCard(
        ListCardEntity(listId, item.entryKey, item.foil, item.card?.id, item.cardName, quantity = 0), delta
    )

    /**
     * Adds [quantity] copies to a list: a specific [printing], or any version of [name] when
     * [printing] is null. A printing found online is saved to the local catalog first.
     */
    suspend fun addToList(
        list: CardListEntity,
        name: String,
        printing: TcgCardEntity?,
        foil: Boolean,
        quantity: Int
    ) {
        if (printing != null) saveCard(printing)
        val entryKey = printing?.id ?: ListCardEntity.anyVersionKey(list.game, name)
        dao.adjustListCard(
            ListCardEntity(list.id, entryKey, foil, printing?.id, printing?.name ?: name.trim(), quantity = 0),
            quantity
        )
    }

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

    /** Cards of any version by name, best match first. Without a connection, those on this device. */
    suspend fun searchCards(game: TcgGame, query: String): CardSearch {
        val wanted = query.trim()
        if (wanted.length < 2) return CardSearch()
        return try {
            CardSearch(wanted, api.searchCards(game, wanted.take(100)))
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            val names = withContext(Dispatchers.Default) {
                FuzzySearch.filter(dao.getCardNames(game), wanted) { listOf(it) }.take(40)
            }
            val byName = dao.getCardsByNames(game, names).groupBy { it.name }
            val cards = names.mapNotNull { name ->
                val printings = byName[name] ?: return@mapNotNull null
                FoundCard(name, printings.first().cardType, printings.firstNotNullOfOrNull { it.imageUrl })
            }
            CardSearch(wanted, cards, offline = true)
        }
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
            .map { it.toOption() }
        return (localOptions + remoteOptions)
            .sortedWith(compareByDescending<CardPrintingOption> { it.releaseDate }.thenBy { it.setCode }.thenBy { it.card.collectorNumber })
    }

    /** The card whose printed code is in this text, or null. Needs a connection. */
    suspend fun findCardByCode(game: TcgGame, lines: List<ApiTextLine>): ScannedCard? {
        return api.findCardByCode(game, readable(lines) ?: return null)
    }

    /** The English version of the Yu-Gi-Oh! card, in any language, with this text, or null. Needs a connection. */
    suspend fun findEnglishCard(lines: List<ApiTextLine>): EnglishCard? = api.findEnglishCard(readable(lines) ?: return null)

    /** What to send of the text on a card, or null when there can be no code in it. */
    private fun readable(lines: List<ApiTextLine>): List<ApiTextLine>? {
        if (lines.none { it.text.contains(NUMBER) }) return null // every code has one
        // The limits of the server; no card has more text than that.
        return lines.take(100).map { it.copy(text = it.text.take(300)) }
    }

    /** Where Cardmarket sells this card. Needs a connection. */
    suspend fun findOnCardmarket(cardId: String, exact: Boolean): MarketCard = api.findOnCardmarket(cardId, exact)

    private fun ApiPrinting.toOption() =
        CardPrintingOption(card.toEntity(), setName, setCode, ownedQuantity = 0, releaseDate)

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
    suspend fun ensureSetCardsLoaded(setId: String, again: Boolean = false): Result<Int> = runCatching {
        val set = dao.getSetById(setId) ?: return@runCatching 0
        val existingCount = dao.getCardCountForSet(setId)
        if (!again && set.cardsLoaded && existingCount > 0) {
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
            setIds.map { async { ensureSetCardsLoaded(it, again = true) } }.awaitAll()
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

    suspend fun removePreconFromCollection(preconId: String): Result<Unit> = runCatching {
        ensurePreconCardsLoaded(preconId).getOrThrow()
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
        if (name.isBlank()) return
        val (preconId, deck) = typedDeck(name, game, category, releaseYear, cardLines)
        saveCustomPrecon(preconId, deck)
        if (addImmediatelyToCollection) {
            dao.addPreconToCollection(preconId)
        }
    }

    private fun typedDeck(name: String, game: TcgGame, category: String, releaseYear: Int, cardLines: String): Pair<String, CustomPrecon> {
        val shortId = UUID.randomUUID().toString().take(8)
        val preconId = CustomPrecon.PRECON_PREFIX + shortId
        val parsedLines = parseDecklistLines(cardLines)
        return preconId to CustomPrecon(
            setId = CustomPrecon.setIdFor(game, preconId),
            name = name.trim(),
            game = game,
            category = category.ifBlank { "Custom Precon" },
            releaseYear = releaseYear,
            setCode = "PRE-$shortId".uppercase().take(8),
            description = "Custom preconstructed deck (${parsedLines.sumOf { it.first }} cards).",
            cards = parsedLines.map { (quantity, cardName) -> CustomPrecon.Card(cardName, quantity) }
        )
    }

    /**
     * Changes a deck the user typed in. As its cards go by their place in it, and other devices take it
     * that a deck stays as it was, this makes a new one that takes the place of the old.
     */
    suspend fun changeCustomPrecon(preconId: String, name: String, category: String, releaseYear: Int, cardLines: String) {
        val old = dao.getPreconById(preconId)?.takeIf { it.isCustom } ?: return
        val (newId, deck) = typedDeck(name, old.game, category, releaseYear, cardLines)
        val rows = rowsOf(newId, deck)
        // The same name can be on several lines, which then follow each other.
        val before = dao.getPreconCards(preconId).sortedBy { it.placeInDeck() }.groupBy { TradeMatcher.normalizeName(it.cardName) }
            .mapValues { (_, cards) -> ArrayDeque(cards) }
        val same = rows.cards.mapNotNull { card ->
            before[TradeMatcher.normalizeName(card.name)]?.removeFirstOrNull()?.let { card.id to it.cardId }
        }.toMap()
        dao.replaceCustomDeck(old, CustomPrecon.setIdFor(old.game, preconId), rows, same)
    }

    /** Deletes a deck the user typed in, and its cards wherever they are. */
    suspend fun deleteCustomPrecon(preconId: String) {
        val deck = dao.getPreconById(preconId)?.takeIf { it.isCustom } ?: return
        dao.deleteCustomDeckWithCopies(preconId, CustomPrecon.setIdFor(deck.game, preconId))
    }

    private fun PreconCardEntity.placeInDeck() = cardId.substringAfterLast(':').toIntOrNull() ?: Int.MAX_VALUE

    /** Stores a custom deck together with the set and cards made up for it. Decks never change once made. */
    suspend fun saveCustomPrecon(preconId: String, deck: CustomPrecon) {
        if (dao.getPreconById(preconId) == null) dao.insertCustomDeck(rowsOf(preconId, deck))
    }

    private fun rowsOf(preconId: String, deck: CustomPrecon): CustomDeck {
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
        return CustomDeck(
            set = TcgSetEntity(
                id = deck.setId,
                game = deck.game,
                code = deck.setCode,
                name = deck.name,
                releaseDate = "${deck.releaseYear}-01-01",
                cardCount = deck.cards.size.coerceAtLeast(1),
                setType = deck.category,
                cardsLoaded = true
            ),
            cards = cards,
            precon = PreconDeckEntity(
                id = preconId,
                game = deck.game,
                name = deck.name,
                category = deck.category,
                releaseYear = deck.releaseYear,
                setCode = deck.setCode,
                description = deck.description,
                isCustom = true
            ),
            contents = cards.mapIndexed { index, card ->
                PreconCardEntity(preconId = preconId, cardId = card.id, cardName = card.name, quantityInDeck = deck.cards[index].quantity)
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
            .sortedBy { it.placeInDeck() }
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
data class CardSearch(
    val query: String = "",
    val cards: List<FoundCard> = emptyList(),
    val isSearching: Boolean = false,
    /** Only cards on this device could be searched. */
    val offline: Boolean = false
)

data class CardNameSearch(val names: List<String>, val online: Boolean)

/** Two digits, which may have been read as letters. */
private val NUMBER = Regex("[0-9OIL]{2}", RegexOption.IGNORE_CASE)

/** One printing to choose from. */
data class CardPrintingOption(
    val card: TcgCardEntity,
    val setName: String,
    val setCode: String,
    val ownedQuantity: Int,
    val releaseDate: String = ""
)
