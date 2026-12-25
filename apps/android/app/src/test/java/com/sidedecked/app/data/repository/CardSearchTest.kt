package com.sidedecked.app.data.repository

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.sidedecked.app.data.local.TcgDatabase
import com.sidedecked.app.data.local.entity.TcgCardEntity
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiClient
import com.sidedecked.app.data.remote.FoundCard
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
class CardSearchTest {
    private val server = MockWebServer()
    private val database = Room.inMemoryDatabaseBuilder(
        ApplicationProvider.getApplicationContext<Context>(), TcgDatabase::class.java
    ).allowMainThreadQueries().build()
    private val dao = database.tcgDao()
    private val repository = TcgRepository(dao, ApiClient(server.url("/").toString()))

    @After
    fun tearDown() {
        server.shutdown()
        database.close()
    }

    private fun card(id: String, name: String, image: String?) =
        TcgCardEntity(id, id.substringBeforeLast(':'), TcgGame.YUGIOH, name, "1", "Common", "Monster", "", "", image)

    @Test
    fun theServerSearchesEveryCard() = runBlocking {
        server.enqueue(MockResponse().setBody("""{"cards":[{"name":"Kuriboh","cardType":"Monster","imageUrl":null}]}"""))
        assertEquals(
            CardSearch("kuri", listOf(FoundCard("Kuriboh", "Monster"))),
            repository.searchCards(TcgGame.YUGIOH, " kuri ")
        )
        assertEquals("/v1/catalog/cards?game=YUGIOH&q=kuri", server.takeRequest().path)
    }

    @Test
    fun withoutTheServerCardsOnTheDeviceAreFoundOnce() = runBlocking {
        dao.insertCardsIgnore(
            listOf(card("ygo:A:1", "Kuriboh", null), card("ygo:B:1", "Kuriboh", "k.jpg"), card("ygo:A:2", "Toon World", null))
        )
        server.enqueue(MockResponse().setResponseCode(500).setBody("{}"))
        assertEquals(
            CardSearch("kuribo", listOf(FoundCard("Kuriboh", "Monster", "k.jpg")), offline = true),
            repository.searchCards(TcgGame.YUGIOH, "kuribo")
        )
    }
}
