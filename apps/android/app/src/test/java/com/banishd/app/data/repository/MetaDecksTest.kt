package com.banishd.app.data.repository

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.banishd.app.data.local.TcgDatabase
import com.banishd.app.data.local.entity.CardListEntity
import com.banishd.app.data.local.entity.CollectionEntryEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.DeckFilters
import com.banishd.app.data.model.OwnedMetaDeck
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.model.archetypeName
import com.banishd.app.data.model.magicArchetype
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.DeckSection
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = android.app.Application::class)
class MetaDecksTest {
    private val server = MockWebServer()
    private val api = ApiClient(server.url("/").toString())
    private val database = Room.inMemoryDatabaseBuilder(
        ApplicationProvider.getApplicationContext<Context>(), TcgDatabase::class.java
    ).allowMainThreadQueries().build()
    private val dao = database.tcgDao()
    private val repository = TcgRepository(dao, api)

    @After
    fun tearDown() {
        server.shutdown()
        database.close()
    }

    private suspend fun own(id: String, name: String, quantity: Int) {
        dao.insertCardsIgnore(listOf(TcgCardEntity(id, id.substringBeforeLast(':'), TcgGame.YUGIOH, name, "1", "Common", "", "", "")))
        dao.upsertCollectionEntry(CollectionEntryEntity(id, quantity))
    }

    private suspend fun openDeck(): OwnedMetaDeck {
        server.enqueue(
            MockResponse().setBody(
                """{"id":"toon-7","name":"Toon","player":"Pegasus","tournament":"Regional","placement":"Winner","players":null,
                "played":"4 days ago","url":"https://ygoprodeck.com/deck/toon-7","cards":[
                {"section":"main","name":"Toon World","cardType":"Spell Card","imageUrl":null,"quantity":3,"card":null},
                {"section":"main","name":"Kuriboh","cardType":"Monster","imageUrl":"k.jpg","quantity":1,"card":
                {"id":"ygo:NEW:1","setId":"ygo:NEW","game":"YUGIOH","name":"Kuriboh","collectorNumber":"NEW-1","rarity":"Rare",
                "cardType":"Monster","manaOrStats":"","description":"","imageUrl":"k.jpg"}},
                {"section":"side","name":"Kuriboh","cardType":"Monster","imageUrl":"k.jpg","quantity":2,"card":null}]}"""
            )
        )
        return OwnedMetaDeck(api.fetchMetaDeck("toon-7"), repository.observeOwnedByName(TcgGame.YUGIOH).first())
    }

    @Test
    fun ownedCopiesOfAnyVersionAreHandedOutOverTheDeck() = runBlocking {
        own("ygo:A:1", "Kuriboh", 1)
        own("ygo:B:1", "kuriboh", 1)
        own("ygo:A:2", "Toon World", 5)
        val deck = openDeck()
        assertEquals("/v1/catalog/meta/decks/toon-7", server.takeRequest().path)
        assertEquals(listOf(3, 1, 1), deck.cards.map { it.owned })
        assertEquals(DeckSection.SIDE, deck.cards.last().card.section)
        assertEquals(listOf(6, 5, 1), listOf(deck.total, deck.owned, deck.missing))
    }

