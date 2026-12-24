package com.tcgvault.app.ui.viewmodel

import android.app.Application
import android.net.Uri
import androidx.core.net.toUri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tcgvault.app.data.local.TcgDatabase
import com.tcgvault.app.data.local.entity.TcgCardEntity
import com.tcgvault.app.data.model.TcgGame
import com.tcgvault.app.data.remote.ApiClient
import com.tcgvault.app.data.remote.ApiTextLine
import com.tcgvault.app.data.remote.ScanStatus
import com.tcgvault.app.data.repository.CardPrintingOption
import com.tcgvault.app.data.repository.TcgRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** Scans against a real database and a small web server in place of the backend. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class ScanViewModelTest {

    private val context: Application = ApplicationProvider.getApplicationContext()
    private val db = Room.inMemoryDatabaseBuilder(context, TcgDatabase::class.java).allowMainThreadQueries().build()
    private val server = MockWebServer()
    private lateinit var viewModel: ScanViewModel
    private lateinit var repository: TcgRepository

    @Before
    fun start() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server.start()
        repository = TcgRepository(db.tcgDao(), ApiClient(server.url("/").toString()))
        viewModel = ScanViewModel(
            repository,
            reader = { listOf(ApiTextLine("Dark Magician", 1f, 2f, 3f)) },
            photoDir = File(context.cacheDir, "scans")
        )
    }

    @After
    fun stop() {
        server.shutdown()
        db.close()
        Dispatchers.resetMain()
    }

    private fun <T> Flow<T>.await(until: (T) -> Boolean): T = runBlocking { withTimeout(10_000) { first(until) } }

    private fun answer(status: String, printing: String) = server.enqueue(
        MockResponse().setBody("""{"name":"Dark Magician","status":"$status","note":null,"printing":$printing}""")
    )

    @Test
    fun aCertainCardOpensByItselfAndNothingIsKept() {
        answer("ready", """{"card":{"id":"ygo:NEW:1","setId":"ygo:NEW","game":"YUGIOH","name":"Dark Magician",
            "collectorNumber":"NEW-EN001","rarity":"Common","cardType":"Monster","manaOrStats":"","description":"",
            "imageUrl":null},"setName":"Brand New","setCode":"NEW","releaseDate":"2026-12-01"}""")
        val photo = viewModel.newPhotoFile().apply { writeText("jpeg") }
        viewModel.read(TcgGame.YUGIOH, photo.toUri())
        assertEquals("ygo:NEW:1", viewModel.cardToOpen.await { it != null })
        val request = server.takeRequest().body.readUtf8()
        assertTrue(request, request.contains("\"game\":\"YUGIOH\"") && request.contains("\"text\":\"Dark Magician\""))
        assertEquals(null, viewModel.scan.value)
        assertFalse(photo.exists())
    }

    @Test
    fun aFailedScanCanBeTriedAgainAndADoubtfulOneAsksForTheVersion() {
        server.enqueue(MockResponse().setResponseCode(500))
        viewModel.read(TcgGame.YUGIOH, Uri.parse("content://photos/1"))
        viewModel.scan.await { it?.result is ScanResult.Failed }

        answer("version", "null")
        viewModel.retry()
        assertEquals("Dark Magician", viewModel.fix.await { it != null }?.name)
        assertEquals(ScanStatus.VERSION, viewModel.scan.value?.found?.status)
        assertEquals(null, viewModel.cardToOpen.value)

        val card = TcgCardEntity(
            id = "ygo:NEW:2", setId = "ygo:NEW", game = TcgGame.YUGIOH, name = "Dark Magician",
            collectorNumber = "NEW-EN002", rarity = "", cardType = "", manaOrStats = "", description = "", imageUrl = null
        )
        viewModel.pickPrinting(CardPrintingOption(card, "Brand New", "NEW", ownedQuantity = 0))
        assertEquals("ygo:NEW:2", viewModel.cardToOpen.value)
        assertEquals(null, viewModel.fix.value)
        assertEquals(null, viewModel.scan.value)
    }

    @Test
    fun aNewPhotoTakesThePlaceOfTheLast() {
        server.enqueue(MockResponse().setResponseCode(500))
        server.enqueue(MockResponse().setResponseCode(500))
        val photo = viewModel.newPhotoFile().apply { writeText("jpeg") }
        viewModel.read(TcgGame.YUGIOH, photo.toUri())
        viewModel.read(TcgGame.MTG, Uri.parse("content://photos/2"))
        assertFalse(photo.exists())
        assertEquals(TcgGame.MTG, viewModel.scan.await { it?.result is ScanResult.Failed }?.game)
        viewModel.discard()
        assertEquals(null, viewModel.scan.value)
    }

    @Test
    fun cardmarketOpensAtOnceUnlessThereAreSeveralVersions() {
        fun found(vararg versions: String) = MockResponse()
            .setBody("""{"name":"Dark Magician","searchUrl":"https://search","versions":[${versions.joinToString()}]}""")
        val rare = """{"url":"https://1","setName":"Set","number":1,"rarity":"Rare","price":0.1}"""
        val unknown = """{"url":"https://2","setName":null,"number":null,"rarity":null,"price":null}"""
        val market = CardmarketViewModel(repository)
        fun find(response: MockResponse): MarketState? {
            server.enqueue(response)
            market.find("ygo:SET:1")
            return market.state.await { it != MarketState.Finding }
        }
        assertEquals(MarketState.Open("https://2"), find(found(unknown)))
        assertEquals(MarketState.Open("https://search"), find(found()))
        val choose = find(found(rare, unknown)) as MarketState.Choose
        assertEquals(listOf("Rare", null), choose.card.versions.map { it.rarity })
        assertEquals(MarketState.Failed, find(MockResponse().setResponseCode(500)))
        assertTrue(server.takeRequest().path!!.endsWith("/v1/catalog/cardmarket?cardId=ygo%3ASET%3A1"))
    }
}
