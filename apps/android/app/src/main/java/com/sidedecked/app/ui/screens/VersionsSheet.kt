package com.sidedecked.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.sidedecked.app.data.repository.CardPrintingOption
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.theme.VaultSurface
import com.sidedecked.app.ui.viewmodel.CardVersions

/** For a card in any version: its printings, to choose one whose details to see. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VersionsSheet(versions: CardVersions, onSelect: (CardPrintingOption) -> Unit, onDismiss: () -> Unit) {
    val prices = rememberPrices(versions.printings)
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = VaultSurface, contentColor = TextPrimary) {
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 28.dp)
        ) {
            item(key = "title") {
                Text(
                    text = versions.name,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = TextPrimary
                )
                SheetNote("Choose a version to see its details.")
            }
            when {
                versions.printings == null -> item(key = "loading") { SheetLoading("Finding versions...") }
                versions.printings.isEmpty() -> item(key = "none") {
                    SheetNote("No versions found. Check your connection and try again.")
                }
                else -> items(versions.printings, key = { it.card.id }) { printing ->
                    PrintingRow(printing, prices[printing.card.id], selected = false, onClick = { onSelect(printing) })
                }
            }
        }
    }
}
