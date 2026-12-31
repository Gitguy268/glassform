# glassform for Ruby

Draws Apple-style liquid glass onto RGBA pixels, through Fiddle. Ruby 2.6 or newer.

## Install

```ruby
# Gemfile
gem "glassform", git: "https://github.com/Gitguy268/glassform", glob: "bindings/ruby/*.gemspec"
```

Every release has the library: `glassform-c-macos.tar.gz`, `glassform-c-linux-x64.tar.gz`, `glassform-c-linux-arm64.tar.gz` and `glassform-c-windows-x64.zip` on the [latest release](https://github.com/Gitguy268/glassform/releases/tag/latest). With Rust you can also build it yourself: `cargo build --release -p glassform-ffi`. Set the environment variable `GLASSFORM_LIBRARY` to its path.

## Use

```ruby
require "glassform"

pixels = "\0" * (320 * 200 * 4) # RGBA, 8-bit sRGB
scene = { shapes: [{ x: 40, y: 60, w: 240, h: 80, tint: "#0a84ff" }] }
drawn = Glassform.render(pixels, 320, 200, scene)
puts "blue in the middle: #{drawn.getbyte((100 * 320 + 160) * 4 + 2)}"
```

It returns a new string, and bad input raises `Glassform::Error`.

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
