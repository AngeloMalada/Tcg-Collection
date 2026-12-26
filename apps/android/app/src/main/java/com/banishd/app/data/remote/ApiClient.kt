package com.banishd.app.data.remote

import com.banishd.app.BuildConfig
import com.banishd.app.data.local.entity.PreconDeckEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.entity.TcgSetEntity
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.DeckFilters
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.WEB_APP
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** The server answered with an error; [message] is written for the user. */
class ApiException(val status: Int, message: String) : IOException(message)

@Serializable
data class ApiUser(val id: String, val username: String)

/** One thing the user owns or marked; [data] is null when it was removed. See data/sync/SyncItems.kt. */
@Serializable
data class ApiItem(
    val kind: String,
    val key: String,
    val data: JsonElement?,
    /** With a change of something counted, what it started from: JsonNull for nothing. Left out of everything else. */
    val base: JsonElement? = null
)

/** The server stores the [changes] of a [batch] only once, however often they are sent. */
@Serializable
data class SyncRequest(val since: Int, val changes: List<ApiItem>, val batch: String? = null)

@Serializable
data class SyncResponse(val rev: Int, val items: List<ApiItem>)

/** The account and sync half of the backend, separate so tests can stand in for it. */
interface AccountApi {
    suspend fun me(token: String): ApiUser
    suspend fun sync(token: String, request: SyncRequest): SyncResponse

    /** Deletes the account and everything in it, for good. */
    suspend fun deleteAccount(token: String)
}

/** A list of someone else, as it appears in the overview. */
@Serializable
data class ApiListSummary(
    val id: String,
    val name: String,
    val game: TcgGame,
    val type: CardListType,
    val owner: String,
    val cards: Int,
    @SerialName("public") val isPublic: Boolean = false
)

/** Lists of other people: those the user follows, and private ones shared with them they don't follow yet. */
@Serializable
data class OthersLists(val following: List<ApiListSummary>, val shared: List<ApiListSummary>)

@Serializable
data class ApiList(
    val id: String,
    val name: String,
    val game: TcgGame,
    val type: CardListType,
    val owner: String,
    val mine: Boolean,
    val following: Boolean
)

@Serializable
data class ApiListEntry(
    val entryKey: String,
    val foil: Boolean,
    val cardName: String,
    val quantity: Int,
    val imageUrl: String? = null,
    /** Null for any version of the card, and for a printing whose details are missing. */
    val card: ApiCard? = null,
    val cardId: String? = null,
    val price: CardPrice? = null
)

@Serializable
data class OpenedList(val list: ApiList, val entries: List<ApiListEntry>)

@Serializable
private data class People(val people: List<String>)

/** A card printing found by name, with the set it belongs to. */
@Serializable
data class ApiPrinting(val card: ApiCard, val setName: String, val setCode: String, val releaseDate: String)

/** A line of text on a photo of a card: its left edge, vertical middle and height. */
@Serializable
data class ApiTextLine(val text: String, val x: Float, val y: Float, val height: Float)

@Serializable
private data class ScanRequest(val game: TcgGame, val lines: List<ApiTextLine>)

@Serializable
private data class Scanned(val printing: ApiPrinting? = null, val rarities: List<ApiPrinting> = emptyList())

/** A scanned card, with the [rarities] it can be when its code does not tell. */
data class ScannedCard(val printing: ApiPrinting, val rarities: List<ApiPrinting>)

@Serializable
private data class EnglishRequest(val lines: List<ApiTextLine>)

@Serializable
private data class InEnglish(val card: EnglishCard? = null)

/** The English version of a card, with a picture large enough to read. */
@Serializable
data class EnglishCard(val name: String, val imageUrl: String)

@Serializable
private data class CardFile(val game: TcgGame, val text: String)

@Serializable
data class CardInFile(
    val card: ApiCard,
    /** Foil ones included. */
    val quantity: Int,
    val foilQuantity: Int = 0,
    /** Those of its copies that are not near mint and English. */
    val kinds: List<CopyGroup> = emptyList()
)

/** The cards in a file, and its lines that do not say which version of which card they mean. */
@Serializable
data class CardsInFile(val cards: List<CardInFile>, val unknown: List<String>)

