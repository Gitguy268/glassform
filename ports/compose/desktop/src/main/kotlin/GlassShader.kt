package io.github.gitguy268.glassform

import androidx.compose.ui.graphics.asComposeRenderEffect
import org.jetbrains.skia.FilterTileMode
import org.jetbrains.skia.ImageFilter
import org.jetbrains.skia.RuntimeEffect
import org.jetbrains.skia.RuntimeShaderBuilder

/** Draws with the shader for Android, to test it here. */
private val androidShader = System.getenv("GLASSFORM_ANDROID_SHADER") != null

internal fun glassShader(recipe: Recipe): GlassShader? {
    val effect = RuntimeEffect.makeForShader(recipe.head + UNIFORMS + (if (androidShader) TAPS else LAYERS) + BODY)
    return GlassShader { u ->
        val builder = RuntimeShaderBuilder(effect).apply {
            uniform("u_rect", u.rect.left, u.rect.top, u.rect.width, u.rect.height)
            uniform("u_bounds", u.bounds.left, u.bounds.top, u.bounds.right, u.bounds.bottom)
            uniform("u_tint", u.tint.red, u.tint.green, u.tint.blue, u.tint.alpha)
            uniform("u_radius", u.radius)
            uniform("u_smoothing", u.smoothing)
            uniform("u_scale", u.scale)
        }
        val blur = { sigma: Float -> if (sigma > 0f) ImageFilter.makeBlur(sigma * u.scale, sigma * u.scale, FilterTileMode.DECAL) else null }
        val filter = if (androidShader) {
            ImageFilter.makeRuntimeShader(builder, "scene", null)
        } else {
            ImageFilter.makeRuntimeShader(builder, arrayOf("scene", "body", "wide"), arrayOf(null, blur(recipe.bodySigma), blur(recipe.wideSigma)))
        }
        filter.asComposeRenderEffect()
    }
}
