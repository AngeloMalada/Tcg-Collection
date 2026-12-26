package com.banishd.app.data.repository

import android.app.Application
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.banishd.app.data.local.TcgDatabase
import com.banishd.app.data.local.entity.TcgCardEntity
import com.banishd.app.data.local.model.ImportedCard
import com.banishd.app.data.model.CollectionFile
import com.banishd.app.data.model.CopyKind
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.ApiClient
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class CollectionFileTest {

    @Test
    fun importedCardsAreAddedOrReplacedAndCanBeExported() = runBlocking {
        val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), TcgDatabase::class.java)
            .allowMainThreadQueries().build()
        val repository = TcgRepository(db.tcgDao(), ApiClient("http://127.0.0.1:9"))
        val card = TcgCardEntity("mtg:c21:1", "mtg:c21", TcgGame.MTG, "Fire // \"Ice\", the", "007", "Rare", "", "", "")
        repository.importCards(listOf(ImportedCard(card, 2, 0)), replace = false)
        repository.importCards(listOf(ImportedCard(card, 3, 2)), replace = false)
        assertEquals(5, repository.ownedCards(TcgGame.MTG).single().ownedQuantity)
        repository.importCards(listOf(ImportedCard(card, 3, 1)), replace = true)

        assertEquals(
            "Quantity,Name,Set code,Set name,Collector number,Rarity,Card ID,Foil\r\n" +
                "2,\"Fire // \"\"Ice\"\", the\",C21,C21,007,Rare,mtg:c21:1,\r\n" +
                "1,\"Fire // \"\"Ice\"\", the\",C21,C21,007,Rare,mtg:c21:1,foil\r\n",
            CollectionFile.write(repository.ownedCards(TcgGame.MTG))
        )
        assertEquals(emptyList<Any>(), repository.ownedCards(TcgGame.YUGIOH))
        db.close()
    }

    @Test
    fun undoingAnImportKeepsWhatChangedSince() = runBlocking {
        val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), TcgDatabase::class.java)
            .allowMainThreadQueries().build()
        val repository = TcgRepository(db.tcgDao(), ApiClient("http://127.0.0.1:9"))
        fun card(id: String) = TcgCardEntity(id, "mtg:c21", TcgGame.MTG, "Card $id", "1", "Rare", "", "", "")
        repository.addFoundCard(card("mtg:c21:1"))
        assertNull(repository.observeLastImport().first())
        repository.importCards(listOf(ImportedCard(card("mtg:c21:1"), 4, 2), ImportedCard(card("mtg:c21:2"), 1, 1)), replace = true)
        assertEquals(2, repository.observeLastImport().first()?.cards)
        repository.adjustCardQuantity("mtg:c21:1", 1, CopyKind.FOIL)

        repository.undoImport()
        val left = repository.ownedCards(TcgGame.MTG).single()
        assertEquals(listOf("mtg:c21:1", 2, 1), listOf(left.card.id, left.ownedQuantity, left.foilQuantity))
        assertNull(repository.observeLastImport().first())
        db.close()
    }
}
