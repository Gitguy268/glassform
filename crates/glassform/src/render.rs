//! Draws the glass: the steps of `nativeGlass()` in `packages/core/src/shaders.ts`.
use crate::Error;
use crate::blur::{Plane, for_rows};
use crate::laws::{Recipe, Shading, Tint, luma, mix, tint_matrix};
use crate::recipe;
use crate::scene::{Appearance, Scene, Shape, Variant, parse_color};
use crate::sdf::Field;
use std::{f32::consts::FRAC_PI_2, sync::Arc};

/// The numbers behind the look. The default is what macOS draws.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Style {
    pub regular_light: Recipe,
    pub regular_dark: Recipe,
    pub clear: Recipe,
    pub shading: Shading,
}

impl Default for Style {
    fn default() -> Self {
        Self { regular_light: recipe::REGULAR_LIGHT, regular_dark: recipe::REGULAR_DARK, clear: recipe::CLEAR, shading: recipe::SHADING }
    }
}

/// Draws the glass of a scene onto RGBA pixels, in place.
pub fn render(pixels: &mut [u8], width: usize, height: usize, scene: &Scene) -> Result<(), Error> {
    render_with(pixels, width, height, scene, &Style::default())
}

/// Like [`render`], with your own numbers.
pub fn render_with(pixels: &mut [u8], width: usize, height: usize, scene: &Scene, style: &Style) -> Result<(), Error> {
    let expected = width.checked_mul(height).and_then(|n| n.checked_mul(4)).unwrap_or(usize::MAX);
    if pixels.len() != expected {
        return Err(Error::Size { expected, actual: pixels.len() });
    }
    let scale = scene.validate(width)?;
    let visible: Vec<&Shape> = scene.shapes.iter().filter(|s| s.w > 0.0 && s.h > 0.0 && s.variant != Variant::Identity).collect();
    // Only neighbours of the same glass melt together, and only when asked to.
    let same = |a: &&Shape, b: &&Shape| scene.spacing.is_some() && a.variant == b.variant && a.tint == b.tint;
    for shapes in visible.chunk_by(same) {
        Glass::new(shapes, scene, style, scale)?.draw(pixels, width, height);
    }
    Ok(())
}

/// One piece of glass: a shape, or a few that melt together.
pub(crate) struct Glass<'a> {
    pub(crate) field: Field,
    recipe: &'a Recipe,
    shading: &'a Shading,
    tint: Tint,
    tint_alpha: f32,
    dark: bool,
    /// Pixels per point.
    scale: f32,
}

/// The backdrop, its blurred versions and the blurred shadow, for one part of the image.
pub(crate) struct Layers {
    pub(crate) scene: Arc<Plane<3>>,
    pub(crate) body: Arc<Plane<3>>,
    pub(crate) wide: Arc<Plane<3>>,
    pub(crate) shadow: Option<Plane<1>>,
}

impl<'a> Glass<'a> {
    pub(crate) fn new(shapes: &[&Shape], scene: &Scene, style: &'a Style, scale: f32) -> Result<Self, Error> {
        let clear = shapes[0].variant == Variant::Clear;
        let dark = scene.appearance == Appearance::Dark;
        let recipe = match (clear, dark) {
            (true, _) => &style.clear,
            (_, false) => &style.regular_light,
            (_, true) => &style.regular_dark,
        };
        let color = shapes[0].tint.as_deref().map_or(Ok([0.0; 4]), parse_color)?;
        Ok(Self {
            field: Field::new(shapes, recipe, scene.spacing.unwrap_or(0.0), scale),
            recipe,
            shading: &style.shading,
            tint: tint_matrix([color[0], color[1], color[2]], dark && !clear),
            tint_alpha: color[3],
            dark: dark && !clear,
            scale,
        })
    }

