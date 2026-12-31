# glassform for Compose

Liquid glass for Jetpack Compose on Android and Compose Multiplatform on the desktop.

## Install

It is not on Maven yet. Clone the repository and include the build in your `settings.gradle.kts`:

```kotlin
includeBuild("../glassform/ports/compose") {
    dependencySubstitution {
        substitute(module("io.github.gitguy268:glassform")).using(project(":desktop")) // or ":android"
    }
}
```

Then add `implementation("io.github.gitguy268:glassform")`. For Android, `ANDROID_HOME` must be set.

## Use

```kotlin
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import io.github.gitguy268.glassform.glassBackdrop
import io.github.gitguy268.glassform.liquidGlass
import io.github.gitguy268.glassform.rememberGlassBackdrop

@Composable
fun Player(photo: Painter) {
    val backdrop = rememberGlassBackdrop()
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Image(photo, null, Modifier.fillMaxSize().glassBackdrop(backdrop), contentScale = ContentScale.Crop)
        Box(Modifier.size(220.dp, 68.dp).liquidGlass(backdrop, tint = Color(0x800A84FF)))
    }
}
```

`glassBackdrop` can go on any content, also content that moves. The glass must not be inside it. Android before version 13 has no shaders and gets a plain surface.

It draws one shape per element; shapes that melt together are only in the [web](../../packages/core) and [Rust](../../crates/glassform) versions.

## Tests

| | SSIM | ΔE2000 |
| --- | --- | --- |
| Desktop | 0.993 | 0.51 |
| The shader for Android, run on the desktop | 0.990 | 0.55 |

These are averages over 40 captures of Apple's glass. The Android library compiles, but has not run on a phone, so its speed there is unknown. `gradle desktop:scenes` draws the pictures.