/** What a card costs on Cardmarket in euros; [from] when that is the cheapest of several versions. */
@Serializable
data class CardPrice(val amount: Double, val from: Boolean)

/** A card to know the price of: a printing, or any version of it when [cardId] is null. */
@Serializable
data class PriceRequest(val cardId: String?, val name: String, val foil: Boolean)

@Serializable
private data class PricesRequest(val game: TcgGame, val cards: List<PriceRequest>)

@Serializable
private data class PricesResponse(val prices: List<CardPrice?>)

@Serializable
private data class NewPurchase(val copies: Int, val price: Double)

@Serializable
private data class CopiesResponse(val copies: List<CopyGroup>)

@Serializable
private data class AllCopiesResponse(val copies: Map<String, List<CopyGroup>>)

/** Says of some copies of a card what they are like. */
@Serializable
data class DescribedCopies(val id: String, val kinds: List<CopyGroup>)

@Serializable
private data class DescribedCards(val cards: List<DescribedCopies>)

@Serializable
private data class CopyChange(val foil: Boolean, val condition: CardCondition, val language: CardLanguage, val binderId: String?, val delta: Int)

@Serializable
private data class CopyMove(val from: CopyDetails, val to: CopyDetails, val quantity: Int)

@Serializable
private data class BindersResponse(val binders: List<Binder>)

@Serializable
private data class Added(val added: Int)

@Serializable
private data class UnknownNames(val unknown: List<String>)

@Serializable
private data class DeckCardChange(val section: DeckSection?, val name: String, val delta: Int)

@Serializable
private data class CardResponse(val card: ApiCard)

@Serializable
private data class Unseen(val unseen: Int)

@Serializable
private data class TargetsResponse(val targets: List<PriceTarget>)

/** A page on Cardmarket for a card; see findOnCardmarket in apps/api/src/catalog.ts. */
@Serializable
data class MarketVersion(
    val url: String,
    val setName: String? = null,
    /** The N of Cardmarket's "V.N", when it sells several versions from this set. */
    val number: Int? = null,
    val rarity: String? = null,
    /** The trend price in euros. */
    val price: Double? = null
)

@Serializable
data class MarketCard(val name: String, val searchUrl: String, val versions: List<MarketVersion>)

/** The archetypes with the most top places in tournaments [since] a day: for Yu-Gi-Oh! when the current format began. */
@Serializable
data class MetaRanking(val since: String, /** Top places of all archetypes. */ val total: Int, val archetypes: List<MetaArchetype>)

/** A format of Magic there are tournament decks for. */
@Serializable
data class MagicFormat(val id: String, val name: String)

@Serializable
private data class MagicFormatsResponse(val formats: List<MagicFormat>)

@Serializable
data class MetaArchetype(val name: String, val decks: Int, val imageUrl: String? = null)

@Serializable
data class MetaDeckSummary(
    val id: String,
    val name: String,
    val player: String,
    val tournament: String,
    val placement: String,
    /** How many people played in the tournament. */
    val players: Int? = null,
    /** Such as "4 days ago". */
    val played: String,
    /** The id of its archetype, and what that is called. */
    val archetype: String,
    val archetypeName: String
)

/** The tournament decks that fit some filters, and how often each archetype is among them. */
@Serializable
data class DeckResults(
    /** All that fit, whatever is searched for. */
    val total: Int,
    val archetypes: List<MetaArchetype>,
    /** How many there are to load; [decks] are the first of them. */
    val matching: Int,
    val decks: List<MetaDeckSummary>
)

/** The days a list of forbidden and limited cards applied; [until] is null for the current one. */
@Serializable
data class Banlist(val since: String, val until: String? = null)

@Serializable
private data class BanlistsResponse(val banlists: List<Banlist>)

/** A tournament deck with its cards, and the page it comes from. */
@Serializable
data class MetaDeck(
    val id: String,
    val name: String,
    val player: String,
    val tournament: String,
    val placement: String,
    val players: Int? = null,
    val url: String,
    val cards: List<MetaCard>
)

@Serializable
enum class DeckSection(val label: String) {
    @SerialName("commander") COMMANDER("Commander"),
    @SerialName("main") MAIN("Main deck"),
    @SerialName("extra") EXTRA("Extra deck"),
    @SerialName("side") SIDE("Side deck")
}

