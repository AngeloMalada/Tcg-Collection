package com.sidedecked.app.ui.viewmodel

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Rect
import android.net.Uri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.sidedecked.app.data.local.TcgDatabase
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiClient
import com.sidedecked.app.data.remote.ApiTextLine
import com.sidedecked.app.data.repository.TcgRepository
import com.sidedecked.app.data.scan.CardTextReader
import com.sidedecked.app.ui.screens.pictureInFrame
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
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
    private val main = UnconfinedTestDispatcher()
    private var text = "NEW-EN001"
    private val picture = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)

    @Before
    fun start() {
        Dispatchers.setMain(main)
        server.start()
        repository = TcgRepository(db.tcgDao(), ApiClient(server.url("/").toString()))
        viewModel = scanner(ScanPurpose.PRICE)
    }

    private fun scanner(purpose: ScanPurpose) = ScanViewModel(
        repository,
        reader = object : CardTextReader {
            override suspend fun read(picture: Bitmap) = listOf(ApiTextLine(text, 1f, 2f, 3f))
            override suspend fun read(photo: Uri) = listOf(ApiTextLine(text, 1f, 2f, 3f))
        },
        purpose
    )

    @After
    fun stop() {
        server.shutdown()
        db.close()
        Dispatchers.resetMain()
    }

    private fun <T> Flow<T>.await(until: (T) -> Boolean): T = runBlocking { withTimeout(10_000) { first(until) } }

    private fun answer(cardId: String?) {
        val printing = cardId?.let {
            """{"card":{"id":"$it","setId":"ygo:NEW","game":"YUGIOH","name":"Dark Magician","collectorNumber":"NEW-EN001",
                "rarity":"","cardType":"","manaOrStats":"","description":"","imageUrl":null},
                "setName":"Brand New","setCode":"NEW","releaseDate":""}"""
        }
        server.enqueue(MockResponse().setBody("""{"name":"","status":"ready","note":null,"printing":$printing}"""))
    }

    private fun look() {
        viewModel.look(TcgGame.YUGIOH, picture)
        runBlocking { withTimeout(10_000) { while (viewModel.state.value.isLooking && !viewModel.wantsPicture) delay(5) } }
    }

    @Test
    fun aCodeOpensItsCardOnceItWasReadTwice() {
        viewModel.look(TcgGame.YUGIOH, picture) // not started: nothing happens
        viewModel.start()
        listOf("ygo:NEW:7", null, "ygo:NEW:1").forEach { // a misread digit, a blurred picture
            answer(it)
            look()
            assertEquals(null, viewModel.cardToOpen.value)
        }
        answer("ygo:NEW:1")
        look()
        assertEquals("ygo:NEW:1", viewModel.cardToOpen.value)
        assertFalse(viewModel.wantsPicture) // the card may still be in view
        val request = server.takeRequest().body.readUtf8()
        assertTrue(request, request.contains("\"game\":\"YUGIOH\"") && request.contains("\"text\":\"NEW-EN001\""))
        assertEquals(4, server.requestCount)
    }

    @Test
    fun lookingEndsAfterAWhileAndTextWithoutNumbersIsNotSent() {
        text = "Dark Magician"
        viewModel.start()
        look()
        main.scheduler.advanceTimeBy(20_000)
        assertTrue(viewModel.state.value.isLooking)
        main.scheduler.advanceTimeBy(5_001)
        assertTrue(viewModel.state.value.message!!.startsWith("No code found"))
        assertEquals(0, server.requestCount)
    }

    @Test
    fun aPhotoIsReadOnce() {
        answer("ygo:NEW:1")
        viewModel.read(TcgGame.YUGIOH, Uri.parse("content://photos/1"))
        assertEquals("ygo:NEW:1", viewModel.cardToOpen.await { it != null })
        answer(null)
        viewModel.read(TcgGame.YUGIOH, Uri.parse("content://photos/2"))
        assertEquals("No card code found on this photo.", viewModel.state.await { it.message?.startsWith("No") == true }.message)
        server.enqueue(MockResponse().setResponseCode(500))
        viewModel.read(TcgGame.YUGIOH, Uri.parse("content://photos/3"))
        viewModel.state.await { it.message?.startsWith("Could not reach") == true }
    }

    @Test
    fun scanningToAddPutsEachCardInTheCollectionOnce() {
        viewModel = scanner(ScanPurpose.ADD)
        fun scan(vararg ids: String) = ids.forEach {
            answer(it)
            look()
        }
        fun added(vararg counts: Pair<String, Int>) = assertEquals(
            counts.toList(),
            viewModel.addedCards.await { all -> all.map { it.card.id to it.ownedQuantity } == counts.toList() }
                .map { it.card.id to it.ownedQuantity }
        )
        viewModel.start()
        scan("ygo:NEW:1", "ygo:NEW:1", "ygo:NEW:1", "ygo:NEW:1") // stays in view
        added("ygo:NEW:1" to 1)
        assertTrue(viewModel.state.value.isLooking)
        assertTrue(viewModel.state.value.message!!.startsWith("Added Dark Magician."))
        scan("ygo:NEW:2", "ygo:NEW:2")
        added("ygo:NEW:2" to 1, "ygo:NEW:1" to 1)
        scan("ygo:NEW:1", "ygo:NEW:1") // another copy
        added("ygo:NEW:1" to 2, "ygo:NEW:2" to 1)
        viewModel.adjust("ygo:NEW:2", -1)
        added("ygo:NEW:1" to 2, "ygo:NEW:2" to 0)
        assertEquals(null, viewModel.cardToOpen.value)
        main.scheduler.advanceTimeBy(25_001)
        assertFalse(viewModel.state.value.isLooking)
        assertEquals(null, viewModel.state.value.message)
    }

    @Test
    fun aCodeOfSeveralRaritiesAsksWhichOneToAdd() {
        fun printing(id: String, rarity: String) =
            """{"card":{"id":"$id","setId":"ygo:NEW","game":"YUGIOH","name":"Fallen","collectorNumber":"NEW-EN001",
                "rarity":"$rarity","cardType":"","manaOrStats":"","description":"","imageUrl":null},
                "setName":"Brand New","setCode":"NEW","releaseDate":""}"""
        fun scan() = repeat(2) {
            val both = listOf(printing("ygo:NEW:1", "Starlight Rare"), printing("ygo:NEW:1-secret-rare", "Secret Rare"))
            server.enqueue(MockResponse().setBody("""{"printing":${both[0]},"rarities":$both}"""))
            look()
        }
        viewModel = scanner(ScanPurpose.ADD)
        viewModel.start()
        scan()
        val rarities = viewModel.state.value.rarities
        assertEquals(listOf("Starlight Rare", "Secret Rare"), rarities.map { it.card.rarity })
        assertFalse(viewModel.wantsPicture) // until there is an answer
        viewModel.choose(rarities[1])
        assertEquals(listOf("ygo:NEW:1-secret-rare" to 1), viewModel.addedCards.await { it.isNotEmpty() }.map { it.card.id to it.ownedQuantity })
        viewModel.state.await { it.isLooking }
        scan() // still in view
        assertTrue(viewModel.state.value.rarities.isEmpty())
        viewModel.choose(null)
        assertEquals(listOf("ygo:NEW:1-secret-rare"), viewModel.state.value.added)
    }

    @Test
    fun aForeignCardIsShownInEnglishOnceItWasReadTwice() {
        text = "89631139"
        viewModel = scanner(ScanPurpose.ENGLISH)
        viewModel.start()
        repeat(2) {
            assertEquals(null, viewModel.state.value.english)
            server.enqueue(MockResponse().setBody("""{"card":{"name":"Blue-Eyes White Dragon","imageUrl":"https://img/1.jpg"}}"""))
            look()
        }
        assertEquals("Blue-Eyes White Dragon", viewModel.state.value.english?.name)
        viewModel.stop() // the camera leaves the screen
        assertEquals("https://img/1.jpg", viewModel.state.value.english?.imageUrl)
        assertEquals("/v1/catalog/scan/english", server.takeRequest().path)
        viewModel.start()
        assertEquals(null, viewModel.state.value.english)
        assertEquals(null, viewModel.cardToOpen.value)
    }

    @Test
    fun onlyWhatIsInsideTheFrameIsRead() {
        // Taken sideways, as phone cameras do; the screen shows the middle square.
        val frame = pictureInFrame(Bitmap.createBitmap(1920, 1440, Bitmap.Config.ARGB_8888), Rect(240, 0, 1680, 1440), 90)
        assertEquals(1267 to 489, frame.width to frame.height)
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
        assertTrue(server.takeRequest().path!!.endsWith("/v1/catalog/cardmarket?cardId=ygo%3ASET%3A1&exact=1"))
    }
}
