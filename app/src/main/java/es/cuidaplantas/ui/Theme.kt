package es.cuidaplantas.ui

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Estilo inspirado en iOS: fondo gris claro, tarjetas blancas redondeadas, verde de acento.
val Green = Color(0xFF248A3D)
val GreenSoft = Color(0xFFE3F5E8)
val GreenText = Color(0xFF1E7A34)
val Orange = Color(0xFFB04A00)
val OrangeSoft = Color(0xFFFFEBD6)
val Background = Color(0xFFF2F2F7)
val Secondary = Color(0xFF6B6B70)
val Ink = Color(0xFF1C1C1E)

private val colors = lightColorScheme(
    primary = Green,
    onPrimary = Color.White,
    background = Background,
    surface = Color.White,
    onSurface = Ink,
    onBackground = Ink,
    surfaceVariant = Color(0xFFE5E5EA),
    onSurfaceVariant = Secondary,
    error = Color(0xFFC62828),
)

private val type = Typography(
    headlineLarge = TextStyle(fontSize = 34.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp),
    headlineMedium = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp),
    titleMedium = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 17.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 15.sp, lineHeight = 21.sp),
    labelLarge = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
)

private val shapes = Shapes(
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp),
)

@Composable
fun CuidaTheme(content: @Composable () -> Unit) =
    MaterialTheme(colorScheme = colors, typography = type, shapes = shapes, content = content)
