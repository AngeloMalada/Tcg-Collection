package com.sidedecked.app.data.sync

import com.sidedecked.app.data.local.entity.CardListEntity
import com.sidedecked.app.data.local.entity.CollectionEntryEntity
import com.sidedecked.app.data.local.entity.ListCardEntity
import com.sidedecked.app.data.local.entity.SyncItemEntity
import com.sidedecked.app.data.model.CardListType
import com.sidedecked.app.data.model.CustomPrecon
import com.sidedecked.app.data.model.TcgGame
import com.sidedecked.app.data.remote.ApiItem
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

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
enum class SyncKind(val wireName: String, val serializer: KSerializer<*>) {
    CUSTOM_PRECON("custom_precon", CustomPrecon.serializer()),
    COLLECTION("collection", CollectionData.serializer()),
    CARD_LIST("card_list", CardListData.serializer()),
    LIST_CARD("list_card", ListCardData.serializer()),
    FAVORITE_SET("fav_set", FlagData.serializer()),
    FAVORITE_PRECON("fav_precon", FlagData.serializer()),
    FAVORITE_CARD("fav_card", FlagData.serializer()),
    PRECON_OWNED("precon_owned", OwnedData.serializer());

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

    fun toApi(key: SyncKey, data: String?) =
        ApiItem(key.kind.wireName, key.key, data?.let(json::parseToJsonElement))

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
