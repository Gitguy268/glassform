import os
from pathlib import Path

import glassform
import numpy
import pytest
from PIL import Image

SCENE = {"shapes": [{"x": 20, "y": 20, "w": 60, "h": 20}]}
# Written by `cargo run --release --example scenes ... --raw` (see bindings/test.sh).
CASES = sorted(Path(os.environ.get("GLASSFORM_CASES", "/nonexistent")).glob("*.json"))


def test_has_every_case():
    if "GLASSFORM_CASES" in os.environ:
        assert len(CASES) == 41


@pytest.mark.parametrize("case", CASES, ids=lambda case: case.stem)
def test_matches_rust(case):
    drawn = glassform.render_rgba(case.with_suffix(".in").read_bytes(), 720, 480, case.read_text())
    assert drawn == case.with_suffix(".out").read_bytes()


@pytest.mark.parametrize("mode", ["RGBA", "RGB", "L", "P"])
def test_pillow(mode):
    image = Image.new(mode, (100, 60))
    drawn = glassform.render(image, SCENE)
    assert drawn.size == image.size and drawn.mode == ("RGBA" if mode == "RGBA" else "RGB")
    assert max(drawn.getpixel((50, 30))) > 50 and max(drawn.getpixel((1, 1))[:3]) == 0
    assert image.getextrema() == Image.new(mode, (100, 60)).getextrema()


@pytest.mark.parametrize("channels", [3, 4])
def test_numpy(channels):
    image = numpy.zeros((60, 100, channels), numpy.uint8)
    drawn = glassform.render(image, SCENE)
    assert drawn.shape == image.shape and drawn[30, 50].max() > 50 and image.max() == 0
    drawn[0, 0] = 1  # the result is writable
    # A view with gaps between its rows gives the same picture.
    wide = numpy.zeros((60, 200, channels), numpy.uint8)
    assert (glassform.render(wide[:, ::2], SCENE)[1:] == drawn[1:]).all()


def test_errors():
    pixels = bytes(100 * 60 * 4)
    for arguments in [(pixels, 101, 60, SCENE), (pixels, 100, 60, "{"), (pixels, 100, 60, {"shapes": [{"tint": "blue", "w": 9, "h": 9}]})]:
        with pytest.raises(ValueError):
            glassform.render_rgba(*arguments)
    with pytest.raises(OverflowError):
        glassform.render_rgba(pixels, -100, -60, SCENE)
    with pytest.raises(ValueError):
        glassform.render(numpy.zeros((60, 100), numpy.uint8), SCENE)
    with pytest.raises(TypeError):
        glassform.render("photo.png", SCENE)
