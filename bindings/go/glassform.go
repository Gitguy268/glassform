// Package glassform draws Apple-style liquid glass onto images.
//
// The engine is a WebAssembly module inside the package, so there is no C
// compiler and no shared library to install.
package glassform

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"image"
	"image/draw"
	"math"
	"strings"
	"sync"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
)

//go:generate ./build-wasm.sh

//go:embed glassform.wasm
var module []byte

const errorSize = 512

type engine struct {
	runtime  wazero.Runtime
	compiled wazero.CompiledModule
}

var load = sync.OnceValues(func() (engine, error) {
	ctx := context.Background()
	runtime := wazero.NewRuntime(ctx)
	compiled, err := runtime.CompileModule(ctx, module)
	return engine{runtime, compiled}, err
})

// Render draws the glass of a JSON scene onto RGBA pixels, in place. Colours are
// 8-bit sRGB and not premultiplied. It is safe to call from several goroutines.
func Render(pixels []byte, width, height int, scene string) error {
	if width < 0 || height < 0 || uint64(len(pixels)) != uint64(width)*uint64(height)*4 || len(pixels) > math.MaxInt32 {
		return fmt.Errorf("glassform: the pixel buffer has %d bytes, which does not fit %d x %d x 4", len(pixels), width, height)
	}
	if strings.ContainsRune(scene, 0) {
		return errors.New("glassform: invalid scene: it holds a zero byte")
	}
	if len(pixels) == 0 {
		return nil
	}
	wasm, err := load()
	if err != nil {
		return fmt.Errorf("glassform: %w", err)
	}
	// Every call gets its own instance, and with it its own memory.
	ctx := context.Background()
	instance, err := wasm.runtime.InstantiateModule(ctx, wasm.compiled, wazero.NewModuleConfig().WithName(""))
	if err != nil {
		return fmt.Errorf("glassform: %w", err)
	}
	defer instance.Close(ctx)

	memory := instance.Memory()
	pixelsAt, err := put(ctx, instance, pixels)
	if err != nil {
		return err
	}
	sceneAt, err := put(ctx, instance, append([]byte(scene), 0))
	if err != nil {
		return err
	}
	errorAt, err := put(ctx, instance, make([]byte, errorSize))
	if err != nil {
		return err
	}
	result, err := instance.ExportedFunction("glassform_render").Call(ctx,
		uint64(pixelsAt), uint64(len(pixels)), uint64(width), uint64(height), uint64(sceneAt), uint64(errorAt), errorSize)
	if err != nil {
		return fmt.Errorf("glassform: %w", err)
	}
	if api.DecodeI32(result[0]) != 0 {
		message, _ := memory.Read(errorAt, errorSize)
		text, _, _ := strings.Cut(string(message), "\x00")
		return errors.New("glassform: " + text)
	}
	drawn, ok := memory.Read(pixelsAt, uint32(len(pixels)))
	if !ok {
		return errors.New("glassform: the result is out of reach")
	}
	copy(pixels, drawn)
	return nil
}

// put copies bytes into the memory of an instance and returns their address.
func put(ctx context.Context, instance api.Module, data []byte) (uint32, error) {
	result, err := instance.ExportedFunction("glassform_alloc").Call(ctx, uint64(len(data)))
	if err != nil {
		return 0, fmt.Errorf("glassform: %w", err)
	}
	at := api.DecodeU32(result[0])
	if at == 0 || !instance.Memory().Write(at, data) {
		return 0, errors.New("glassform: the image does not fit in memory")
	}
	return at, nil
}

// RenderImage returns a copy of an image with the glass of a JSON scene on it.
func RenderImage(source image.Image, scene string) (*image.NRGBA, error) {
	size := source.Bounds().Size()
	result := image.NewNRGBA(image.Rect(0, 0, size.X, size.Y))
	draw.Draw(result, result.Bounds(), source, source.Bounds().Min, draw.Src)
	return result, Render(result.Pix, size.X, size.Y, scene)
}
