# glassform for Python

Draws Apple-style liquid glass onto Pillow images and NumPy arrays. The engine is written in Rust and runs on the CPU.

## Install

```sh
pip install "glassform @ git+https://github.com/Gitguy268/glassform#subdirectory=bindings/python"
```

This compiles the engine, so it needs [Rust](https://rustup.rs). The [latest release](https://github.com/Gitguy268/glassform/releases/tag/latest) has wheels that do not. Python 3.10 or newer.

## Use

```python
import glassform
from PIL import Image

photo = Image.open("photo.png")
scene = {"shapes": [{"x": 40, "y": 60, "w": 240, "h": 80, "tint": "#0a84ff"}]}
glassform.render(photo, scene).save("out.png")
```

`render` also takes a NumPy array of `uint8` with shape (height, width, 3 or 4). `render_rgba(pixels, width, height, scene)` works on plain bytes and needs neither library. Bad input raises `ValueError`.

The scene format is described in the [Rust README](../../crates/glassform/README.md#scene).
