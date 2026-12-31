package io.github.gitguy268.glassform

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RenderEffect
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.ceil

enum class GlassVariant { Regular, Clear }

/** What lies behind the glass. Give it to [glassBackdrop] and to every [liquidGlass] on top. */
@Stable
class GlassBackdrop internal constructor(internal val layer: GraphicsLayer) {
    internal var coordinates by mutableStateOf<LayoutCoordinates?>(null)
}

@Composable
fun rememberGlassBackdrop(): GlassBackdrop {
    val layer = rememberGraphicsLayer()
    return remember(layer) { GlassBackdrop(layer) }
}

/** Marks what shows through the glass. The glass itself must not be inside it. */
fun Modifier.glassBackdrop(backdrop: GlassBackdrop): Modifier = this
    .onGloballyPositioned { backdrop.coordinates = it }
    .drawWithContent {
        backdrop.layer.record { this@drawWithContent.drawContent() }
        drawLayer(backdrop.layer)
    }

/**
 * Draws liquid glass behind this element, refracting [backdrop].
 *
 * [cornerRadius] is at most half the short side, so the default is a capsule. [cornerSmoothing] is 0 for
 * circular corners and 0.6 for Apple's. Where shaders are missing (Android before 13) you get a plain surface.
 */
fun Modifier.liquidGlass(
    backdrop: GlassBackdrop,
    cornerRadius: Dp = Dp.Infinity,
    variant: GlassVariant = GlassVariant.Regular,
    tint: Color = Color.Transparent,
    dark: Boolean? = null,
    cornerSmoothing: Float = 0.6f,
): Modifier = composed {
    val isDark = dark ?: isSystemInDarkTheme()
    val recipe = when {
        variant == GlassVariant.Clear -> Recipe.Clear
        isDark -> Recipe.RegularDark
        else -> Recipe.RegularLight
    }
    val layer = rememberGraphicsLayer()
    val shader = remember(recipe) { glassShader(recipe) }
    val density = LocalDensity.current
    val direction = LocalLayoutDirection.current
    var coordinates by remember { mutableStateOf<LayoutCoordinates?>(null) }

    onGloballyPositioned { coordinates = it }.drawBehind {
        val short = size.minDimension
        val radius = minOf(cornerRadius.toPx(), short / 2)
        val behind = backdrop.coordinates
        val here = coordinates
        if (short <= 0f) return@drawBehind
        if (shader == null || behind?.isAttached != true || here?.isAttached != true) {
            drawRoundRect(if (isDark) Color(0xff212121) else Color(0xfff5f5f5), cornerRadius = CornerRadius(radius))
            drawRoundRect(tint, cornerRadius = CornerRadius(radius))
            return@drawBehind
        }
        // Large glass takes colour from further away.
        val margin = ceil((if (short > 64.dp.toPx()) 144.dp else 64.dp).toPx())
        val origin = behind.localPositionOf(here, Offset.Zero) - Offset(margin, margin)
        layer.record(density, direction, IntSize(ceil(size.width + 2 * margin).toInt(), ceil(size.height + 2 * margin).toInt())) {
            translate(-origin.x, -origin.y) { drawLayer(backdrop.layer) }
        }
        val bounds = Rect(-origin, Size(behind.size.width.toFloat(), behind.size.height.toFloat()))
            .intersect(Rect(Offset.Zero, Size(size.width + 2 * margin, size.height + 2 * margin)))
        layer.renderEffect = shader.effect(
            GlassUniforms(Rect(Offset(margin, margin), size), bounds.deflate(0.5f), radius, cornerSmoothing, density.density, tint),
        )
        translate(-margin, -margin) { drawLayer(layer) }
    }
}

/** Lengths in pixels of the layer. */
internal class GlassUniforms(
    val rect: Rect,
    val bounds: Rect,
    val radius: Float,
    val smoothing: Float,
    val scale: Float,
    val tint: Color,
)

internal fun interface GlassShader {
    fun effect(uniforms: GlassUniforms): RenderEffect
}
