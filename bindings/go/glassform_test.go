package glassform

import (
	"image"
	"image/color"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

// The cases come from `cargo run --release --example scenes ... --raw` (see bindings/test.sh).
func TestMatchesRust(t *testing.T) {
	folder := os.Getenv("GLASSFORM_CASES")
	if folder == "" {
		t.Skip("GLASSFORM_CASES is not set")
	}
	scenes, _ := filepath.Glob(filepath.Join(folder, "*.json"))
	if len(scenes) != 41 {
		t.Fatalf("%d cases instead of 41", len(scenes))
	}
	read := func(name string) []byte {
		data, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	for _, name := range scenes {
		base := strings.TrimSuffix(name, ".json")
		t.Run(filepath.Base(base), func(t *testing.T) {
			t.Parallel()
			pixels, expected := read(base+".in"), read(base+".out")
			if err := Render(pixels, 720, 480, string(read(name))); err != nil {
				t.Fatal(err)
			}
			for i := range pixels {
				if d := int(pixels[i]) - int(expected[i]); d < -1 || d > 1 {
					t.Fatalf("byte %d is %d instead of %d", i, pixels[i], expected[i])
				}
			}
		})
	}
}

func TestErrors(t *testing.T) {
	pixels := make([]byte, 40*20*4)
	for name, err := range map[string]error{
		"broken JSON": Render(pixels, 40, 20, "{"),
		"wrong size":  Render(pixels, 41, 20, "{}"),
		"negative":    Render(pixels, -40, -20, "{}"),
		"bad colour":  Render(pixels, 40, 20, `{"shapes":[{"w":9,"h":9,"tint":"blue"}]}`),
		"zero byte":   Render(pixels, 40, 20, "{}\x00"),
	} {
		if err == nil || !strings.HasPrefix(err.Error(), "glassform: ") {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := Render(nil, 0, 0, "{}"); err != nil {
		t.Error(err)
	}
}

func TestRenderImage(t *testing.T) {
	source := image.NewGray(image.Rect(10, 10, 110, 70))
	var group sync.WaitGroup
	for range 4 {
		group.Go(func() {
			result, err := RenderImage(source, `{"shapes":[{"x":20,"y":20,"w":60,"h":20}]}`)
			if err != nil {
				t.Error(err)
				return
			}
			if result.Bounds() != image.Rect(0, 0, 100, 60) || result.At(50, 30) == (color.NRGBA{A: 255}) || result.At(1, 1) != (color.NRGBA{A: 255}) {
				t.Error("the glass is not where it should be")
			}
		})
	}
	group.Wait()
}

func BenchmarkRender(b *testing.B) {
	pixels := make([]byte, 720*480*4)
	for b.Loop() {
		if err := Render(pixels, 720, 480, `{"size":[360,240],"shapes":[{"x":70,"y":86,"w":220,"h":68}]}`); err != nil {
			b.Fatal(err)
		}
	}
}