@Serializable
data class MetaCard(
    val section: DeckSection,
    val name: String,
    val cardType: String,
    val imageUrl: String? = null,
    val quantity: Int,
    /** One of its printings, if it has any yet. */
    val card: ApiCard? = null
)

@Serializable
data class ApiCard(
    val id: String,
    val setId: String,
    val game: TcgGame,
    val name: String,
    val collectorNumber: String,
    val rarity: String,
    val cardType: String,
    val manaOrStats: String,
    val description: String,
    val imageUrl: String? = null,
    /** Only filled in for cards on a list. */
    val setCode: String? = null,
    val setName: String? = null
) {
    fun toEntity() = TcgCardEntity(
        id, setId, game, name, collectorNumber, rarity, cardType, manaOrStats, description, imageUrl
    )
}

@Serializable
private data class ApiSet(
    val id: String,
    val game: TcgGame,
    val code: String,
    val name: String,
    val releaseDate: String,
    val cardCount: Int,
    val setType: String,
    val iconUrl: String? = null
) {
    fun toEntity() = TcgSetEntity(id, game, code, name, releaseDate, cardCount, setType, iconUrl)
}

@Serializable
private data class ApiPrecon(
    val id: String,
    val game: TcgGame,
    val name: String,
    val category: String,
    val releaseYear: Int,
    val setCode: String,
    val description: String,
    val deckFileName: String? = null
) {
    fun toEntity() = PreconDeckEntity(
        id, game, name, category, releaseYear, setCode, description, deckFileName = deckFileName
    )
}

@Serializable
private data class ApiDeckCard(val card: ApiCard, val quantity: Int)

@Serializable
private data class SetsResponse(val sets: List<ApiSet>)

@Serializable
private data class PreconsResponse(val precons: List<ApiPrecon>)

@Serializable
private data class CardsResponse(val cards: List<ApiCard>)

@Serializable
private data class DeckResponse(val cards: List<ApiDeckCard>)

@Serializable
private data class NamesResponse(val names: List<String>)

@Serializable
private data class FoundCardsResponse(val cards: List<FoundCard>)

/** A card of any version, with one of its pictures. */
@Serializable
data class FoundCard(val name: String, val cardType: String = "", val imageUrl: String? = null)

@Serializable
private data class PrintingsResponse(val printings: List<ApiPrinting>)

/** Talks to the Banishd backend (apps/api): the card catalog, accounts and collection sync. */
class ApiClient(baseUrl: String = BuildConfig.API_BASE_URL) : AccountApi {

    private val base = baseUrl.toHttpUrl()
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        // The first request for a set waits while the server downloads its cards.
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    // --- Catalog ---

    suspend fun fetchSets(): List<TcgSetEntity> =
        get<SetsResponse>("catalog", "sets").sets.map { it.toEntity() }

    suspend fun fetchPrecons(): List<PreconDeckEntity> =
        get<PreconsResponse>("catalog", "precons").precons.map { it.toEntity() }

    suspend fun fetchSetCards(setId: String): List<TcgCardEntity> =
        get<CardsResponse>("catalog", "sets", setId, "cards").cards.map { it.toEntity() }

    /** The cards of a precon with how many copies the deck has of each. */
    suspend fun fetchPreconCards(preconId: String): List<Pair<TcgCardEntity, Int>> =
        get<DeckResponse>("catalog", "precons", preconId, "cards").cards.map { it.card.toEntity() to it.quantity }

    suspend fun searchCardNames(game: TcgGame, query: String): List<String> =
        get<NamesResponse>("catalog", "search") {
            addQueryParameter("game", game.name).addQueryParameter("q", query)
        }.names

    suspend fun searchCards(game: TcgGame, query: String): List<FoundCard> =
        get<FoundCardsResponse>("catalog", "cards") {
            addQueryParameter("game", game.name).addQueryParameter("q", query)
        }.cards

    suspend fun fetchPrintings(game: TcgGame, name: String): List<ApiPrinting> =
        get<PrintingsResponse>("catalog", "printings") {
            addQueryParameter("game", game.name).addQueryParameter("name", name)
        }.printings

