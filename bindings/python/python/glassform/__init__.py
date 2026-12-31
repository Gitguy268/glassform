"""Apple-style liquid glass drawn onto images.

>>> import glassform
>>> scene = {"shapes": [{"x": 40, "y": 60, "w": 240, "h": 80, "tint": "#0a84ff"}]}
>>> pixels = glassform.render_rgba(bytes(320 * 200 * 4), 320, 200, scene)
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, Mapping, overload

from . import _glassform

if TYPE_CHECKING:
    import numpy
    from PIL import Image

__all__ = ["render", "render_rgba"]

Scene = Mapping[str, Any] | str


def render_rgba(pixels: bytes, width: int, height: int, scene: Scene) -> bytes:
    """Draw a scene onto RGBA bytes and return the result. Raises ValueError on bad input."""
    text = scene if isinstance(scene, str) else json.dumps(scene)
    return _glassform.render_rgba(pixels, width, height, text)


@overload
def render(image: Image.Image, scene: Scene) -> Image.Image: ...
@overload
def render(image: numpy.ndarray, scene: Scene) -> numpy.ndarray: ...


def render(image, scene):
    """Return a copy of an image with the glass of a scene on it.

    Takes a Pillow image, or a NumPy array of uint8 with shape (height, width, 3 or 4).
    The result has the same type. Pillow images that are not RGBA come back as RGB.
    """
    if hasattr(image, "convert"):
        from PIL import Image

        source = image.convert("RGBA")
        result = Image.frombytes("RGBA", source.size, render_rgba(source.tobytes(), *source.size, scene))
        return result if image.mode == "RGBA" else result.convert("RGB")
    if hasattr(image, "__array_interface__"):
        import numpy

        if image.dtype != numpy.uint8 or image.ndim != 3 or image.shape[2] not in (3, 4):
            raise ValueError("the array must be uint8 with shape (height, width, 3 or 4)")
        height, width, channels = image.shape
        source = image if channels == 4 else numpy.dstack([image, numpy.full((height, width), 255, numpy.uint8)])
        result = numpy.frombuffer(bytearray(render_rgba(source.tobytes(), width, height, scene)), numpy.uint8)
        return result.reshape(height, width, 4)[:, :, :channels]
    raise TypeError(f"expected a Pillow image or a NumPy array, not {type(image).__name__}")
