# glassform for Zig

Draws Apple-style liquid glass onto RGBA pixels. Tested with Zig 0.17.

## Install

Clone the repository next to your project and add it to `build.zig.zon`:

```zig
.dependencies = .{ .glassform = .{ .path = "../glassform/bindings/zig" } },
```

and to `build.zig`:

```zig
const glassform = b.dependency("glassform", .{ .target = target, .optimize = optimize, .@"glassform-library" = @as([]const u8, "/folder/with/the/library") });
exe.root_module.addImport("glassform", glassform.module("glassform"));
```

Every release has the library: `glassform-c-macos.tar.gz`, `glassform-c-linux-x64.tar.gz`, `glassform-c-linux-arm64.tar.gz` and `glassform-c-windows-x64.zip` on the [latest release](https://github.com/Gitguy268/glassform/releases/tag/latest). With Rust you can also build it yourself: `cargo build --release -p glassform-ffi`.

## Use

```zig
const std = @import("std");
const glassform = @import("glassform");

pub fn main() !void {
    var pixels: [320 * 200 * 4]u8 = @splat(0); // RGBA, 8-bit sRGB
    var message: [256]u8 = undefined;
    const scene =
        \\{"shapes":[{"x":40,"y":60,"w":240,"h":80,"tint":"#0a84ff"}]}
    ;
    glassform.render(&pixels, 320, 200, scene, &message) catch |problem| {
        std.debug.print("{s}\n", .{glassform.text(&message)});
        return problem;
    };
    std.debug.print("blue in the middle: {d}\n", .{pixels[(100 * 320 + 160) * 4 + 2]});
}
```

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
