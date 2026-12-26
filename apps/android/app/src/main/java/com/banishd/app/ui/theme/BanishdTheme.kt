package com.banishd.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * App palette. The screens read colours through the properties below, which resolve
 * against the palette provided by [BanishdTheme], so choosing another theme
 * recolours everything without touching individual screens.
 */
@Immutable
data class VaultPalette(
    val isLight: Boolean,
    val background: Color,
    val surface: Color,
    val surfaceElevated: Color,
    /** Used strictly for favorite stars & highlights. */
    val gold: Color,
    val primary: Color,
    val onPrimary: Color,
    val accent: Color,
    val onAccent: Color,
    val highlight: Color,
    /** Collected state & completion. */
    val emerald: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val subtleBorder: Color
)

/** The accents, which contrast with the main colour of the themes that offer them. The web app has the same ones. */
enum class Accent(val key: String, val label: String, val color: Color) {
    YELLOW("yellow", "Yellow", Color(0xFFFDE047)),
    MINT("mint", "Mint", Color(0xFF5EEAD4)),
    PINK("pink", "Pink", Color(0xFFFF8FD0)),
    PEACH("peach", "Peach", Color(0xFFFFB38A)),
    SKY("sky", "Sky", Color(0xFF38BDF8)),
    TEAL("teal", "Teal", Color(0xFF2DD4BF)),
    CREAM("cream", "Cream", Color(0xFFFDE9B0)),
    LILAC("lilac", "Lilac", Color(0xFFC4B5FD)),
    ORANGE("orange", "Orange", Color(0xFFFB923C)),
    ROSE("rose", "Rose", Color(0xFFFF8FA3)),
    RED("red", "Red", Color(0xFFFF6B6B)),
    GOLD("gold", "Gold", Color(0xFFFCD34D))
}

/**
 * The colour themes, in the order they are offered. The web app has the same ones, see its globals.css.
 * [key] is what is saved. [palette] has the first of the [accents]; white and black have only their own.
 */
enum class AppTheme(val key: String, val label: String, val accents: List<Accent>, val palette: VaultPalette) {
    PURPLE(
        "purple", "Purple",
        listOf(Accent.YELLOW, Accent.MINT, Accent.PINK, Accent.PEACH),
        VaultPalette(
            isLight = false,
            background = Color(0xFF0D0818),
            surface = Color(0xFF150E25),
            surfaceElevated = Color(0xFF201637),
            gold = Color(0xFFF59E0B),
            primary = Color(0xFF7B3FF2),
            onPrimary = Color(0xFFFFFFFF),
            accent = Accent.YELLOW.color,
            onAccent = Color(0xFF0D0818),
            highlight = Accent.YELLOW.color,
            emerald = Color(0xFF22C55E),
            textPrimary = Color(0xFFF6F2FF),
            textSecondary = Color(0xFFB6AAD0),
            textMuted = Color(0xFF9A8DB8),
            subtleBorder = Color(0xFF33264F)
        )
    ),
    ORANGE(
        "orange", "Orange",
        listOf(Accent.SKY, Accent.TEAL, Accent.CREAM, Accent.LILAC),
        VaultPalette(
            isLight = false,
            background = Color(0xFF140C06),
            surface = Color(0xFF20140B),
            surfaceElevated = Color(0xFF302012),
            gold = Color(0xFFFACC15),
            primary = Color(0xFFC2410C),
            onPrimary = Color(0xFFFFFFFF),
            accent = Accent.SKY.color,
            onAccent = Color(0xFF140C06),
            highlight = Accent.SKY.color,
            emerald = Color(0xFF22C55E),
            textPrimary = Color(0xFFFFF6EF),
            textSecondary = Color(0xFFD0B8A5),
            textMuted = Color(0xFFB39A86),
            subtleBorder = Color(0xFF4A331F)
        )
    ),
    BLUE(
        "blue", "Blue",
        listOf(Accent.ORANGE, Accent.YELLOW, Accent.ROSE, Accent.MINT),
        VaultPalette(
            isLight = false,
            background = Color(0xFF070D1A),
            surface = Color(0xFF0D1628),
            surfaceElevated = Color(0xFF15223B),
            gold = Color(0xFFFACC15),
            primary = Color(0xFF2563EB),
            onPrimary = Color(0xFFFFFFFF),
            accent = Accent.ORANGE.color,
            onAccent = Color(0xFF070D1A),
            highlight = Accent.ORANGE.color,
            emerald = Color(0xFF22C55E),
            textPrimary = Color(0xFFF1F6FF),
            textSecondary = Color(0xFFA9B9D4),
            textMuted = Color(0xFF8C9DBB),
            subtleBorder = Color(0xFF233555)
        )
    ),
    GREEN(
        "green", "Green",
        listOf(Accent.RED, Accent.GOLD, Accent.PEACH, Accent.LILAC),
        VaultPalette(
            isLight = false,
            background = Color(0xFF07130C),
            surface = Color(0xFF0D1D13),
            surfaceElevated = Color(0xFF152B1D),
            gold = Color(0xFFF59E0B),
            primary = Color(0xFF15803D),
            onPrimary = Color(0xFFFFFFFF),
            accent = Accent.RED.color,
            onAccent = Color(0xFF07130C),
            highlight = Accent.RED.color,
            emerald = Color(0xFF22C55E),
            textPrimary = Color(0xFFF0FDF4),
            textSecondary = Color(0xFFA8C7B3),
            textMuted = Color(0xFF8AAB96),
            subtleBorder = Color(0xFF234431)
        )
    ),
    WHITE(
        "white", "White",
        emptyList(),
        VaultPalette(
            isLight = true,
            background = Color(0xFFF6F6F6),
            surface = Color(0xFFFFFFFF),
            surfaceElevated = Color(0xFFEDEDED),
            gold = Color(0xFFA84D08),
            primary = Color(0xFF111111),
            onPrimary = Color(0xFFFFFFFF),
            accent = Color(0xFF111111),
            onAccent = Color(0xFFFFFFFF),
            highlight = Color(0xFFFFFFFF),
            emerald = Color(0xFF137638),
            textPrimary = Color(0xFF111111),
            textSecondary = Color(0xFF4A4A4A),
            textMuted = Color(0xFF636363),
            subtleBorder = Color(0xFFDCDCDC)
        )
    ),
    BLACK(
        "black", "Black",
        emptyList(),
        VaultPalette(
            isLight = false,
            background = Color(0xFF000000),
            surface = Color(0xFF0E0E0E),
            surfaceElevated = Color(0xFF1C1C1C),
            gold = Color(0xFFF59E0B),
            primary = Color(0xFFFFFFFF),
            onPrimary = Color(0xFF000000),
            accent = Color(0xFFFFFFFF),
            onAccent = Color(0xFF000000),
            highlight = Color(0xFFFFFFFF),
            emerald = Color(0xFF22C55E),
            textPrimary = Color(0xFFFFFFFF),
            textSecondary = Color(0xFFB8B8B8),
            textMuted = Color(0xFF969696),
            subtleBorder = Color(0xFF363636)
        )
    );

