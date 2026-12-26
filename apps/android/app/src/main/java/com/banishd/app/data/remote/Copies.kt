package com.banishd.app.data.remote

import kotlinx.serialization.Serializable

/** As Cardmarket grades them, the best first. The names in files are those of apps/api/src/transfer.ts. */
enum class CardCondition(val label: String, val nameInFile: String) {
    MT("Mint", "Mint"),
    NM("Near mint", "Near Mint"),
    EX("Excellent", "Excellent"),
    GD("Good", "Good"),
    LP("Light played", "Light Played"),
    PL("Played", "Played"),
    PO("Poor", "Poor")
}

enum class CardLanguage(val label: String) {
    EN("English"),
    DE("German"),
    FR("French"),
    IT("Italian"),
    ES("Spanish"),
    PT("Portuguese"),
    JA("Japanese"),
    KO("Korean"),
    ZH("Chinese"),
    RU("Russian")
}

/** What copies of a card are like and where they are. Without anything else said they are near mint and English. */
@Serializable
data class CopyDetails(
    val foil: Boolean = false,
    val condition: CardCondition = CardCondition.NM,
    val language: CardLanguage = CardLanguage.EN,
    val binderId: String? = null
) {
    val isUsual get() = condition == CardCondition.NM && language == CardLanguage.EN && binderId == null
}

/** Copies of a card that are alike. */
@Serializable
data class CopyGroup(
    val foil: Boolean = false,
    val condition: CardCondition = CardCondition.NM,
    val language: CardLanguage = CardLanguage.EN,
    val binderId: String? = null,
    val quantity: Int
) {
    val details get() = CopyDetails(foil, condition, language, binderId)
}

/** "2 EX, 1 DE" for copies that are not near mint and English; empty if all are. */
fun List<CopyGroup>.unusualAsText(): String = this
    .groupBy { group ->
        listOfNotNull(
            group.condition.name.takeIf { group.condition != CardCondition.NM },
            group.language.name.takeIf { group.language != CardLanguage.EN }
        ).joinToString(" ")
    }
    .filterKeys { it.isNotEmpty() }
    .map { (kind, groups) -> "${groups.sumOf { it.quantity }} $kind" }
    .joinToString()

enum class BinderKind(val label: String) { BINDER("Binder"), BOX("Box") }

/** Where the user keeps cards: [copies] and [worth] are of one game, [others] are copies of the other. */
@Serializable
data class Binder(
    val id: String,
    val name: String,
    val kind: BinderKind,
    val copies: Int = 0,
    val worth: Double = 0.0,
    val others: Int = 0,
    val imageUrl: String? = null
)

/** What to do with all copies of many cards. */
sealed interface BulkAction {
    data object Remove : BulkAction
    data object AddOne : BulkAction
    data class SetCondition(val condition: CardCondition) : BulkAction
    data class SetLanguage(val language: CardLanguage) : BulkAction

    /** Null takes them out of their binders. */
    data class PutInto(val binderId: String?) : BulkAction
}
