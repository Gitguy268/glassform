//! The scene format, shared with `fidelity/scenes.json`. Lengths are in points.
use crate::Error;
use serde::Deserialize;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Appearance {
    #[default]
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Variant {
    #[default]
    Regular,
    Clear,
    /// Draws nothing.
    Identity,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Outline {
    #[default]
    Capsule,
    Circle,
    Rect,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq)]
#[serde(default)]
pub struct Shape {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub shape: Outline,
    /// Corner radius of a `rect`, 16 when left out.
    pub radius: Option<f32>,
    /// 0 = circular corners, 0.6 = Apple's continuous corner (the default).
    pub smoothing: Option<f32>,
    pub variant: Variant,
    /// `#rgb`, `#rrggbb` or `#rrggbbaa`; alpha is the strength of the tint.
    pub tint: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq)]
#[serde(default)]
pub struct Scene {
    /// Size of the image in points. Sets the scale; the image may have more pixels.
    pub size: Option<[f32; 2]>,
    /// Pixels per point, when `size` is left out. 1 by default, 2 for Retina screenshots.
    pub scale: Option<f32>,
    pub appearance: Appearance,
    /// Shapes closer than this melt together. Without it every shape stays on its own.
    pub spacing: Option<f32>,
    pub shapes: Vec<Shape>,
}

impl Scene {
    pub fn from_json(json: &str) -> Result<Self, Error> {
        serde_json::from_str(json).map_err(|error| Error::Scene(error.to_string()))
    }

    /// Pixels per point for an image of this width; checks every number on the way.
    pub(crate) fn validate(&self, width: usize) -> Result<f32, Error> {
        let bad = |what: &str| Err(Error::Scene(what.to_string()));
        let limit = |value: f32| value.is_finite() && value.abs() <= 1e6;
        for shape in &self.shapes {
            if ![shape.x, shape.y, shape.w, shape.h, shape.radius.unwrap_or(0.0), shape.smoothing.unwrap_or(0.0)].into_iter().all(limit) {
                return bad("a shape has a number that is too large");
            }
            if let Some(tint) = &shape.tint {
                parse_color(tint)?;
            }
        }
        if !limit(self.spacing.unwrap_or(0.0)) {
            return bad("spacing is too large");
        }
        let scale = match self.size {
            Some([w, _]) => width as f32 / w,
            None => self.scale.unwrap_or(1.0),
        };
        if !(0.05..=64.0).contains(&scale) {
            return bad("the scale must be between 0.05 and 64 pixels per point");
        }
        Ok(scale)
    }
}

impl Shape {
    pub(crate) fn corner_radius(&self) -> f32 {
        match self.shape {
            Outline::Rect => self.radius.unwrap_or(16.0).max(0.0),
            _ => self.w.min(self.h) / 2.0,
        }
    }
}

/// `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` as numbers from 0 to 1.
pub fn parse_color(color: &str) -> Result<[f32; 4], Error> {
    let hex = color.trim().trim_start_matches('#');
    let digits: Option<Vec<u32>> = hex.chars().map(|c| c.to_digit(16)).collect();
    let bytes: Vec<u32> = match digits {
        Some(d) if d.len() == 3 || d.len() == 4 => d.iter().map(|v| v * 17).collect(),
        Some(d) if d.len() == 6 || d.len() == 8 => d.chunks(2).map(|v| v[0] * 16 + v[1]).collect(),
        _ => return Err(Error::Scene(format!("unsupported colour {color:?}"))),
    };
    let channel = |i: usize| bytes.get(i).map_or(1.0, |v| *v as f32 / 255.0);
    Ok([channel(0), channel(1), channel(2), channel(3)])
}