    @Test
    fun magicDecksAreOfAFormat() = runBlocking {
        server.enqueue(MockResponse().setBody("""{"formats":[{"id":"EDH","name":"Commander"}]}"""))
        assertEquals(listOf("Commander"), api.fetchMagicFormats().map { it.name })
        assertEquals("/v1/catalog/meta/formats", server.takeRequest().path)
        server.enqueue(MockResponse().setBody("""{"since":"2026-11-25","total":3,"archetypes":[{"name":"Kraum + Tymna","decks":2,"imageUrl":null}]}"""))
        assertEquals(2, api.fetchMetaRanking("EDH").archetypes.single().decks)
        assertEquals("/v1/catalog/meta?format=EDH", server.takeRequest().path)

        val archetype = magicArchetype("EDH", "Kraum + Tymna")
        server.enqueue(MockResponse().setBody("""{"total":0,"archetypes":[],"matching":0,"decks":[]}"""))
        api.fetchDeckResults("EDH", archetype, "", DeckFilters())
        assertEquals("mtg:EDH:Kraum + Tymna", server.takeRequest().requestUrl!!.queryParameter("archetype"))
        assertEquals(listOf("Kraum + Tymna", "Blue-Eyes"), listOf(archetypeName(archetype), archetypeName("Blue-Eyes")))

        server.enqueue(
            MockResponse().setBody(
                """{"id":"mtg:EDH:new:ann","name":"Kraum + Tymna","player":"Ann","tournament":"New","placement":"Winner","players":20,
                "played":"20 December","url":"https://topdeck.gg/bracket/new","cards":[
                {"section":"commander","name":"Kraum","cardType":"Creature","imageUrl":null,"quantity":1,"card":null}]}"""
            )
        )
        val deck = OwnedMetaDeck(api.fetchMetaDeck("mtg:EDH:new:ann"), mapOf("kraum" to 1))
        assertEquals(TcgGame.MTG, deck.game)
        assertEquals(DeckSection.COMMANDER, deck.cards.single().card.section)
        assertEquals(0, deck.missing)
    }

    @Test
    fun aListIsMadeFromTheWholeDeckOrFromWhatIsMissing() = runBlocking {
        own("ygo:A:1", "Kuriboh", 1)
        own("ygo:A:2", "Toon World", 3)
        val deck = openDeck()
        suspend fun create(id: String, missingOnly: Boolean): List<Pair<String, Int>> {
            val list = CardListEntity(id, "Toon", TcgGame.YUGIOH, CardListType.WANT, missingOnly = missingOnly)
            repository.createList(list, deck.forList(), deck.deck.cards.mapNotNull { it.card?.toEntity() })
            val items = repository.observeListItems(id).first()
            assertEquals(listOf(true), items.map { it.card == null && !it.foil }.distinct())
            assertEquals("k.jpg", items.first { it.cardName == "Kuriboh" }.imageUrl)
            return items.map { it.cardName to it.listQuantity }
        }
        assertEquals(listOf("Kuriboh" to 3, "Toon World" to 3), create("whole", false))
        assertEquals(listOf("Kuriboh" to 2), create("missing", true))
        val kuriboh = repository.observeListItems("missing").first().single()
        assertEquals("any:YUGIOH:kuriboh", kuriboh.entryKey)

        // It keeps up with the collection, which the list of the whole deck does not.
        suspend fun missing() = repository.observeListItems("missing").first().map { it.cardName to it.listQuantity }
        suspend fun counts() = repository.observeLists(TcgGame.YUGIOH).first().associate { it.list.id to it.cards }
        suspend fun wanted() = dao.observeListedNames(TcgGame.YUGIOH, CardListType.WANT).first().associate { it.name to it.quantity }
        assertEquals(mapOf("whole" to 6, "missing" to 2), counts())
        assertEquals(5, wanted()["Kuriboh"])
        own("ygo:B:1", "Kuriboh", 1)
        assertEquals(listOf("Kuriboh" to 1), missing())
        own("ygo:B:1", "Kuriboh", 2)
        assertEquals(emptyList<Any>(), missing())
        assertEquals(mapOf("whole" to 6, "missing" to 0), counts())
        repository.adjustListItem("missing", kuriboh, 1) // one more than the user has
        assertEquals(listOf("Kuriboh" to 1), missing())
        repository.adjustListItem("missing", kuriboh, -1)
        own("ygo:B:1", "Kuriboh", 1)
        own("ygo:A:2", "Toon World", 1)
        assertEquals(listOf("Kuriboh" to 1, "Toon World" to 2), missing())
    }
}