    /** The card whose printed code is in this text, or null. */
    suspend fun findCardByCode(game: TcgGame, lines: List<ApiTextLine>): ScannedCard? =
        post<Scanned>("catalog/scan", json.encodeToString(ScanRequest(game, lines)))
            .let { found -> found.printing?.let { ScannedCard(it, found.rarities) } }

    /** The English version of the Yu-Gi-Oh! card, in any language, with this text, or null. */
    suspend fun findEnglishCard(lines: List<ApiTextLine>): EnglishCard? =
        post<InEnglish>("catalog/scan/english", json.encodeToString(EnglishRequest(lines))).card

    /** Reads the text of a file with cards, of this app or another. */
    suspend fun readCardFile(game: TcgGame, text: String): CardsInFile =
        post("catalog/import", json.encodeToString(CardFile(game, text)))

    /** The prices of up to 500 [cards] in the same order, null where unknown. */
    suspend fun fetchPrices(game: TcgGame, cards: List<PriceRequest>): List<CardPrice?> =
        post<PricesResponse>("catalog/prices", json.encodeToString(PricesRequest(game, cards))).prices

    /** Where Cardmarket sells this card: only the [exact] rarity, or any that it has in its set. */
    suspend fun findOnCardmarket(cardId: String, exact: Boolean): MarketCard = get("catalog", "cardmarket") {
        addQueryParameter("cardId", cardId)
        if (exact) addQueryParameter("exact", "1") else this
    }

    /** The decks that do best in tournaments: of a [format] of Magic, or without one of Yu-Gi-Oh!. */
    suspend fun fetchMetaRanking(format: String? = null): MetaRanking =
        get("catalog", "meta") { format?.let { addQueryParameter("format", it) } ?: this }

    suspend fun fetchMagicFormats(): List<MagicFormat> = get<MagicFormatsResponse>("catalog", "meta", "formats").formats

    suspend fun fetchBanlists(): List<Banlist> = get<BanlistsResponse>("catalog", "meta", "banlists").banlists

    /** Tournament decks from [offset] on: of a [format] of Magic, or without one of Yu-Gi-Oh!, and of one [archetype] or all. */
    suspend fun fetchDeckResults(format: String?, archetype: String?, query: String, filters: DeckFilters, offset: Int = 0): DeckResults =
        get("catalog", "meta", "results") {
            val wanted = mapOf(
                "format" to format,
                "archetype" to archetype,
                "q" to query.ifBlank { null },
                "top" to filters.top?.toString(),
                "days" to filters.days?.toString(),
                "banlist" to filters.banlist,
                "sort" to filters.sort.key,
                "offset" to "$offset"
            )
            wanted.forEach { (name, value) -> value?.let { addQueryParameter(name, it) } }
            this
        }

    suspend fun fetchMetaDeck(id: String): MetaDeck = get("catalog", "meta", "decks", id)

    // --- Account ---

    override suspend fun me(token: String): ApiUser = get("me", token = token)

    override suspend fun sync(token: String, request: SyncRequest): SyncResponse =
        post("me/sync", json.encodeToString(request), token)

    // The web app does this: only its server may delete accounts at Clerk.
    override suspend fun deleteAccount(token: String) {
        execute(Request.Builder().url("$WEB_APP/app/account").delete(), token)
    }

    /** The value of the collection now and in the last [days], or since it was first recorded, with the [top] cards or all. */
    suspend fun fetchPortfolio(token: String, game: TcgGame, days: Int?, top: Int?): Portfolio =
        get("me", "portfolio", token = token) {
            addQueryParameter("game", game.name).apply {
                if (days != null) addQueryParameter("days", "$days")
                if (top != null) addQueryParameter("top", "$top")
            }
        }

    /** What a card costs and cost before. */
    suspend fun fetchCardPrices(token: String, cardId: String): CardPriceHistory = get("me", "cards", cardId, "prices", token = token)

    suspend fun fetchPurchases(token: String, cardId: String): CardPurchases = get("me", "cards", cardId, "purchases", token = token)

    /** [price] is that of one copy. */
    suspend fun addPurchase(token: String, cardId: String, copies: Int, price: Double) {
        send<JsonElement>("POST", "me/cards/$cardId/purchases", json.encodeToString(NewPurchase(copies, price)), token)
    }

    suspend fun removePurchase(token: String, id: Int) {
        send<JsonElement>("DELETE", "me/purchases/$id", null, token)
    }

