# glassform for Godot

A `LiquidGlass` control for Godot 4 that refracts everything drawn before it.

## Install

Copy `addons/glassform` into your project's `addons` folder.

## Use

Add a `LiquidGlass` node after the things it should cover, and put labels or buttons inside it. Or from a script:

```gdscript
var glass := LiquidGlass.new()
glass.position = Vector2(70, 86)
glass.size = Vector2(220, 68)
glass.look = LiquidGlass.Look.REGULAR_DARK
glass.tint = Color("0a84ff80")
add_child(glass)
```

| Property | Meaning |
| --- | --- |
| `look` | `REGULAR_LIGHT`, `REGULAR_DARK` or `CLEAR` |
| `corner_radius` | at most half the short side, so a high number gives a capsule |
| `corner_smoothing` | 0 for circular corners, 0.6 for Apple's |
| `tint` | colour; its alpha is the strength |

Glass that lies over other glass needs a `BackBufferCopy` node in between. It draws one shape per element; shapes that melt together are only in the [web](../../packages/core) and [Rust](../../crates/glassform) versions.

## Tests

Against 40 captures of Apple's glass both the Forward+ and the Compatibility renderer score SSIM 0.990; the mean ΔE2000 is 0.54 and 0.55. Tested with Godot 4.8 on a Mac, not with HDR 2D and not on phones.

```sh
godot --path ports/godot --script test/scenes.gd -- "$PWD/fidelity" "$PWD/out"
```
