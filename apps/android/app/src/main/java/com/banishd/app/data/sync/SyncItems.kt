package com.banishd.app.data.sync

import com.banishd.app.data.local.entity.CardListEntity
import com.banishd.app.data.local.entity.CollectionEntryEntity
import com.banishd.app.data.local.entity.ListCardEntity
import com.banishd.app.data.local.entity.SyncItemEntity
import com.banishd.app.data.model.CardListType
import com.banishd.app.data.model.CustomPrecon
import com.banishd.app.data.model.TcgGame
import com.banishd.app.data.remote.ApiItem
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull

/*
 * How the user's data travels to their account: one item per thing they own or marked, identified
 * by kind and key. The backend validates the same shapes in apps/api/src/items.ts.
 */

@Serializable
data class CollectionData(val quantity: Int, val foilQuantity: Int, val updatedAt: Long)

@Serializable
data class CardListData(
    val name: String,
    val game: TcgGame,
    val type: CardListType,
    @SerialName("public") val isPublic: Boolean,
    val createdAt: Long,
    val missingOnly: Boolean = false
)

@Serializable
data class ListCardData(
    val listId: String,
    val entryKey: String,
    val foil: Boolean,
    val cardId: String?,
    val cardName: String,
    val quantity: Int,
    val updatedAt: Long
)

@Serializable
class FlagData

@Serializable
data class OwnedData(val count: Int)

/** Listed in the order items must be applied: custom decks first, as other items refer to them. */
enum class SyncKind(
    val wireName: String,
    val serializer: KSerializer<*>,
    /** Whether changes on several devices add up. */
    val isCounted: Boolean = false
) {
    CUSTOM_PRECON("custom_precon", CustomPrecon.serializer()),
    COLLECTION("collection", CollectionData.serializer(), isCounted = true),
    CARD_LIST("card_list", CardListData.serializer()),
    LIST_CARD("list_card", ListCardData.serializer(), isCounted = true),
    FAVORITE_SET("fav_set", FlagData.serializer()),
    FAVORITE_PRECON("fav_precon", FlagData.serializer()),
    FAVORITE_CARD("fav_card", FlagData.serializer()),
    PRECON_OWNED("precon_owned", OwnedData.serializer(), isCounted = true);

    companion object {
        fun of(wireName: String): SyncKind? = entries.find { it.wireName == wireName }
    }
}

data class SyncKey(val kind: SyncKind, val key: String)

object SyncItems {
    private val json = Json { ignoreUnknownKeys = true }

    /** The one JSON spelling of [data], so two copies are equal exactly when their text is. */
    @Suppress("UNCHECKED_CAST")
    fun <T : Any> encode(kind: SyncKind, data: T): String =
        json.encodeToString(kind.serializer as KSerializer<T>, data)

    @Suppress("UNCHECKED_CAST")
    fun <T : Any> decode(kind: SyncKind, data: String): T =
        json.decodeFromString(kind.serializer as KSerializer<T>, data)

    /** Canonical text of what the server sent, whose key order and spacing may differ from ours. */
    fun canonical(kind: SyncKind, item: ApiItem): String? =
        item.data?.let { encode(kind, decode<Any>(kind, it.toString())) }

    /** A change for the server. For what is counted it says what it started from, so that only the difference counts. */
    fun toApi(key: SyncKey, data: String?, base: String?): ApiItem {
        fun parsed(text: String?): JsonElement? = text?.let(json::parseToJsonElement)
        return ApiItem(key.kind.wireName, key.key, parsed(data), base = if (key.kind.isCounted) parsed(base) ?: JsonNull else null)
    }

