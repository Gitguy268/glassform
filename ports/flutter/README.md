# glassform for Flutter

Liquid glass for Flutter, over whatever is painted behind it.

## Install

```yaml
dependencies:
  glassform:
    git:
      url: https://github.com/Gitguy268/glassform
      path: ports/flutter
```

## Use

```dart
import 'package:flutter/widgets.dart';
import 'package:glassform/glassform.dart';

Widget player(ImageProvider photo) => Stack(
  alignment: Alignment.center,
  children: [
    Positioned.fill(child: Image(image: photo, fit: BoxFit.cover)),
    const LiquidGlass(
      tint: Color(0x800a84ff),
      child: Padding(padding: EdgeInsets.all(24), child: Text('Play')),
    ),
  ],
);
```

Await `LiquidGlass.precache()` before `runApp` to have the glass in the first frame. The [example](example) is a complete app.

## Limits

- The lens needs Impeller. Where Flutter still uses Skia, such as the web, you get blurred glass without it.
- The glass cannot be inside `Opacity`, `ShaderMask` or another widget that paints to its own layer.
- With the system's high contrast setting it is a solid surface.
- It draws one shape per element; shapes that melt together are only in the [web](../../packages/core) and [Rust](../../crates/glassform) versions.

## Tests

Against 40 captures of Apple's glass it scores SSIM 0.989 and a mean ΔE2000 of 0.56, drawn by `flutter test --enable-impeller` on a Mac. It has not run on a phone, so its speed there is unknown.