    suspend fun fetchAlerts(token: String): PriceAlerts = get("me", "alerts", token = token)

    suspend fun setAlerts(token: String, percentages: AlertPercentages) {
        send<JsonElement>("PUT", "me/alerts", json.encodeToString(percentages), token)
    }

    /** What to notify of since the answer with [cursor]; nothing yet without one. */
    suspend fun news(token: String, cursor: String?): News =
        get("me", "news", token = token) { if (cursor == null) this else addQueryParameter("cursor", cursor) }

    // --- Copies and binders ---

    suspend fun fetchCard(token: String, cardId: String): ApiCard = get<CardResponse>("me", "cards", cardId, token = token).card

    suspend fun fetchCopies(token: String, cardId: String): List<CopyGroup> =
        get<CopiesResponse>("me", "cards", cardId, "copies", token = token).copies

    /** All copies of the cards that have some out of the ordinary, by card id. */
    suspend fun fetchUnusualCopies(token: String): Map<String, List<CopyGroup>> = get<AllCopiesResponse>("me", "copies", token = token).copies

    /** Says which of the copies that were counted on this device are out of the ordinary. */
    suspend fun describeCopies(token: String, cards: List<DescribedCopies>) {
        send<JsonElement>("POST", "me/copies", json.encodeToString(DescribedCards(cards)), token)
    }

    /** Adds copies, or takes some away. */
    suspend fun changeCopies(token: String, cardId: String, copies: CopyDetails, delta: Int) {
        val change = CopyChange(copies.foil, copies.condition, copies.language, copies.binderId, delta)
        send<JsonElement>("POST", "me/cards/$cardId/copies", json.encodeToString(change), token)
    }

    /** Turns copies of one kind into another. */
    suspend fun moveCopies(token: String, cardId: String, from: CopyDetails, to: CopyDetails, quantity: Int) {
        send<JsonElement>("POST", "me/cards/$cardId/copies/move", json.encodeToString(CopyMove(from, to, quantity)), token)
    }

    suspend fun editMany(token: String, cardIds: List<String>, action: BulkAction) {
        val body = buildJsonObject {
            putJsonArray("cardIds") { cardIds.forEach { add(it) } }
            putJsonObject("action") {
                when (action) {
                    BulkAction.Remove -> put("type", "remove")
                    BulkAction.AddOne -> {
                        put("type", "add")
                        put("copies", 1)
                    }
                    is BulkAction.SetCondition -> {
                        put("type", "condition")
                        put("condition", action.condition.name)
                    }
                    is BulkAction.SetLanguage -> {
                        put("type", "language")
                        put("language", action.language.name)
                    }
                    is BulkAction.PutInto -> {
                        put("type", "binder")
                        put("binderId", action.binderId)
                    }
                }
            }
        }
        send<JsonElement>("POST", "me/collection/bulk", body.toString(), token)
    }

    /** Takes the last change of many cards back. */
    suspend fun undoEditMany(token: String) {
        send<JsonElement>("POST", "me/collection/bulk/undo", "{}", token)
    }

    suspend fun fetchBinders(token: String, game: TcgGame): List<Binder> =
        get<BindersResponse>("me", "binders", token = token) { addQueryParameter("game", game.name) }.binders

    suspend fun addBinder(token: String, id: String, name: String, kind: BinderKind) {
        send<JsonElement>("POST", "me/binders", json.encodeToString(mapOf("id" to id, "name" to name, "kind" to kind.name)), token)
    }

    suspend fun changeBinder(token: String, id: String, name: String, kind: BinderKind) {
        send<JsonElement>("PATCH", "me/binders/$id", json.encodeToString(mapOf("name" to name, "kind" to kind.name)), token)
    }

    /** Its cards stay in the collection. */
    suspend fun deleteBinder(token: String, id: String) {
        send<JsonElement>("DELETE", "me/binders/$id", null, token)
    }

    /** Puts what is missing of a set on a want list, which is made if there is none with this id. Returns how many cards that were. */
    suspend fun wantMissing(token: String, setId: String, listId: String, unique: Boolean): Int {
        val body = buildJsonObject {
            put("listId", listId)
            put("unique", unique)
        }
        return send<Added>("POST", "me/sets/$setId/missing", body.toString(), token).added
    }