    companion object {
        fun of(key: String?): AppTheme? = entries.find { it.key == key }
    }
}

/** The theme that is on, and the accent chosen for each theme. */
@Immutable
data class Look(val theme: AppTheme, val accents: Map<AppTheme, Accent> = emptyMap()) {
    val palette: VaultPalette get() = paletteOf(theme)

    fun accentOf(theme: AppTheme): Accent? = accents[theme]?.takeIf { it in theme.accents } ?: theme.accents.firstOrNull()

    fun paletteOf(theme: AppTheme): VaultPalette {
        val accent = accentOf(theme) ?: return theme.palette
        return theme.palette.copy(accent = accent.color, highlight = accent.color)
    }
}

val LocalVaultPalette = staticCompositionLocalOf { AppTheme.PURPLE.palette }

val VaultBackground: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.background
val VaultSurface: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.surface
val VaultSurfaceElevated: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.surfaceElevated
val VaultGold: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.gold
/** Behind [VaultOnPrimary]: main buttons, chosen filters. */
val VaultPrimary: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.primary
val VaultOnPrimary: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.onPrimary
/** A contrasting colour, for lines, icons, text and what should stand out. */
val VaultAccent: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.accent
/** On something filled with [VaultAccent]: the scan button, and how much is new. */
val VaultOnAccent: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.onAccent
/** The accent on something dark whatever the theme: the camera, and the tour's shade. */
val VaultHighlight: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.highlight
val VaultEmerald: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.emerald
val TextPrimary: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.textPrimary
val TextSecondary: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.textSecondary
val TextMuted: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.textMuted
val SubtleBorder: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.subtleBorder

val MonoFont = FontFamily.Monospace

private fun colorSchemeFor(p: VaultPalette) = if (p.isLight) {
    lightColorScheme(
        // What Material colours by itself: text buttons, checkboxes, spinners. Big buttons name the main colour.
        primary = p.accent,
        onPrimary = p.onAccent,
        surfaceTint = p.primary,
        secondary = p.textSecondary,
        onSecondary = p.surface,
        tertiary = p.emerald,
        onTertiary = p.surface,
        background = p.background,
        onBackground = p.textPrimary,
        surface = p.surface,
        onSurface = p.textPrimary,
        surfaceVariant = p.surfaceElevated,
        onSurfaceVariant = p.textSecondary,
        outline = p.subtleBorder
    )
} else {
    darkColorScheme(
        // What Material colours by itself: text buttons, checkboxes, spinners. Big buttons name the main colour.
        primary = p.accent,
        onPrimary = p.onAccent,
        surfaceTint = p.primary,
        secondary = p.textSecondary,
        onSecondary = p.background,
        tertiary = p.emerald,
        onTertiary = p.background,
        background = p.background,
        onBackground = p.textPrimary,
        surface = p.surface,
        onSurface = p.textPrimary,
        surfaceVariant = p.surfaceElevated,
        onSurfaceVariant = p.textSecondary,
        outline = p.subtleBorder
    )
}

private val VaultTypography = Typography(
    headlineSmall = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 21.sp,
        lineHeight = 26.sp,
        letterSpacing = (-0.4).sp
    ),
    titleLarge = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 22.sp,
        letterSpacing = (-0.2).sp
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 19.sp
    ),
    bodyMedium = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 19.sp
    ),
    labelMedium = TextStyle(
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 15.sp,
        letterSpacing = 0.2.sp
    )
)

@Composable
fun BanishdTheme(look: Look, content: @Composable () -> Unit) {
    val palette = look.palette
    CompositionLocalProvider(LocalVaultPalette provides palette) {
        MaterialTheme(
            colorScheme = colorSchemeFor(palette),
            typography = VaultTypography,
            content = content
        )
    }
}