    /**
     * What becomes of the [current] copy of an item when a device made [data] of what was [base]. The
     * server does the same, in rebase() in items.ts. What is not counted is as the device has it.
     */
    fun rebase(kind: SyncKind, current: String?, base: String?, data: String?): String? = when (kind) {
        SyncKind.COLLECTION -> {
            val (now, from, to) = listOf(current, base, data).map { text -> text?.let { decode<CollectionData>(kind, it) } }
            fun count(of: (CollectionData) -> Int) = (now?.let(of) ?: 0) + (to?.let(of) ?: 0) - (from?.let(of) ?: 0)
            val quantity = count { it.quantity }
            if (quantity <= 0) null
            else encode(
                kind,
                CollectionData(
                    quantity, count { it.foilQuantity }.coerceIn(0, quantity),
                    maxOf(now?.updatedAt ?: 0, to?.updatedAt ?: System.currentTimeMillis())
                )
            )
        }
        SyncKind.PRECON_OWNED -> {
            val (now, from, to) = listOf(current, base, data).map { text -> text?.let { decode<OwnedData>(kind, it).count } ?: 0 }
            (now + to - from).takeIf { it > 0 }?.let { encode(kind, OwnedData(it)) }
        }
        // Whoever takes a card off a list wants it gone, however many there are.
        SyncKind.LIST_CARD -> data?.let { text ->
            val to = decode<ListCardData>(kind, text)
            val (now, from) = listOf(current, base).map { other -> other?.let { decode<ListCardData>(kind, it).quantity } ?: 0 }
            (now + to.quantity - from).takeIf { it > 0 }?.let { encode(kind, to.copy(quantity = it)) }
        }
        else -> data
    }

    fun CollectionEntryEntity.toData() = CollectionData(quantity, foilQuantity, updatedAt)

    fun CardListEntity.toData() = CardListData(name, game, type, isPublic, createdAt, missingOnly)

    fun CardListData.toEntity(id: String) = CardListEntity(id, name, game, type, isPublic, createdAt, missingOnly)

    fun ListCardEntity.toData() = ListCardData(listId, entryKey, foil, cardId, cardName, quantity, updatedAt)

    fun ListCardData.toEntity() = ListCardEntity(listId, entryKey, foil, cardId, cardName, quantity, updatedAt)

    fun listCardKey(listId: String, foil: Boolean, entryKey: String) = "$listId|$foil|$entryKey"

    /**
     * What changed on this device: [local] is its data now, [synced] the server's copy as last
     * seen. A null value is a removal. [canTellRemoved] is false for items whose set, card or
     * deck is missing here, where absence says nothing about what the user wants.
     */
    fun localChanges(
        local: Map<SyncKey, String>,
        synced: Map<SyncKey, SyncItemEntity>,
        canTellRemoved: (SyncKey) -> Boolean
    ): Map<SyncKey, String?> {
        val edited = local.filter { (key, data) -> synced[key]?.data != data }
        val removed = synced.filter { (key, item) -> key !in local && item.applied && canTellRemoved(key) }
        return edited + removed.mapValues { null }
    }

    /**
     * Combines both copies of an item the first time a device with its own collection joins an
     * account. Counts keep the higher number, so joining never loses a card.
     */
    fun merge(kind: SyncKind, local: String, remote: String): String = when (kind) {
        SyncKind.COLLECTION -> {
            val a = decode<CollectionData>(kind, local)
            val b = decode<CollectionData>(kind, remote)
            encode(
                kind,
                CollectionData(
                    maxOf(a.quantity, b.quantity), maxOf(a.foilQuantity, b.foilQuantity), maxOf(a.updatedAt, b.updatedAt)
                )
            )
        }
        SyncKind.LIST_CARD -> {
            val a = decode<ListCardData>(kind, local)
            val b = decode<ListCardData>(kind, remote)
            encode(kind, b.copy(quantity = maxOf(a.quantity, b.quantity), updatedAt = maxOf(a.updatedAt, b.updatedAt)))
        }
        SyncKind.PRECON_OWNED ->
            encode(kind, OwnedData(maxOf(decode<OwnedData>(kind, local).count, decode<OwnedData>(kind, remote).count)))
        else -> remote
    }
}
