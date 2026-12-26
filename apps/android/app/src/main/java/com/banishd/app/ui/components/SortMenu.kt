package com.banishd.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Sort
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.banishd.app.ui.theme.MonoFont
import com.banishd.app.ui.theme.SubtleBorder
import com.banishd.app.ui.theme.TextPrimary
import com.banishd.app.ui.theme.TextSecondary
import com.banishd.app.ui.theme.VaultAccent
import com.banishd.app.ui.theme.VaultSurface
import com.banishd.app.ui.viewmodel.EntrySort
import com.banishd.app.ui.viewmodel.SortOption

/** A button showing how cards are sorted, with a menu to change it. */
@Composable
fun <T : SortOption> SortMenu(
    options: List<T>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    padding: Dp = 10.dp,
    labelOf: (T) -> Pair<String, String> = { it.label to it.shortLabel }
) {
    var isOpen by remember { mutableStateOf(false) }
    Box {
        Surface(
            modifier = modifier
                .clip(RoundedCornerShape(6.dp))
                .clickable { isOpen = true },
            color = VaultSurface,
            shape = RoundedCornerShape(6.dp),
            border = BorderStroke(1.dp, SubtleBorder)
        ) {
            Row(
                modifier = Modifier.padding(horizontal = padding, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.Sort,
                    contentDescription = "Sort cards",
                    tint = VaultAccent,
                    modifier = Modifier.size(14.dp)
                )
                Text(
                    text = labelOf(selected).second,
                    fontFamily = MonoFont,
                    style = MaterialTheme.typography.labelMedium,
                    color = TextPrimary,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1
                )
            }
        }
        DropdownMenu(
            expanded = isOpen,
            onDismissRequest = { isOpen = false },
            modifier = Modifier
                .widthIn(min = 220.dp)
                .background(VaultSurface)
        ) {
            options.forEach { option ->
                val isSelected = option == selected
                DropdownMenuItem(
                    text = {
                        Text(
                            text = labelOf(option).first,
                            color = if (isSelected) TextPrimary else TextSecondary,
                            fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal
                        )
                    },
                    trailingIcon = {
                        if (isSelected) {
                            Icon(
                                imageVector = Icons.Default.Check,
                                contentDescription = "Selected",
                                tint = TextPrimary,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    },
                    onClick = {
                        isOpen = false
                        onSelect(option)
                    }
                )
            }
        }
    }
}

/** A search bar with the sort menu next to it. */
@Composable
fun SearchAndSort(
    query: String,
    onQueryChange: (String) -> Unit,
    placeholder: String,
    sort: EntrySort,
    onSortChange: (EntrySort) -> Unit,
    options: List<EntrySort> = EntrySort.entries,
    labelOf: (EntrySort) -> Pair<String, String> = { it.label to it.shortLabel }
) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        VaultSearchBar(query, onQueryChange, placeholder, Modifier.weight(1f))
        SortMenu(options, sort, onSortChange, Modifier.height(42.dp), padding = 14.dp, labelOf = labelOf)
    }
}

/** Shows the first cards when [sort] changes; otherwise the screen would follow the card it was at. */
@Composable
fun <T : Enum<T>> ScrollUpOnChange(sort: T, scrollUp: suspend () -> Unit) {
    var shown by rememberSaveable { mutableStateOf(sort.name) }
    LaunchedEffect(sort) {
        if (shown != sort.name) {
            shown = sort.name
            scrollUp()
        }
    }
}