    // --- Decks that users build ---

    suspend fun fetchDecks(token: String, game: TcgGame): DeckOverview =
        get("me", "built-decks", token = token) { addQueryParameter("game", game.name) }

    suspend fun fetchDeck(token: String, id: String): BuiltDeck = get("me", "built-decks", id, token = token)

    /** Makes a deck, with the cards of a decklist or of another deck. Returns the names in the list that no card has. */
    suspend fun addDeck(token: String, id: String, game: TcgGame, settings: DeckSettings, text: String? = null, copyOf: String? = null): List<String> {
        val deck = NewDeck(id, game, settings.name, settings.format, settings.isPublic, text, copyOf)
        return send<UnknownNames>("POST", "me/built-decks", json.encodeToString(deck), token).unknown
    }

    suspend fun changeDeck(token: String, id: String, settings: DeckSettings) {
        send<JsonElement>("PATCH", "me/built-decks/$id", json.encodeToString(settings), token)
    }

    suspend fun deleteDeck(token: String, id: String) {
        send<JsonElement>("DELETE", "me/built-decks/$id", null, token)
    }

    /** Without a [section], a card goes to the main or extra deck, whichever it belongs in. */
    suspend fun changeDeckCard(token: String, deckId: String, section: DeckSection?, name: String, delta: Int) {
        send<JsonElement>("POST", "me/built-decks/$deckId/cards", json.encodeToString(DeckCardChange(section, name, delta)), token)
    }

    // --- Trades and sales ---

    suspend fun fetchTrades(token: String, game: TcgGame): RecordedTrades =
        get("me", "trades", token = token) { addQueryParameter("game", game.name) }

    /** Changes the collection too. */
    suspend fun recordTrade(token: String, trade: NewTrade) {
        send<JsonElement>("POST", "me/trades", json.encodeToString(trade), token)
    }

    /** With [undo], the cards go back too. */
    suspend fun deleteTrade(token: String, id: Int, undo: Boolean) {
        val url = base.newBuilder().addPathSegments("v1/me/trades/$id").addQueryParameter("undo", "$undo").build()
        execute(Request.Builder().url(url).delete(), token)
    }

    // --- Notifications, target prices and the public page ---

    suspend fun fetchNotifications(token: String): List<StoredNotification> =
        get<StoredNotifications>("me", "notifications", token = token).notifications

    suspend fun countUnseen(token: String): Int = get<Unseen>("me", "notifications", "unseen", token = token).unseen

    /** The user has seen all up to the one with the id [last]. */
    suspend fun markSeen(token: String, last: Int) {
        send<JsonElement>("PUT", "me/notifications/seen", json.encodeToString(mapOf("last" to last)), token)
    }

    suspend fun clearNotifications(token: String) {
        send<JsonElement>("DELETE", "me/notifications", null, token)
    }

    suspend fun fetchTargets(token: String, game: TcgGame): List<PriceTarget> =
        get<TargetsResponse>("me", "targets", token = token) { addQueryParameter("game", game.name) }.targets

    suspend fun addTarget(token: String, target: NewPriceTarget) {
        send<JsonElement>("POST", "me/targets", json.encodeToString(target), token)
    }

    suspend fun removeTarget(token: String, id: Int) {
        send<JsonElement>("DELETE", "me/targets/$id", null, token)
    }

    suspend fun fetchPublicPage(token: String): PublicPage = get("me", "profile", token = token)

    suspend fun setPublicPage(token: String, page: PublicPage) {
        send<JsonElement>("PUT", "me/profile", json.encodeToString(page), token)
    }

    // --- Lists ---

    /** Any list by id. Fails with 403 if it is private and 404 if it does not exist. */
    suspend fun openList(token: String?, id: String): OpenedList = get("lists", id, token = token)

    suspend fun othersLists(token: String): OthersLists =
        get("me", "lists", token = token) { addQueryParameter("game", TcgGame.YUGIOH.name) } // for the own ones

    suspend fun follow(token: String, listId: String) {
        send<JsonElement>("PUT", "me/following/$listId", "", token)
    }

    suspend fun unfollow(token: String, listId: String) {
        send<JsonElement>("DELETE", "me/following/$listId", null, token)
    }

