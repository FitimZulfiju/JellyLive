package dev.jellylive.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

data class JellyPalette(
    val bg: Color,
    val surface: Color,
    val surfaceHigh: Color,
    val border: Color,
    val accent: Color,
    val accentSoft: Color,
    val accentBorder: Color,
    val text: Color,
    val muted: Color,
    val danger: Color = Color(0xFFEF4444),
    val warn: Color = Color(0xFFF59E0B),
    val isLight: Boolean = false,
)

enum class AppTheme(val key: String, val label: String, val palette: JellyPalette) {
    DEFAULT(
        key = "default",
        label = "Default (Dark)",
        palette = JellyPalette(
            bg = Color(0xFF101010),
            surface = Color(0xFF1B1C1E),
            surfaceHigh = Color(0xFF282A2E),
            border = Color(0x24F1F5F9),
            accent = Color(0xFF00A4DC),
            accentSoft = Color(0x3300A4DC),
            accentBorder = Color(0x8C00A4DC),
            text = Color(0xFFF1F5F9),
            muted = Color(0x9EF1F5F9),
        ),
    ),
    MIDNIGHT(
        key = "midnight",
        label = "Midnight OLED",
        palette = JellyPalette(
            bg = Color(0xFF000000),
            surface = Color(0xFF0E1014),
            surfaceHigh = Color(0xFF1A1E26),
            border = Color(0x26FFFFFF),
            accent = Color(0xFF00B4F0),
            accentSoft = Color(0x3300B4F0),
            accentBorder = Color(0x8C00B4F0),
            text = Color(0xFFF8FAFC),
            muted = Color(0x9EF8FAFC),
        ),
    ),
    SLATE(
        key = "slate",
        label = "Slate Broadcast",
        palette = JellyPalette(
            bg = Color(0xFF0F172A),
            surface = Color(0xFF1E293B),
            surfaceHigh = Color(0xFF334155),
            border = Color(0x24F1F5F9),
            accent = Color(0xFF38BDF8),
            accentSoft = Color(0x3338BDF8),
            accentBorder = Color(0x8C38BDF8),
            text = Color(0xFFF1F5F9),
            muted = Color(0xA6CBD5E1),
        ),
    ),
    CRIMSON(
        key = "crimson",
        label = "Crimson Cinema",
        palette = JellyPalette(
            bg = Color(0xFF120B0D),
            surface = Color(0xFF1E1417),
            surfaceHigh = Color(0xFF2D1E22),
            border = Color(0x24F8FAFC),
            accent = Color(0xFFEF4444),
            accentSoft = Color(0x33EF4444),
            accentBorder = Color(0x8CEF4444),
            text = Color(0xFFF8FAFC),
            muted = Color(0xA6E2CBD0),
        ),
    ),
    NORDIC(
        key = "nordic",
        label = "Nordic Frost",
        palette = JellyPalette(
            bg = Color(0xFF1A2328),
            surface = Color(0xFF243138),
            surfaceHigh = Color(0xFF31424B),
            border = Color(0x24ECFDF5),
            accent = Color(0xFF7DD3C0),
            accentSoft = Color(0x337DD3C0),
            accentBorder = Color(0x8C7DD3C0),
            text = Color(0xFFECFEFF),
            muted = Color(0xA6CBE5E0),
        ),
    ),
    DAYLIGHT(
        key = "daylight",
        label = "Daylight",
        palette = JellyPalette(
            bg = Color(0xFFF1F5F9),
            surface = Color(0xFFFFFFFF),
            surfaceHigh = Color(0xFFE2E8F0),
            border = Color(0x240F172A),
            accent = Color(0xFF2563EB),
            accentSoft = Color(0x262563EB),
            accentBorder = Color(0x8C2563EB),
            text = Color(0xFF0F172A),
            muted = Color(0xFF64748B),
            isLight = true,
        ),
    );

    companion object {
        fun fromKey(key: String?): AppTheme =
            entries.firstOrNull { it.key.equals(key, ignoreCase = true) } ?: DEFAULT
    }
}

val LocalJellyPalette = staticCompositionLocalOf { AppTheme.DEFAULT.palette }

val JellyBg: Color @Composable get() = LocalJellyPalette.current.bg
val JellySurface: Color @Composable get() = LocalJellyPalette.current.surface
val JellySurfaceHigh: Color @Composable get() = LocalJellyPalette.current.surfaceHigh
val JellyBorder: Color @Composable get() = LocalJellyPalette.current.border
val JellyAccent: Color @Composable get() = LocalJellyPalette.current.accent
val JellyAccentSoft: Color @Composable get() = LocalJellyPalette.current.accentSoft
val JellyAccentBorder: Color @Composable get() = LocalJellyPalette.current.accentBorder
val JellyText: Color @Composable get() = LocalJellyPalette.current.text
val JellyMuted: Color @Composable get() = LocalJellyPalette.current.muted
val JellyDanger: Color @Composable get() = LocalJellyPalette.current.danger
val JellyWarn: Color @Composable get() = LocalJellyPalette.current.warn

@Composable
fun JellyLiveTheme(
    theme: AppTheme = AppTheme.DEFAULT,
    content: @Composable () -> Unit,
) {
    val p = theme.palette
    val colors = if (p.isLight) {
        lightColorScheme(
            primary = p.accent,
            onPrimary = Color.White,
            background = p.bg,
            onBackground = p.text,
            surface = p.surface,
            onSurface = p.text,
            surfaceVariant = p.surfaceHigh,
            onSurfaceVariant = p.muted,
            outline = p.border,
            error = p.danger,
        )
    } else {
        darkColorScheme(
            primary = p.accent,
            onPrimary = Color(0xFF04131A),
            background = p.bg,
            onBackground = p.text,
            surface = p.surface,
            onSurface = p.text,
            surfaceVariant = p.surfaceHigh,
            onSurfaceVariant = p.muted,
            outline = p.border,
            error = p.danger,
        )
    }

    CompositionLocalProvider(LocalJellyPalette provides p) {
        MaterialTheme(
            colorScheme = colors,
            content = content,
        )
    }
}
