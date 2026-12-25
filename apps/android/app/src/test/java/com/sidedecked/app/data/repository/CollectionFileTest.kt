package com.sidedecked.app.data.repository

import android.app.Application
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.sidedecked.app.data.local.TcgDatabase
import com.sidedecked.app.data.local.entity.TcgCardEntity
import com.sidedecked.app.data.model.CollectionFile
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiClient
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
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
        repository.importCards(listOf(card to 2), replace = false)
        repository.importCards(listOf(card to 3), replace = false)
        assertEquals(5, repository.ownedCards(TcgGame.MTG).single().ownedQuantity)
        repository.importCards(listOf(card to 3), replace = true)

        assertEquals(
            "Quantity,Name,Set code,Set name,Collector number,Rarity,Card ID\r\n" +
                "3,\"Fire // \"\"Ice\"\", the\",C21,C21,007,Rare,mtg:c21:1\r\n",
            CollectionFile.write(repository.ownedCards(TcgGame.MTG))
        )
        assertEquals(emptyList<Any>(), repository.ownedCards(TcgGame.YUGIOH))
        db.close()
    }
}