    /** The usernames a list of the user is shared with. */
    suspend fun sharedWith(token: String, listId: String): List<String> =
        get<People>("me", "lists", listId, "people", token = token).people

    suspend fun shareWith(token: String, listId: String, people: List<String>) {
        send<JsonElement>("PUT", "me/lists/$listId/people", json.encodeToString(People(people)), token)
    }

    /** Other users whose name contains [query]; only a full name if that is under three letters. */
    suspend fun findPeople(token: String, query: String): List<String> =
        get<People>("me", "people", token = token) { addQueryParameter("q", query) }.people

    // --- Friends, by username ---

    suspend fun friends(token: String): Friends = get("me", "friends", token = token)

    /** Asks [name] to be a friend, or accepts their request. */
    suspend fun addFriend(token: String, name: String) {
        send<JsonElement>("PUT", "me/friends/$name", "", token)
    }

    /** Ends a friendship, declines a request or takes one back. */
    suspend fun removeFriend(token: String, name: String) {
        send<JsonElement>("DELETE", "me/friends/$name", null, token)
    }

    /** From then on neither can write to, ask or find the other. */
    suspend fun block(token: String, name: String) {
        send<JsonElement>("PUT", "me/blocked/$name", "", token)
    }

    suspend fun unblock(token: String, name: String) {
        send<JsonElement>("DELETE", "me/blocked/$name", null, token)
    }

    /** Tells us about [name], with the last messages they wrote to the user. */
    suspend fun report(token: String, name: String, reason: String) {
        send<JsonElement>("POST", "me/reports", json.encodeToString(mapOf("name" to name, "reason" to reason)), token)
    }

    suspend fun friend(token: String, name: String): Friend = get("me", "friends", name, token = token)

    suspend fun trade(token: String, name: String, game: TcgGame): Trade =
        get("me", "friends", name, "trade", token = token) { addQueryParameter("game", game.name) }

    // --- Messages ---

    /** The latest messages with a friend, or those before the one with the id [before]. */
    suspend fun messages(token: String, name: String, before: Int? = null): Messages =
        get("me", "friends", name, "messages", token = token) { if (before == null) this else addQueryParameter("before", "$before") }

    suspend fun sendMessage(token: String, name: String, text: String): Message =
        send("POST", "me/friends/$name/messages", json.encodeToString(mapOf("text" to text)), token)

    suspend fun deleteMessage(token: String, id: Int) {
        send<JsonElement>("DELETE", "me/messages/$id", null, token)
    }

    /** The user has seen what [name] wrote, up to the message with the id [last]. */
    suspend fun markRead(token: String, name: String, last: Int) {
        send<JsonElement>("PUT", "me/friends/$name/read", json.encodeToString(mapOf("last" to last)), token)
    }

    // --- HTTP ---

    private suspend inline fun <reified T> get(
        vararg path: String,
        token: String? = null,
        query: HttpUrl.Builder.() -> HttpUrl.Builder = { this }
    ): T {
        val url = base.newBuilder().addPathSegment("v1")
        path.forEach { url.addPathSegment(it) } // ids contain ':' and must stay one segment
        return json.decodeFromString(execute(Request.Builder().url(url.query().build()), token))
    }

    private suspend inline fun <reified T> post(path: String, body: String, token: String? = null): T =
        send("POST", path, body, token)

    private suspend inline fun <reified T> send(method: String, path: String, body: String?, token: String?): T {
        val request = Request.Builder()
            .url(base.newBuilder().addPathSegments("v1/$path").build())
            .method(method, body?.toRequestBody("application/json".toMediaType()))
        return json.decodeFromString(execute(request, token))
    }

    private suspend fun execute(request: Request.Builder, token: String?): String = withContext(Dispatchers.IO) {
        if (token != null) request.header("Authorization", "Bearer $token")
        val built = request.header("User-Agent", "BanishdAndroid/${BuildConfig.VERSION_NAME}").build()
        client.newCall(built).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val message = runCatching {
                    json.parseToJsonElement(body).jsonObject["error"]?.jsonPrimitive?.contentOrNull
                }.getOrNull()
                throw ApiException(response.code, message ?: "The server had a problem (${response.code}).")
            }
            body
        }
    }

    private companion object {
        val json = Json { ignoreUnknownKeys = true }
    }
}