    fn draw(&self, pixels: &mut [u8], width: usize, height: usize) {
        let recipe = self.recipe;
        let regular = recipe.extend != 0.0;
        // The shadow and the widest blur decide how far around the glass to look.
        let reach = if regular { recipe.shadow_blur.max(1.77 * self.shading.spill_sigma + recipe.blur) + 16.0 } else { recipe.blur + 16.0 } * self.scale;
        let [left, top, right, bottom] = self.field.bounds();
        // Whole blocks of 64 pixels, so the halved images line up with those of the full picture.
        let low = |v: f32| ((v - reach).max(0.0) as usize) & !63;
        let high = |v: f32, size: usize| ((v + reach).max(0.0) as usize).next_multiple_of(64).min(size);
        let (x0, y0, x1, y1) = (low(left), low(top), high(right, width), high(bottom, height));
        if x0 >= x1 || y0 >= y1 {
            return;
        }
        let (w, h) = (x1 - x0, y1 - y0);
        let position = |x: usize, y: usize| [(x0 + x) as f32 + 0.5, (y0 + y) as f32 + 0.5];

        let source: &[u8] = pixels;
        let scene = Arc::new(Plane::<3>::from_rows(w, h, |y, row| {
            let start = ((y0 + y) * width + x0) * 4;
            for (pixel, out) in source[start..start + w * 4].as_chunks::<4>().0.iter().zip(row) {
                *out = [pixel[0], pixel[1], pixel[2]].map(|v| f32::from(v) / 255.0);
            }
        }));
        let wide = Arc::new(scene.blur(recipe.blur * self.scale));
        let body = if self.field.optics.growth > 0.0 { Arc::new(scene.blur(recipe.body_blur * self.scale)) } else { Arc::clone(&wide) };
        let shadow = self.shadow(w, h, position);
        let layers = Layers { scene, body, wide, shadow };

        for_rows(&mut pixels[y0 * width * 4..y1 * width * 4], width * 4, |y, row| {
            for (x, out) in row[x0 * 4..x1 * 4].as_chunks_mut::<4>().0.iter_mut().enumerate() {
                if let Some(color) = self.shade(&layers, x, y, position(x, y)) {
                    for (byte, value) in out.iter_mut().zip(color) {
                        *byte = (value.clamp(0.0, 1.0) * 255.0).round() as u8;
                    }
                }
            }
        });
    }

    /// Blurred shadow, before its opacity.
    pub(crate) fn shadow(&self, width: usize, height: usize, position: impl Fn(usize, usize) -> [f32; 2] + Sync) -> Option<Plane<1>> {
        let recipe = self.recipe;
        if recipe.shadow_opacity <= 0.0 || recipe.shadow_base + recipe.shadow_growth <= 0.0 {
            return None;
        }
        let mask = Plane::<1>::from_rows(width, height, |y, row| {
            for (x, out) in row.iter_mut().enumerate() {
                let [px, py] = position(x, y);
                let field = self.field.sample([px, py - recipe.shadow_offset * self.scale]);
                let feather = (field.normal[0].abs() + field.normal[1].abs()).max(0.75);
                let t = (field.distance / feather).clamp(0.0, 1.0);
                out[0] = (1.0 - t * t * (3.0 - 2.0 * t)) * (recipe.shadow_base + recipe.shadow_growth * self.field.optics.growth);
            }
        });
        Some(mask.blur(recipe.shadow_blur * (1.0 + 5.0 * self.field.optics.growth) / 6.0 * self.scale))
    }

    /// Wide average of the surroundings: two rings of six taps in the wide blur.
    fn spill(&self, wide: &Plane<3>, x: f32, y: f32) -> [f32; 3] {
        let mut sum = [0.0; 3];
        for i in 0..12 {
            let (sin, cos) = (i as f32 * FRAC_PI_2 / 3.0).sin_cos();
            let radius = if i % 2 == 0 { 0.75 } else { 1.77 } * self.shading.spill_sigma * self.scale;
            let tap = wide.sample(x + radius * cos, y + radius * sin);
            sum = [0, 1, 2].map(|c| sum[c] + tap[c] / 12.0);
        }
        sum
    }

    fn tinted(&self, color: [f32; 3]) -> [f32; 3] {
        let gray = luma(color);
        [0, 1, 2].map(|c| {
            let base = if self.tint.per_channel { color[c] } else { gray };
            mix(color[c], base * self.tint.slope[c] + self.tint.offset[c], self.tint_alpha).clamp(0.0, 1.0)
        })
    }

