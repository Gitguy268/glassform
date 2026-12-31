# glassform for Go

Draws Apple-style liquid glass onto images. The engine is a WebAssembly module inside the package, run by [wazero](https://github.com/tetratelabs/wazero), so it needs no C compiler and cross-compiles like any Go code.

## Install

```sh
go get github.com/Gitguy268/glassform/bindings/go@main
```

## Use

```go
package main

import (
	"image"
	_ "image/jpeg"
	"image/png"
	"log"
	"os"

	glassform "github.com/Gitguy268/glassform/bindings/go"
)

func main() {
	in, err := os.Open("photo.png")
	if err != nil {
		log.Fatal(err)
	}
	photo, _, err := image.Decode(in)
	if err != nil {
		log.Fatal(err)
	}
	drawn, err := glassform.RenderImage(photo, `{"shapes":[{"x":40,"y":60,"w":240,"h":80,"tint":"#0a84ff"}]}`)
	if err != nil {
		log.Fatal(err)
	}
	out, err := os.Create("out.png")
	if err != nil {
		log.Fatal(err)
	}
	if err := png.Encode(out, drawn); err != nil {
		log.Fatal(err)
	}
}
```

`Render(pixels, width, height, scene)` draws onto RGBA bytes in place.

WebAssembly costs speed: a 720 x 480 image takes about 0.3 s on an M4, where the native library takes 0.02 s. `build-wasm.sh` rebuilds the module.

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
