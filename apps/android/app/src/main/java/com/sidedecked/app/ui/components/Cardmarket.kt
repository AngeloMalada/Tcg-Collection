package com.sidedecked.app.ui.components

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.sidedecked.app.data.remote.CardPrice
import com.sidedecked.app.data.remote.MarketCard
import com.sidedecked.app.data.remote.MarketVersion
import com.sidedecked.app.ui.theme.MonoFont
import com.sidedecked.app.ui.theme.SubtleBorder
import com.sidedecked.app.ui.theme.TextMuted
import com.sidedecked.app.ui.theme.TextPrimary
import com.sidedecked.app.ui.theme.TextSecondary
import com.sidedecked.app.ui.theme.VaultSurface
import com.sidedecked.app.ui.theme.VaultSurfaceElevated
import com.sidedecked.app.ui.viewmodel.MarketState
import java.text.NumberFormat
import java.util.Currency
import kotlin.math.abs

/** Opens the card with this id on Cardmarket. Set in MainActivity, because cards are shown on most screens. */
val LocalOpenOnCardmarket = staticCompositionLocalOf<(String) -> Unit> { {} }

@Composable
fun CardmarketLink(cardId: String, modifier: Modifier = Modifier) {
    val open = LocalOpenOnCardmarket.current
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .clickable(role = Role.Button) { open(cardId) }
            .padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Text(
            text = "Cardmarket",
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = TextSecondary
        )
        Icon(
            Icons.AutoMirrored.Filled.OpenInNew,
            contentDescription = null,
            tint = TextSecondary,
            modifier = Modifier.size(13.dp)
        )
    }
}

/** Opens the page that was found, after asking for the version when there are several. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CardmarketSheet(state: MarketState, onDismiss: () -> Unit) {
    val context = LocalContext.current
    fun show(url: String) {
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(context, "No browser found.", Toast.LENGTH_LONG).show()
        }
        onDismiss()
    }
    LaunchedEffect(state) {
        when (state) {
            is MarketState.Open -> show(state.url)
            MarketState.Failed -> {
                Toast.makeText(context, "Could not reach the server. Please try again.", Toast.LENGTH_LONG).show()
                onDismiss()
            }
            else -> Unit
        }
    }
    if (state !is MarketState.Finding && state !is MarketState.Choose) return
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = VaultSurface,
        contentColor = TextPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (state is MarketState.Choose) {
                ChooseVersion(state.card, onOpen = ::show)
            } else {
                Row(
                    modifier = Modifier.padding(vertical = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = TextSecondary)
                    Text("Finding it on Cardmarket…", color = TextSecondary)
                }
            }
        }
    }
}

@Composable
private fun ChooseVersion(card: MarketCard, onOpen: (String) -> Unit) {
    Column {
        Text(
            text = "Which version do you have?",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            color = TextPrimary
        )
        Text(
            text = "Cardmarket sells ${card.versions.size} versions of ${card.name} from this set.",
            style = MaterialTheme.typography.bodyMedium,
            color = TextSecondary
        )
    }
    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        items(card.versions, key = { it.url }) { version -> VersionRow(card.name, version) { onOpen(version.url) } }
        item(key = "search") {
            TextButton(onClick = { onOpen(card.searchUrl) }) {
                Text("Not listed? Search Cardmarket", color = TextSecondary)
            }
        }
    }
}

@Composable
private fun VersionRow(cardName: String, version: MarketVersion, onClick: () -> Unit) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .clickable(role = Role.Button, onClick = onClick),
        color = VaultSurfaceElevated,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, SubtleBorder)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = version.rarity ?: version.number?.let { "Version $it" } ?: cardName,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    color = TextPrimary
                )
                Text(
                    text = listOfNotNull(version.number?.let { "V.$it" }, version.setName).joinToString(" · "),
                    style = MaterialTheme.typography.labelMedium,
                    color = TextMuted
                )
            }
            version.price?.let {
                Text(euros(it), fontFamily = MonoFont, style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
            }
        }
    }
}

/** What a card costs on Cardmarket; "from" when that is its cheapest version. */
@Composable
fun PriceText(price: CardPrice, modifier: Modifier = Modifier) {
    Text(
        text = (if (price.from) "from " else "") + euros(price.amount),
        fontFamily = MonoFont,
        style = MaterialTheme.typography.labelMedium,
        color = TextPrimary,
        maxLines = 1,
        modifier = modifier
    )
}

fun euros(price: Double, decimals: Int = 2): String = NumberFormat.getCurrencyInstance().apply {
    currency = Currency.getInstance("EUR")
    minimumFractionDigits = decimals
    maximumFractionDigits = decimals
}.format(price)

fun signedEuros(amount: Double): String = (if (amount > 0) "+" else if (amount < 0) "−" else "") + euros(abs(amount))
