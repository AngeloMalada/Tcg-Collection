package com.tcgvault.app.data.remote

import com.tcgvault.app.BuildConfig
import com.tcgvault.app.data.local.entity.PreconDeckEntity
import com.tcgvault.app.data.local.entity.TcgCardEntity
import com.tcgvault.app.data.local.entity.TcgSetEntity
import com.tcgvault.app.data.model.TcgGame
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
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

@Serializable
data class ApiSession(val token: String, val user: ApiUser)

/** One thing the user owns or marked; [data] is null when it was removed. See data/sync/SyncItems.kt. */
@Serializable
data class ApiItem(val kind: String, val key: String, val data: JsonElement?)

@Serializable
data class SyncRequest(val since: Int, val changes: List<ApiItem>)

@Serializable
data class SyncResponse(val rev: Int, val items: List<ApiItem>)

/** The account and sync half of the backend, separate so tests can stand in for it. */
interface AccountApi {
    suspend fun register(username: String, password: String): ApiSession
    suspend fun login(username: String, password: String): ApiSession
    suspend fun logout(token: String)
    suspend fun sync(token: String, request: SyncRequest): SyncResponse
}

/** A card printing found by name, with the set it belongs to. */
@Serializable
data class ApiPrinting(val card: ApiCard, val setName: String, val setCode: String, val releaseDate: String)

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
    val imageUrl: String? = null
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
private data class PrintingsResponse(val printings: List<ApiPrinting>)

@Serializable
private data class Credentials(val username: String, val password: String)

/** Talks to the TCG Collection backend (apps/api): the card catalog, accounts and collection sync. */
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

    suspend fun fetchPrintings(game: TcgGame, name: String): List<ApiPrinting> =
        get<PrintingsResponse>("catalog", "printings") {
            addQueryParameter("game", game.name).addQueryParameter("name", name)
        }.printings

    // --- Account ---

    override suspend fun register(username: String, password: String): ApiSession =
        post("auth/register", json.encodeToString(Credentials(username, password)))

    override suspend fun login(username: String, password: String): ApiSession =
        post("auth/login", json.encodeToString(Credentials(username, password)))

    override suspend fun logout(token: String) {
        post<JsonElement>("auth/logout", "", token)
    }

    override suspend fun sync(token: String, request: SyncRequest): SyncResponse =
        post("me/sync", json.encodeToString(request), token)

    // --- HTTP ---

    private suspend inline fun <reified T> get(
        vararg path: String,
        query: HttpUrl.Builder.() -> HttpUrl.Builder = { this }
    ): T {
        val url = base.newBuilder().addPathSegment("v1")
        path.forEach { url.addPathSegment(it) } // ids contain ':' and must stay one segment
        return json.decodeFromString(execute(Request.Builder().url(url.query().build())))
    }

    private suspend inline fun <reified T> post(path: String, body: String, token: String? = null): T {
        val request = Request.Builder()
            .url(base.newBuilder().addPathSegments("v1/$path").build())
            .post(body.toRequestBody("application/json".toMediaType()))
        if (token != null) request.header("Authorization", "Bearer $token")
        return json.decodeFromString(execute(request))
    }

    private suspend fun execute(request: Request.Builder): String = withContext(Dispatchers.IO) {
        val built = request.header("User-Agent", "TcgCollectionAndroid/${BuildConfig.VERSION_NAME}").build()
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