    /// Colour of one pixel, or nothing where the picture stays as it is.
    pub(crate) fn shade(&self, layers: &Layers, x: usize, y: usize, pos: [f32; 2]) -> Option<[f32; 3]> {
        let (recipe, shading, scale) = (self.recipe, self.shading, self.scale);
        let index = y * layers.scene.width + x;
        let scene = layers.scene.data[index];
        let field = self.field.sample(pos);
        let depth = -field.distance / scale;
        let shadow = layers.shadow.as_ref().map_or(0.0, |s| (s.data[index][0] * recipe.shadow_opacity).clamp(0.0, 1.0));
        let mut around = scene.map(|c| c * (1.0 - shadow));
        if depth < -2.0 {
            return (shadow > 0.0).then_some(around);
        }

        // Lens: the rim of a sphere, strongest at the edge and flat past its height.
        let optics = self.field.optics;
        let u = (1.0 - depth / optics.height.max(1e-4)).clamp(0.0, 1.0);
        let bend = optics.amount * scale * (1.0 - (1.0 - u * u).max(0.0).sqrt());
        let (cx, cy) = (x as f32 + 0.5 - field.normal[0] * bend, y as f32 + 0.5 - field.normal[1] * bend);
        let spread = shading.sharp_blur * scale;
        let taps = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)].map(|(dx, dy)| layers.scene.sample(cx + dx * spread, cy + dy * spread));
        let body = layers.body.sample(cx, cy);
        let body_mix = recipe.body_mix + optics.growth;
        let mut backdrop = [0, 1, 2].map(|c| mix(0.25 * (taps[0][c] + taps[1][c] + taps[2][c] + taps[3][c]), body[c], body_mix));
        // macOS mixes in what lies just outside, in the last point before the edge.
        let outer = recipe.outer * (1.0 - depth).clamp(0.0, 1.0);
        if outer > 0.0 {
            let v = (1.0 - depth / optics.outer_reach).clamp(0.0, 1.0);
            let bend = optics.outer_reach * scale * (1.0 - (1.0 - v * v).max(0.0).sqrt());
            let tap = layers.scene.sample(x as f32 + 0.5 + field.normal[0] * bend, y as f32 + 0.5 + field.normal[1] * bend);
            backdrop = [0, 1, 2].map(|c| mix(backdrop[c], tap[c], outer));
        }
        if recipe.extend != 0.0 {
            // Regular glass: lighten or darken by a wide blur that is not refracted.
            let wide = layers.wide.data[index];
            backdrop = [0, 1, 2].map(|c| {
                let extended = if recipe.extend > 0.0 { backdrop[c].max(wide[c]) } else { backdrop[c].min(wide[c]) };
                mix(mix(backdrop[c], extended, shading.extend_share), wide[c], shading.wide_share)
            });
            if optics.growth > 0.0 {
                let spill = self.spill(&layers.wide, x as f32 + 0.5, y as f32 + 0.5);
                backdrop = [0, 1, 2].map(|c| mix(backdrop[c], spill[c], optics.growth * recipe.spill));
            }
        }

        let brightness = luma(backdrop).max(0.0);
        let (level, chroma) = recipe.face(shading, &optics, brightness);
        let mut face = backdrop.map(|c| level + (c - brightness) * chroma);
        if recipe.ring > 0.0 {
            let ring = self.field.sample([pos[0], pos[1] - shading.ring_offset * scale]).distance / scale;
            face = face.map(|c| c * (1.0 - recipe.ring * (-ring * ring / shading.ring_falloff).exp()));
        }
        let plain = face.map(|c| c.clamp(0.0, 1.0));
        let face = self.tinted(plain);

        // Rim light from above and below: a bright line on the edge and a glow inside it.
        let angle = field.normal[1].abs().clamp(0.0, 1.0).acos() / FRAC_PI_2;
        let line = recipe.line_gain * ((shading.line_width - depth) * scale + 0.5).clamp(0.0, 1.0) * (1.0 - angle).max(0.0).powf(shading.line_power);
        let lobe = ((angle * recipe.glow_spread).min(1.0) * FRAC_PI_2).cos();
        let glow = (recipe.glow * (-depth.max(0.0) / recipe.glow_depth).exp() - recipe.glow_floor).max(0.0) * lobe * lobe;
        let lift = luma(face) * recipe.rim[1] + recipe.rim[2];
        let interior = face.map(|c| mix(c, c * recipe.rim[0] + lift, line + glow).clamp(0.0, 1.0));

        // Dark hairline just outside the edge, where the rim light is weakest.
        let side = ((angle * shading.hairline_spread).min(1.0) * FRAC_PI_2).sin();
        let side = mix(side * side, 1.0, recipe.hairline_base);
        let mut hairline = [0, 1, 2].map(|c| mix(around[c], (around[c] * (1.0 - recipe.hairline_fade) - recipe.hairline_depth).max(0.0), side));
        // The tint covers it too, except on dark glass.
        if !self.dark {
            hairline = self.tinted(hairline);
        }
        let ring = ((depth + shading.hairline_width) * scale + 0.5).clamp(0.0, 1.0);
        around = [0, 1, 2].map(|c| mix(around[c], hairline[c], ring));
        let coverage = (depth * scale + 0.5).clamp(0.0, 1.0);
        Some([0, 1, 2].map(|c| mix(around[c], interior[c], coverage)))
    }
}
