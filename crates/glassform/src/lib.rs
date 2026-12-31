//! Apple-style liquid glass drawn onto an image, on the CPU.
//!
//! ```
//! let (width, height) = (320, 200);
//! let mut pixels = vec![128u8; width * height * 4]; // RGBA
//! let scene = r##"{ "shapes": [{ "x": 40, "y": 60, "w": 240, "h": 80, "shape": "capsule", "tint": "#0a84ff" }] }"##;
//! glassform::render_json(&mut pixels, width, height, scene)?;
//! # Ok::<(), glassform::Error>(())
//! ```
//!
//! The recipe is the one the web renderers use, so the result is the same
//! picture. Pixels are 8-bit sRGB RGBA; alpha is left as it is.
mod blur;
mod laws;
mod recipe;
mod render;
mod scene;
mod sdf;

pub use laws::{Optics, Recipe, Shading, Tint, resolve_corner, tint_matrix};
pub use render::{Style, render, render_with};
pub use scene::{Appearance, Outline, Scene, Shape, Variant, parse_color};

/// What can be wrong with the input.
#[derive(Clone, Debug, PartialEq)]
pub enum Error {
    /// The pixel buffer does not hold `width * height * 4` bytes.
    Size { expected: usize, actual: usize },
    /// The scene is not valid JSON, or holds a value that cannot be drawn.
    Scene(String),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Size { expected, actual } => write!(f, "the pixel buffer has {actual} bytes, expected {expected} (width * height * 4)"),
            Error::Scene(message) => write!(f, "invalid scene: {message}"),
        }
    }
}

impl std::error::Error for Error {}

/// Draws the glass of a JSON scene onto RGBA pixels, in place.
pub fn render_json(pixels: &mut [u8], width: usize, height: usize, scene: &str) -> Result<(), Error> {
    render(pixels, width, height, &Scene::from_json(scene)?)
}
