# glassform for Swift

Liquid glass for SwiftUI on macOS 13, iOS 16 and newer. On macOS 26, iOS 26 and newer you get Apple's own glass; older systems get the same look from glassform's Metal renderer.

## Install

In Xcode, choose File > Add Package Dependencies and enter `https://github.com/Gitguy268/glassform`. In a `Package.swift`:

```swift
.package(url: "https://github.com/Gitguy268/glassform", branch: "main")
```

The product is `Glassform`.

## Use

```swift
import Glassform
import SwiftUI

struct Player: View {
    let photo: CGImage

    var body: some View {
        GlassScene(photo) {
            Button("Play") {}
                .buttonStyle(.plain)
                .padding(24)
                .liquidGlass(.regular.tint(.blue.opacity(0.5)), cornerRadius: 24)
        }
    }
}
```

`GlassScene` shows the picture and gives it to the glass on top. Older systems do not let an app read what is behind a view, so there the glass refracts that picture and nothing else. With Reduce Transparency it is a solid surface.

Without SwiftUI, `GlassRenderer` draws glass over a `CGImage`:

```swift
let renderer = try GlassRenderer()
let backdrop = try GlassBackdrop(photo, scale: 2, renderer: renderer)
var shape = GlassShape(rect: CGRect(x: 40, y: 60, width: 240, height: 80))
shape.tint = [0.04, 0.52, 1, 0.5]
let glass = try renderer.render(shape, over: backdrop) // lay it over the photo, 64 points up and left of the shape
```

It draws one shape per element; shapes that melt together are only in the [web](../../packages/core) and [Rust](../../crates/glassform) versions.

## Tests

The Metal renderer scores SSIM 0.993 and a mean ΔE2000 of 0.48 against 40 captures of Apple's glass. The SwiftUI view gives the same pictures with the fallback forced on. The package compiles for iOS, but has not run on an iPhone, nor on a real older system.

```sh
swift run -c release glassform-scenes fidelity/scenes.json fidelity/backgrounds out
```
