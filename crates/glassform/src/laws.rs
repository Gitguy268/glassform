//! How the glass depends on the size, corner and tint of a shape. These are the
//! laws of `packages/core/src/native-glass.ts`; `spec/vectors.json` checks them.
use crate::recipe::*;

pub const LUMA: [f32; 3] = [0.2126, 0.7152, 0.0722];

pub fn luma(c: [f32; 3]) -> f32 {
    c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2]
}

pub fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

/// Numbers of one kind of glass. Field meanings are documented in native-glass.ts.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Recipe {
    pub amount_per_size: f32,
    pub height_per_size: f32,
    pub body_blur: f32,
    pub body_mix: f32,
    pub extend: f32,
    pub fill: f32,
    pub chroma_boost: f32,
    pub cap_gain: f32,
    pub cap_drop: f32,
    pub spill: f32,
    pub lift: [f32; 4],
    pub rim: [f32; 3],
    pub hairline_base: f32,
    pub ring: f32,
    pub shadow_base: f32,
    pub shadow_growth: f32,
    pub blur: f32,
    pub max_amount: f32,
    pub max_height: f32,
    pub saturation: f32,
    pub white_level: f32,
    pub black_level: f32,
    pub face_max_luma: f32,
    pub glow: f32,
    pub glow_depth: f32,
    pub glow_floor: f32,
    pub glow_spread: f32,
    pub line_gain: f32,
    pub outer: f32,
    pub hairline_fade: f32,
    pub hairline_depth: f32,
    pub shadow_opacity: f32,
    pub shadow_offset: f32,
    pub shadow_blur: f32,
}

/// Numbers shared by every kind of glass.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shading {
    pub sharp_blur: f32,
    pub spill_sigma: f32,
    pub extend_share: f32,
    pub wide_share: f32,
    pub cap_power: f32,
    pub ring_offset: f32,
    pub ring_falloff: f32,
    pub line_width: f32,
    pub line_power: f32,
    pub hairline_spread: f32,
    pub hairline_width: f32,
}

/// Lens strength and depth in points, growth 0..1, luma cap and direction fan of one shape.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Optics {
    pub amount: f32,
    pub height: f32,
    pub growth: f32,
    pub cap: f32,
    pub fan: f32,
    /// Strength of the outward refraction at the edge, in points.
    pub outer_reach: f32,
}

impl Recipe {
    /// Optics of a group of shapes. Its lens fits the smallest one; brightness and spill follow the largest.
    pub fn optics(&self, smallest: f32, size: f32) -> Optics {
        let max_luma = self.face_max_luma - self.cap_drop * ((size - 64.0) / 40.0).clamp(0.0, 1.0);
        let regular = self.extend != 0.0;
        Optics {
            amount: (self.amount_per_size * smallest).min(self.max_amount),
            height: (self.height_per_size * smallest).min(self.max_height),
            growth: if regular { ((size - 64.0) / 96.0).clamp(0.0, 1.0) } else { 0.0 },
            cap: (1.0 - max_luma).max(0.0) * self.cap_gain,
            fan: if regular && size > 64.0 { 0.5 } else { 0.0 },
            outer_reach: (smallest / 4.0).max(16.0),
        }
    }

    /// How glass recolours its backdrop: brightness and colour gain at a backdrop brightness.
    pub fn face(&self, shading: &Shading, optics: &Optics, luma: f32) -> (f32, f32) {
        let range = self.white_level - self.black_level;
        let keep = 1.0 - optics.cap * luma.powf(shading.cap_power);
        let filled = mix((self.black_level + luma * range) * keep, 1.0, self.fill);
        let [a, b, c, d] = self.lift;
        (
            filled + optics.growth * (a + (b + c * filled) * filled),
            self.saturation * range * (1.0 - self.fill) * self.chroma_boost * keep * (1.0 + optics.growth * d),
        )
    }
}

/// `slope * luma + offset` per channel, or `slope * channel + offset` for greys.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tint {
    pub slope: [f32; 3],
    pub offset: [f32; 3],
    pub per_channel: bool,
}

fn tint_lookup(table: &TintTable, saturation: f32, value: f32) -> f32 {
    let column = (value.max(0.5) - 0.5) * 8.0;
    let c = (column as usize).min(3);
    let at = |row: usize| mix(table[row][c], table[row][c + 1], column - c as f32);
    let position = (saturation * 8.0 - 1.0).max(0.0);
    let r = (position as usize).min(6);
    mix(at(r), at(r + 1), position - r as f32) / 1000.0 * (value * 2.0).min(1.0)
}

pub fn tint_matrix(tint: [f32; 3], dark: bool) -> Tint {
    let max = tint[0].max(tint[1]).max(tint[2]);
    let min = tint[0].min(tint[1]).min(tint[2]);
    if max - min < 1.0 / 512.0 {
        let offset = -0.25 + 1.1765 * max + 0.011 * max * max;
        return Tint { slope: [0.3125; 3], offset: [offset; 3], per_channel: true };
    }
    let saturation = (max - min) / max;
    let ends = |high: &TintTable, low: &TintTable, half: f32| {
        let hi = tint_lookup(high, saturation, max);
        let lo = tint_lookup(low, saturation, max);
        tint.map(|channel| {
            let f = (channel - min) / (max - min);
            mix(lo, hi, f) + (half - (hi + lo) / 2.0) * 4.0 * f * (1.0 - f)
        })
    };
    let (black, white) = if dark {
        (ends(&DARK_BLACK_MAX, &DARK_BLACK_MIN, max * (0.985 - 0.495 * saturation)), ends(&DARK_WHITE_MAX, &DARK_WHITE_MIN, max * (1.14 - 0.568 * saturation)))
    } else {
        (ends(&LIGHT_BLACK_MAX, &LIGHT_BLACK_MIN, max * (0.53 - 0.264 * saturation)), tint)
    };
    Tint { slope: [0, 1, 2].map(|i| white[i] - black[i]), offset: black, per_channel: false }
}

/// A corner drawn as `|x/ex|^px + |y/ey|^py = 1`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Corner {
    pub radius: f32,
    /// How far each axis is smoothed: 0 = arc, 1 = Apple's corner.
    pub smoothing: [f32; 2],
    pub extent: [f32; 2],
    pub exponent: [f32; 2],
}

/// The corner that fits a shape, from its half size.
pub fn resolve_corner(half: [f32; 2], radius: f32, smoothing: f32) -> Corner {
    let radius = radius.min(half[0]).min(half[1]).max(0.001);
    let smoothing = half.map(|h| (smoothing.clamp(0.0, 1.0) / 0.6).min((h / radius - 1.0).max(0.0) / CORNER_REACH_GAIN));
    let both = smoothing[0] * smoothing[1];
    Corner {
        radius,
        smoothing,
        extent: smoothing.map(|own| radius * (1.0 + CORNER_EXTENT_GAIN * own + CORNER_EXTENT_BOTH * both)),
        exponent: [0, 1].map(|i| 2.0 + CORNER_EXPONENT_GAIN * smoothing[i] + CORNER_EXPONENT_BOTH * both + CORNER_EXPONENT_OTHER * smoothing[1 - i]),
    }
}
