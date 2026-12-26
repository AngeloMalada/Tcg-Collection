package com.banishd.app.data.sync

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.banishd.app.data.local.TcgDatabase
import com.banishd.app.data.local.entity.CardListEntity
import com.banishd.app.data.local.entity.CollectionEntryEntity
import com.banishd.app.data.local.entity.ListCardEntity
import com.banishd.app.data.local.entity.PreconDeckEntity
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.entity.TcgSetEntity
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.AccountApi
import com.banishd.app.data.remote.ApiClient
import com.banishd.app.data.remote.ApiException
import com.banishd.app.data.remote.ApiItem
import com.banishd.app.data.remote.ApiUser
import com.banishd.app.data.remote.Session
import com.banishd.app.data.remote.SyncRequest
import com.banishd.app.data.remote.SyncResponse
import com.banishd.app.data.repository.TcgRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException

/** Runs devices with real databases against an in-memory stand-in for the backend. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = android.app.Application::class)
class SyncManagerTest {

    private class FakeServer : AccountApi {
        private class Stored(val item: ApiItem, val rev: Int)

        private val items = LinkedHashMap<Pair<String, String>, Stored>()
        private var rev = 0
        var offline = false
        var sessionEnded = false

        /** Stores the next changes, but the device never hears of it. */
        var losesAnswer = false
        private val batches = mutableSetOf<String>()
        val renamed = mutableMapOf<String, String>()

        /** Runs while a sync request is under way, after the device has collected its changes. */
        var duringSync: suspend () -> Unit = {}

        override suspend fun deleteAccount(token: String) {
            if (offline) throw IOException("no route to host")
            items.clear()
        }

        fun data(kind: String, key: String) = items[kind to key]?.item?.data

        override suspend fun me(token: String) = ApiUser("id-$token", renamed[token] ?: token)

        override suspend fun sync(token: String, request: SyncRequest): SyncResponse {
            if (offline) throw IOException("no route to host")
            if (sessionEnded) throw ApiException(401, "Please sign in.")
            duringSync().also { duringSync = {} }
            val known = mutableSetOf<Pair<String, String>>()
            if (request.changes.isNotEmpty() && request.batch.let { it == null || batches.add(it) }) {
                rev++
                for (change in request.changes) {
                    val kind = SyncKind.of(change.kind)!!
                    fun canonical(data: JsonElement?) = SyncItems.canonical(kind, change.copy(data = data.takeUnless { it is JsonNull }))
                    val sent = canonical(change.data)
                    val stored =
                        if (change.base == null) sent
                        else SyncItems.rebase(kind, canonical(data(change.kind, change.key)), canonical(change.base), sent)
                    if (stored == sent) known += change.kind to change.key
                    // Postgres does not keep the order of object keys, so neither does this.
                    val data = stored?.let { text ->
                        JsonObject(Json.parseToJsonElement(text).jsonObject.entries.reversed().associate { e -> e.key to e.value })
                    }
                    items[change.kind to change.key] = Stored(ApiItem(change.kind, change.key, data), rev)
                }
            }
            if (losesAnswer) {
                losesAnswer = false
                throw IOException("connection reset")
            }
            val news = items.filter { (key, stored) ->
                stored.rev > request.since && key !in known && (request.since > 0 || stored.item.data != null)
            }
            return SyncResponse(rev, news.values.map { it.item })
        }
    }

    /** Whoever signed in is their own token here. */
    private class FakeSession : Session {
        var username: String? = null
        var offline = false
        override val isActive get() = username != null
        override suspend fun token(fresh: Boolean) = if (offline) throw IOException("no route to host") else username
        override suspend fun end() {
            username = null
        }
    }

    private inner class Device {
        val context: Context = ApplicationProvider.getApplicationContext()
        val db = Room.inMemoryDatabaseBuilder(context, TcgDatabase::class.java).allowMainThreadQueries().build()
            .also { databases += it }
        val dao = db.tcgDao()
        val repository = TcgRepository(dao, ApiClient("http://127.0.0.1:9"))
        val session = FakeSession()
        val sync = SyncManager(
            db, repository, server, session,
            context.getSharedPreferences("account${databases.size}", Context.MODE_PRIVATE).also { it.edit().clear().commit() },
            CoroutineScope(Dispatchers.Unconfined)
        )

        suspend fun addCatalog() {
            dao.insertSetsIgnore(listOf(TcgSetEntity("mtg:dmu", TcgGame.MTG, "DMU", "Dominaria United", "2022-09-09", 2, "expansion", cardsLoaded = true)))
            dao.upsertCards(listOf(card("mtg:dmu:1"), card("mtg:dmu:2")))
            dao.insertPreconsIgnore(listOf(PreconDeckEntity("precon:1", TcgGame.MTG, "Deck", "Commander", 2022, "DMU", "")))
        }

        suspend fun own(cardId: String, quantity: Int) = dao.setCardQuantity(cardId, quantity)
        suspend fun owned(cardId: String) = dao.getCollectionEntry(cardId)?.quantity
        suspend fun signIn(username: String): Result<Unit> {
            session.username = username
            return sync.join()
        }
        suspend fun signInAndSync(username: String = "ash") {
            signIn(username).getOrThrow()
            sync.syncNow().getOrThrow()
        }
    }

    private val databases = mutableListOf<TcgDatabase>()
    private val server = FakeServer()

    private fun card(id: String) =
        TcgCardEntity(id, id.substringBeforeLast(':'), TcgGame.MTG, "Card $id", "1", "Common", "Creature", "", "", null)

    @After
    fun closeDatabases() = databases.forEach { it.close() }

    @Test
    fun aNewUsernameShowsAndTheCollectionStays() = runBlocking {
        val phone = Device().apply { addCatalog() }
        phone.own("mtg:dmu:1", 3)
        phone.signInAndSync("ash")
        server.renamed["ash"] = "red"
        phone.sync.accountChanged().getOrThrow()
        assertEquals(AccountState.SignedIn("red"), phone.sync.account.value)
        assertEquals(3, phone.owned("mtg:dmu:1"))
    }

    @Test
    fun signingOutInTheAccountScreenKeepsTheCollectionOnTheDevice() = runBlocking {
        val phone = Device().apply { addCatalog() }
        phone.signInAndSync("ash")
        phone.own("mtg:dmu:1", 3)
        phone.session.end()
        phone.sync.accountChanged().getOrThrow()
        assertEquals(AccountState.SignInAgain("ash"), phone.sync.account.value)
        assertEquals(3, phone.owned("mtg:dmu:1"))
    }

    @Test
    fun everythingTheUserHasReachesAnotherDevice() = runBlocking {
        val phone = Device().apply { addCatalog() }
        phone.own("mtg:dmu:1", 3)
        phone.dao.upsertList(CardListEntity("wants", "My wants", TcgGame.MTG, CardListType.WANT, isPublic = true))
        phone.dao.upsertListCard(ListCardEntity("wants", "any:MTG:a|b", true, null, "A|B", 2))
        phone.db.syncDao().setSetFavorite("mtg:dmu", true)
        phone.db.syncDao().setCardFavorite("mtg:dmu:2", true)
        phone.db.syncDao().setPreconFavorite("precon:1", true)
        phone.db.syncDao().setPreconOwnedCount("precon:1", 2)
        phone.repository.createAndAddCustomPrecon("My Deck", TcgGame.YUGIOH, "Casual", 2020, "3 Kuriboh\n1 Dark Magician", true)
        phone.signInAndSync()

        val tablet = Device().apply { addCatalog() }
        tablet.signInAndSync()

        assertEquals(phone.db.syncDao().getCollection(), tablet.db.syncDao().getCollection())
        assertEquals(1, tablet.db.syncDao().getLists().size)
        assertEquals(phone.db.syncDao().getLists(), tablet.db.syncDao().getLists())
        assertEquals(phone.db.syncDao().getListCards(), tablet.db.syncDao().getListCards())
        assertEquals(listOf("mtg:dmu"), tablet.db.syncDao().getFavoriteSets())
        assertEquals(listOf("mtg:dmu:2"), tablet.db.syncDao().getFavoriteCards())
        assertEquals(listOf("precon:1"), tablet.db.syncDao().getFavoritePrecons())
        val decks = phone.db.syncDao().getOwnedPrecons().sortedBy { it.id }
        assertEquals(2, decks.size)
        assertEquals(decks, tablet.db.syncDao().getOwnedPrecons().sortedBy { it.id })
        val custom = decks.single { it.isCustom }
        assertEquals(phone.dao.getPreconCards(custom.id), tablet.dao.getPreconCards(custom.id))
        assertEquals(phone.repository.readCustomPrecon(custom), tablet.repository.readCustomPrecon(custom))
    }

    @Test
    fun changesAndRemovalsTravelBothWays() = runBlocking {
        val phone = Device().apply { addCatalog(); own("mtg:dmu:1", 1); own("mtg:dmu:2", 1); signInAndSync() }
        val tablet = Device().apply { addCatalog(); signInAndSync() }

        tablet.own("mtg:dmu:1", 0)
        tablet.own("mtg:dmu:2", 5)
        tablet.sync.syncNow().getOrThrow()
        phone.sync.syncNow().getOrThrow()

        assertNull(phone.owned("mtg:dmu:1"))
        assertEquals(5, phone.owned("mtg:dmu:2"))
    }

    @Test
    fun joiningAnAccountMergesWithoutLosingCards() = runBlocking {
        Device().apply { addCatalog(); own("mtg:dmu:1", 4); own("mtg:dmu:2", 1); signInAndSync() }
        val tablet = Device().apply { addCatalog(); own("mtg:dmu:1", 2); own("mtg:dmu:2", 3); own("mtg:dmu:3", 1) }
        tablet.signInAndSync()

        assertEquals(listOf(4, 3, 1), listOf("mtg:dmu:1", "mtg:dmu:2", "mtg:dmu:3").map { tablet.owned(it) })
        assertTrue(server.data("collection", "mtg:dmu:2").toString().contains("\"quantity\":3"))
        assertTrue(server.data("collection", "mtg:dmu:3").toString().contains("\"quantity\":1"))
    }

    @Test
    fun anEditMadeDuringASyncIsKeptAndUploadedNext() = runBlocking {
        val phone = Device().apply { addCatalog(); own("mtg:dmu:1", 1); signInAndSync() }
        val tablet = Device().apply { addCatalog(); signInAndSync() }
        tablet.own("mtg:dmu:1", 2)
        tablet.sync.syncNow().getOrThrow()

        server.duringSync = { phone.own("mtg:dmu:1", 7) }
        phone.sync.syncNow().getOrThrow()
        assertEquals(8, phone.owned("mtg:dmu:1")) // six more here, and one more on the tablet
        phone.sync.syncNow().getOrThrow()
        tablet.sync.syncNow().getOrThrow()
        assertEquals(8, tablet.owned("mtg:dmu:1"))
    }

    @Test
    fun copiesAddedOnTwoDevicesAddUp() = runBlocking {
        val phone = Device().apply { addCatalog(); own("mtg:dmu:1", 1); signInAndSync() }
        val tablet = Device().apply { addCatalog(); signInAndSync() }
        phone.dao.changeCopies("mtg:dmu:1", 2, foil = 1)
        tablet.dao.changeCopies("mtg:dmu:1", 3, foil = 2)
        phone.dao.changeCopies("mtg:dmu:2", 1, foil = 0)
        tablet.dao.changeCopies("mtg:dmu:2", 1, foil = 0)
        for (device in listOf(phone, tablet, phone)) device.sync.syncNow().getOrThrow()

        for (device in listOf(phone, tablet)) {
            assertEquals(6 to 3, device.dao.getCollectionEntry("mtg:dmu:1")?.run { quantity to foilQuantity })
            assertEquals(2, device.owned("mtg:dmu:2"))
        }
    }

    @Test
    fun changesWhoseAnswerGotLostAreNotCountedTwice() = runBlocking {
        val phone = Device().apply { addCatalog(); own("mtg:dmu:1", 1); signInAndSync() }
        phone.own("mtg:dmu:1", 3)
        server.losesAnswer = true
        assertTrue(phone.sync.syncNow().isFailure)
        phone.own("mtg:dmu:1", 4)
        val tablet = Device().apply { addCatalog(); signInAndSync() }
        assertEquals(3, tablet.owned("mtg:dmu:1"))
        tablet.own("mtg:dmu:1", 5)
        tablet.sync.syncNow().getOrThrow()

        phone.sync.syncNow().getOrThrow()
        tablet.sync.syncNow().getOrThrow()
        assertEquals(6, phone.owned("mtg:dmu:1"))
        assertEquals(6, tablet.owned("mtg:dmu:1"))
        assertEquals(emptyList<Any>(), phone.db.syncDao().getSentChanges())
    }

    @Test
    fun aChangedDeckTakesThePlaceOfTheOldOneEverywhere() = runBlocking {
        val phone = Device()
        phone.repository.createAndAddCustomPrecon("My Deck", TcgGame.MTG, "Casual", 2020, "2 Sol Ring\n1 Opt", true)
        val old = phone.db.syncDao().getCustomPrecons().single()
        val solRing = phone.dao.getPreconCards(old.id).single { it.cardName == "Sol Ring" }.cardId
        phone.dao.changeCopies(solRing, 1, foil = 1)
        phone.db.syncDao().setCardFavorite(solRing, true)
        phone.db.syncDao().setPreconFavorite(old.id, true)
        phone.signInAndSync()
        val tablet = Device().apply { signInAndSync() }

        phone.repository.changeCustomPrecon(old.id, "Better Deck", "Casual", 2021, "1 Ponder\n3 Sol Ring")
        phone.sync.syncNow().getOrThrow()
        tablet.sync.syncNow().getOrThrow()
        for (device in listOf(phone, tablet)) {
            val deck = device.db.syncDao().getCustomPrecons().single()
            assertEquals(listOf("Better Deck", 1, true), listOf(deck.name, deck.ownedCount, deck.isFavorite))
            val copies = device.dao.getPreconCards(deck.id).associate { card ->
                card.cardName to device.dao.getCollectionEntry(card.cardId)?.run { quantity to foilQuantity }
            }
            assertEquals(mapOf("Ponder" to (1 to 0), "Sol Ring" to (4 to 1)), copies)
            assertEquals(2, device.db.syncDao().getCollection().size)
            assertEquals(1, device.db.syncDao().getFavoriteCards().size)
        }

        tablet.repository.deleteCustomPrecon(tablet.db.syncDao().getCustomPrecons().single().id)
        tablet.sync.syncNow().getOrThrow()
        phone.sync.syncNow().getOrThrow()
        assertEquals(emptyList<Any>(), phone.db.syncDao().getCustomPrecons())
        assertEquals(emptyList<Any>(), phone.db.syncDao().getCollection())
        assertNull(server.data("fav_precon", old.id))
    }

    @Test
    fun marksWaitForTheirCatalogRowsAndAreNeverTakenForRemovals() = runBlocking {
        Device().apply {
            addCatalog()
            db.syncDao().setSetFavorite("mtg:dmu", true)
            db.syncDao().setCardFavorite("mtg:dmu:1", true)
            db.syncDao().setPreconOwnedCount("precon:1", 1)
            signInAndSync()
        }
        val tablet = Device() // its catalog has not been downloaded yet
        tablet.signInAndSync()
        tablet.sync.syncNow().getOrThrow()
        assertEquals("{}", server.data("fav_set", "mtg:dmu").toString())

        tablet.addCatalog()
        tablet.sync.syncNow().getOrThrow()
        assertEquals(listOf("mtg:dmu"), tablet.db.syncDao().getFavoriteSets())
        assertEquals(listOf("mtg:dmu:1"), tablet.db.syncDao().getFavoriteCards())
        assertEquals(1, tablet.dao.getPreconById("precon:1")?.ownedCount)

        // A catalog clean-up dropping the row must not remove the mark from the account either.
        tablet.dao.deleteSet("mtg:dmu")
        tablet.sync.syncNow().getOrThrow()
        assertEquals("{}", server.data("fav_set", "mtg:dmu").toString())
    }

    @Test
    fun signingOutOfflineKeepsTheCollectionUnlessDiscarded() = runBlocking {
        val phone = Device().apply { addCatalog(); signInAndSync(); own("mtg:dmu:1", 1) }
        server.offline = true
        assertTrue(phone.sync.signOut().isFailure)
        assertEquals(1, phone.owned("mtg:dmu:1"))

        assertTrue(phone.sync.signOut(discardUnsaved = true).isSuccess)
        assertNull(phone.owned("mtg:dmu:1"))
        assertEquals(AccountState.SignedOut, phone.sync.account.value)
    }

    @Test
    fun deletingTheAccountEmptiesTheDeviceUnlessItFails() = runBlocking {
        val phone = Device().apply { addCatalog(); own("mtg:dmu:1", 1); signInAndSync() }
        server.offline = true
        assertTrue(phone.sync.deleteAccount().isFailure)
        assertEquals(1, phone.owned("mtg:dmu:1"))
        assertEquals(AccountState.SignedIn("ash"), phone.sync.account.value)

        server.offline = false
        phone.sync.deleteAccount().getOrThrow()
        assertNull(phone.owned("mtg:dmu:1"))
        assertNull(server.data("collection", "mtg:dmu:1"))
        assertEquals(AccountState.SignedOut, phone.sync.account.value)
    }

    @Test
    fun anEndedSessionKeepsTheCollectionForItsOwner() = runBlocking {
        val phone = Device().apply { addCatalog(); signInAndSync(); own("mtg:dmu:1", 1) }
        server.sessionEnded = true
        assertTrue(phone.sync.syncNow().isFailure)
        assertEquals(AccountState.SignInAgain("ash"), phone.sync.account.value)
        assertTrue(phone.sync.signOut().isFailure)
        assertEquals(1, phone.owned("mtg:dmu:1"))

        server.sessionEnded = false
        assertTrue(phone.signIn("misty").isFailure)
        phone.signInAndSync("ash")
        assertTrue(server.data("collection", "mtg:dmu:1").toString().contains("\"quantity\":1"))
    }

    @Test
    fun onlyASessionThatIsOverAsksToSignInAgain() = runBlocking {
        val phone = Device().apply { addCatalog(); signInAndSync() }
        phone.session.offline = true
        assertTrue(phone.sync.syncNow().isFailure)
        assertEquals(AccountState.SignedIn("ash"), phone.sync.account.value)

        phone.session.offline = false
        phone.session.end()
        assertNull(phone.sync.withToken { it }.getOrThrow())
        assertEquals(AccountState.SignInAgain("ash"), phone.sync.account.value)
    }

    @Test
    fun aLargeCollectionIsUploadedInFull() = runBlocking {
        val phone = Device()
        for (i in 1..4_500) phone.dao.upsertCollectionEntry(CollectionEntryEntity("mtg:big:$i", 1, 0, i.toLong()))
        phone.signInAndSync()
        assertEquals("1", server.data("collection", "mtg:big:4500").toString().substringAfter("\"quantity\":").take(1))
        val tablet = Device().apply { signInAndSync() }
        assertEquals(4_500, tablet.db.syncDao().getCollection().size)
    }

    @Test
    fun deletedListsDisappearEverywhereWithTheirCards() = runBlocking {
        val phone = Device().apply { addList("a", 1); addList("b", 1); signInAndSync() }
        val tablet = Device().apply { signInAndSync() }
        tablet.dao.deleteList("a")
        tablet.sync.syncNow().getOrThrow()
        phone.sync.syncNow().getOrThrow()
        assertEquals(listOf("b"), phone.db.syncDao().getLists().map { it.id })
        assertEquals(listOf("b"), phone.db.syncDao().getListCards().map { it.listId })
    }

    @Test
    fun fetchingEverythingAgainKeepsOnlyWhatWasChangedHere() = runBlocking {
        val phone = Device().apply {
            addCatalog()
            for (id in listOf("same", "gone", "editedGone", "lowered", "removed", "raisedElsewhere")) addList(id, 5)
            signInAndSync()
        }
        val tablet = Device().apply { signInAndSync() }
        tablet.dao.deleteList("gone")
        tablet.dao.deleteList("editedGone")
        tablet.addList("raisedElsewhere", 9)
        tablet.addList("new", 1)
        tablet.sync.syncNow().getOrThrow()

        // As after an update of the app: not uploaded yet, and everything is fetched again.
        phone.addList("lowered", 2)
        phone.addList("editedGone", 7)
        phone.dao.deleteList("removed")
        phone.db.syncDao().getState()!!.let { phone.db.syncDao().setState(it.copy(rev = 0)) }
        phone.sync.syncNow().getOrThrow()
        tablet.sync.syncNow().getOrThrow()

        val expected = mapOf("same" to 5, "editedGone" to 2, "lowered" to 2, "raisedElsewhere" to 9, "new" to 1)
        assertEquals(expected, phone.listCounts())
        assertEquals(expected, tablet.listCounts())
    }

    private suspend fun Device.addList(id: String, quantity: Int) {
        dao.upsertList(CardListEntity(id, id, TcgGame.MTG, CardListType.OTHER, createdAt = 1))
        dao.upsertListCard(ListCardEntity(id, "mtg:dmu:1", false, "mtg:dmu:1", "Card", quantity, updatedAt = 1))
    }

    private suspend fun Device.listCounts() = db.syncDao().getListCards().associate { it.listId to it.quantity }
}
