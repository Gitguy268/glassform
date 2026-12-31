# glassform for Rust

Draws Apple-style liquid glass onto an image, on the CPU. It uses the same measured recipe as the [web renderers](https://github.com/Gitguy268/glassform) and gives the same picture: at most 5 of 255 colour levels away from WebGPU in the 41 test scenes.

## Install

```toml
[dependencies]
glassform = { git = "https://github.com/Gitguy268/glassform", default-features = false }
```

## Use

```rust
let (width, height) = (320, 200);
let mut pixels = vec![128u8; width * height * 4]; // RGBA, 8-bit sRGB
glassform::render_json(&mut pixels, width, height, r##"{
  "appearance": "dark",
  "shapes": [{ "x": 40, "y": 60, "w": 240, "h": 80, "shape": "capsule", "tint": "#0a84ff" }]
}"##).unwrap();
```

`render` takes a `Scene` struct instead of JSON, and `render_with` also takes your own numbers for the look.

## Command

```sh
cargo install --git https://github.com/Gitguy268/glassform glassform
glassform photo.png scene.json out.png
```

## Scene

| Field | Meaning |
| --- | --- |
| `shapes` | list of shapes, drawn in order |
| `appearance` | `light` (default) or `dark` |
| `size` | `[width, height]` of the image in points; sets the scale |
| `scale` | pixels per point when there is no `size`: 1 by default, 2 for Retina screenshots |
| `spacing` | shapes of the same glass closer than this melt together; left out, they stay separate |

| Shape field | Meaning |
| --- | --- |
| `x`, `y`, `w`, `h` | position and size in points |
| `shape` | `capsule` (default), `circle` or `rect` |
| `radius` | corner radius of a `rect`, 16 by default |
| `smoothing` | 0 for circular corners, 0.6 (default) for Apple's continuous corner |
| `variant` | `regular` (default), `clear` or `identity` (draws nothing) |
| `tint` | `#rgb`, `#rrggbb` or `#rrggbbaa` |

Other fields are ignored. Alpha stays as it was, and glass over transparent pixels uses their colour as if they were opaque.
