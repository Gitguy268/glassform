package io.github.gitguy268.glassform

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import androidx.compose.ui.graphics.asComposeRenderEffect

internal fun glassShader(recipe: Recipe): GlassShader? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return null
    val shader = RuntimeShader(recipe.head + UNIFORMS + TAPS + BODY)
    return GlassShader { u ->
        shader.setFloatUniform("u_rect", u.rect.left, u.rect.top, u.rect.width, u.rect.height)
        shader.setFloatUniform("u_bounds", u.bounds.left, u.bounds.top, u.bounds.right, u.bounds.bottom)
        shader.setFloatUniform("u_tint", u.tint.red, u.tint.green, u.tint.blue, u.tint.alpha)
        shader.setFloatUniform("u_radius", u.radius)
        shader.setFloatUniform("u_smoothing", u.smoothing)
        shader.setFloatUniform("u_scale", u.scale)
        RenderEffect.createRuntimeShaderEffect(shader, "scene").asComposeRenderEffect()
    }
}
