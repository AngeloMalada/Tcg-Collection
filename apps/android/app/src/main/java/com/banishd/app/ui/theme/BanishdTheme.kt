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
 * against the palette provided by [BanishdTheme], so switching light/dark recolours
 * everything without touching individual screens.
 */
@Immutable
data class VaultPalette(
    val isLight: Boolean,
    val background: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val gold: Color,
    val primary: Color,
    val onPrimary: Color,
    val accent: Color,
    val emerald: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val subtleBorder: Color
)

// Near-black purple, the same colours as the web app's globals.css
val DarkVaultPalette = VaultPalette(
    isLight = false,
    background = Color(0xFF0D0818),
    surface = Color(0xFF150E25),
    surfaceElevated = Color(0xFF201637),
    gold = Color(0xFFF59E0B),         // Used strictly for favorite stars & highlights
    primary = Color(0xFF7B3FF2),
    onPrimary = Color(0xFFFFFFFF),
    accent = Color(0xFFA97CFF),
    emerald = Color(0xFF22C55E),      // Collected state & completion
    textPrimary = Color(0xFFF6F2FF),
    textSecondary = Color(0xFFB6AAD0),
    textMuted = Color(0xFF9A8DB8),
    subtleBorder = Color(0xFF33264F)
)

// Light counterpart: a hint of the same purple, accents deepened for contrast on white
val LightVaultPalette = VaultPalette(
    isLight = true,
    background = Color(0xFFF6F3FC),
    surface = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFF1EBFB),
    gold = Color(0xFFA84D08),
    primary = Color(0xFF6B2FDC),
    onPrimary = Color(0xFFFFFFFF),
    accent = Color(0xFF6B2FDC),
    emerald = Color(0xFF137638),
    textPrimary = Color(0xFF1C1131),
    textSecondary = Color(0xFF564A6E),
    textMuted = Color(0xFF6A5D84),
    subtleBorder = Color(0xFFE1D7F2)
)

val LocalVaultPalette = staticCompositionLocalOf { DarkVaultPalette }

val VaultBackground: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.background
val VaultSurface: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.surface
val VaultSurfaceElevated: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.surfaceElevated
val VaultGold: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.gold
/** Behind [VaultOnPrimary]: main buttons, chosen filters, the scan button. */
val VaultPrimary: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.primary
val VaultOnPrimary: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.onPrimary
/** The same purple as a line, an icon or text. */
val VaultAccent: Color
    @Composable @ReadOnlyComposable get() = LocalVaultPalette.current.accent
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
        primary = p.primary,
        onPrimary = p.onPrimary,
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
        primary = p.primary,
        onPrimary = p.onPrimary,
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
fun BanishdTheme(lightMode: Boolean = false, content: @Composable () -> Unit) {
    val palette = if (lightMode) LightVaultPalette else DarkVaultPalette
    CompositionLocalProvider(LocalVaultPalette provides palette) {
        MaterialTheme(
            colorScheme = colorSchemeFor(palette),
            typography = VaultTypography,
            content = content
        )
    }
}
