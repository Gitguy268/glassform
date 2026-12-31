# glassform for .NET

Draws Apple-style liquid glass onto RGBA pixels. .NET 8 or newer.

## Install

Clone the repository and add the project to yours:

```sh
dotnet add reference glassform/bindings/dotnet/Glassform.csproj
```

Every release has the library: `glassform-c-macos.tar.gz`, `glassform-c-linux-x64.tar.gz`, `glassform-c-linux-arm64.tar.gz` and `glassform-c-windows-x64.zip` on the [latest release](https://github.com/Gitguy268/glassform/releases/tag/latest). With Rust you can also build it yourself: `cargo build --release -p glassform-ffi`. Put it next to your program, or set the environment variable `GLASSFORM_LIBRARY` to its path.

## Use

```csharp
using Glassform;

var pixels = new byte[320 * 200 * 4]; // RGBA, 8-bit sRGB
Glass.Render(pixels, 320, 200, """{"shapes":[{"x":40,"y":60,"w":240,"h":80,"tint":"#0a84ff"}]}""");
Console.WriteLine($"blue in the middle: {pixels[(100 * 320 + 160) * 4 + 2]}");
```

It draws in place, and bad input throws `ArgumentException`.

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
