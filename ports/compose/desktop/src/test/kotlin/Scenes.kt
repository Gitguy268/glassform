// Draws the test scenes, to compare them with Apple's glass. Arguments: the fidelity folder and an output folder.
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.gitguy268.glassform.GlassVariant
import io.github.gitguy268.glassform.glassBackdrop
import io.github.gitguy268.glassform.liquidGlass
import io.github.gitguy268.glassform.rememberGlassBackdrop
import java.io.File
import kotlinx.serialization.json.*
import org.jetbrains.skia.Image as SkiaImage

private fun color(hex: String?): Color {
    val value = hex?.drop(1)?.toLong(16) ?: return Color.Transparent
    return if (hex.length > 7) Color((value shr 8) or ((value and 0xff) shl 24)) else Color(value or 0xff000000)
}

fun main(arguments: Array<String>) {
    val (fidelity, out) = arguments.map(::File)
    out.mkdirs()
    val scenes = Json.parseToJsonElement(File(fidelity, "scenes.json").readText()).jsonObject["scenes"]!!.jsonArray
    for (scene in scenes.map { it.jsonObject }) {
        val shape = scene["shapes"]!!.jsonArray.singleOrNull()?.jsonObject ?: continue
        fun text(from: JsonObject, key: String) = from[key]?.jsonPrimitive?.contentOrNull
        fun dp(key: String) = shape[key]!!.jsonPrimitive.float.dp
        val picture = SkiaImage.makeFromEncoded(File(fidelity, "backgrounds/${text(scene, "background")}.png").readBytes()).toComposeImageBitmap()
        val page = ImageComposeScene(720, 480, Density(2f)) {
            val backdrop = rememberGlassBackdrop()
            Box(Modifier.fillMaxSize()) {
                Image(picture, null, Modifier.fillMaxSize().glassBackdrop(backdrop), contentScale = ContentScale.FillBounds)
                Box(
                    Modifier.offset(dp("x"), dp("y")).size(dp("w"), dp("h")).liquidGlass(
                        backdrop,
                        cornerRadius = text(shape, "radius")?.toFloat()?.dp ?: Dp.Infinity,
                        variant = if (text(shape, "variant") == "clear") GlassVariant.Clear else GlassVariant.Regular,
                        tint = color(text(shape, "tint")),
                        dark = text(scene, "appearance") == "dark",
                    ),
                )
            }
        }
        page.render()
        File(out, "${text(scene, "id")}.png").writeBytes(page.render(16_000_000).encodeToData()!!.bytes)
        page.close()
    }
}
