//! Signed distance to a group of shapes that melt together, as in
//! `packages/core/src/shaders.ts` (liquid-dom's smooth union, MIT).
use crate::laws::{Corner, Optics, Recipe, mix, resolve_corner};
use crate::recipe::CORNER_REACH_GAIN;
use crate::scene::Shape;

const EPSILON: f32 = 1e-4;
/// How sharply the melting starts, and the size in points of the cells that measure overlap.
const ACCELERATION: f32 = 0.35;
const CELL_SIZE: f32 = 100.0;

type Vec2 = [f32; 2];

fn length(v: Vec2) -> f32 {
    v[0].hypot(v[1])
}

fn normalize(v: Vec2) -> Vec2 {
    let size = length(v);
    if size < EPSILON { [0.0, -1.0] } else { [v[0] / size, v[1] / size] }
}

fn smoothstep(value: f32) -> f32 {
    let x = value.clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

/// Everything about one shape that does not change per pixel. Lengths are in pixels.
struct Packed {
    center: Vec2,
    half: Vec2,
    corner: Corner,
    fan: f32,
    columns: usize,
    rows: usize,
    /// How much of each cell other shapes cover.
    submersion: Vec<f32>,
}

/// Distance in pixels and direction of the edge.
#[derive(Clone, Copy)]
pub struct Sample {
    pub distance: f32,
    pub normal: Vec2,
    submerged: f32,
}

pub struct Field {
    shapes: Vec<Packed>,
    pub optics: Optics,
    smoothing: f32,
    /// Shapes this many pixels away change nothing.
    far: f32,
}

type Rect = [f32; 4];

fn intersect(a: Rect, b: Rect) -> Rect {
    [a[0].max(b[0]), a[1].max(b[1]), a[2].min(b[2]), a[3].min(b[3])]
}

fn area(r: Rect) -> f32 {
    (r[2] - r[0]).max(0.0) * (r[3] - r[1]).max(0.0)
}

/// Area covered by a set of rectangles.
fn union_area(rects: &[Rect]) -> f32 {
    if rects.len() > 8 {
        return rects.iter().copied().map(area).sum();
    }
    let Some((first, rest)) = rects.split_first() else { return 0.0 };
    let overlaps: Vec<Rect> = rest.iter().map(|r| intersect(*first, *r)).filter(|r| area(*r) > EPSILON).collect();
    area(*first) + union_area(rest) - union_area(&overlaps)
}

/// Distance estimate to the corner |x/ex|^px + |y/ey|^py = 1, and its normal.
fn corner_sample(q: Vec2, extent: Vec2, exponent: Vec2) -> (f32, Vec2) {
    let a = [q[0].max(1e-6) / extent[0], q[1].max(1e-6) / extent[1]];
    let power = [a[0].powf(exponent[0]), a[1].powf(exponent[1])];
    let mean = 0.5 * (exponent[0] + exponent[1]);
    let sum = (power[0] + power[1]).max(1e-6);
    let f = sum.powf(1.0 / mean);
    let slope = [0, 1].map(|i| f / (mean * sum) * exponent[i] * power[i] / a[i] / extent[i]);
    let steepness = length(slope).max(1e-6);
    ((f - 1.0) / steepness, slope.map(|s| s / steepness))
}

/// Exact up to `far` pixels outside the shape; further away it may be too short.
fn round_rect_distance(edge: Vec2, corner: &Corner, far: f32) -> f32 {
    let Corner { radius, smoothing, extent, exponent } = *corner;
    let q = [edge[0] + extent[0], edge[1] + extent[1]];
    let straight = edge[0].max(edge[1]);
    if q[0].min(q[1]) <= 0.0 || straight > far {
        return straight;
    }
    if smoothing[0].max(smoothing[1]) <= 0.0 {
        return length(q) - radius;
    }
    // Walk to the curve and measure the straight distance, so the lens keeps
    // its depth around smoothed corners.
    let mut foot = q;
    let mut outside = 1.0;
    for step in 0..3 {
        let (distance, normal) = corner_sample(foot, extent, exponent);
        if step == 0 {
            outside = distance.signum();
        }
        foot = [foot[0] - distance * normal[0], foot[1] - distance * normal[1]];
    }
    outside * length([q[0] - foot[0], q[1] - foot[1]])
}

impl Packed {
    fn new(shape: &Shape, optics: &Optics, scale: f32) -> Self {
        let half = [shape.w / 2.0, shape.h / 2.0];
        let corner = resolve_corner(half.map(|h| h * scale), shape.corner_radius() * scale, shape.smoothing.unwrap_or(0.6));
        let cells = |length: f32| (length / CELL_SIZE).ceil().clamp(1.0, 12.0) as usize;
        Self {
            center: [(shape.x + half[0]) * scale, (shape.y + half[1]) * scale],
            half: half.map(|h| h * scale),
            corner,
            fan: optics.fan,
            columns: cells(shape.w),
            rows: cells(shape.h),
            submersion: Vec::new(),
        }
    }

    fn rect(&self) -> Rect {
        [self.center[0] - self.half[0], self.center[1] - self.half[1], self.center[0] + self.half[0], self.center[1] + self.half[1]]
    }

    fn measure_submersion(&self, others: &[Rect]) -> Vec<f32> {
        let rect = self.rect();
        let (w, h) = (self.half[0] * 2.0 / self.columns as f32, self.half[1] * 2.0 / self.rows as f32);
        (0..self.rows * self.columns)
            .map(|index| {
                let (x, y) = (rect[0] + (index % self.columns) as f32 * w, rect[1] + (index / self.columns) as f32 * h);
                let cell = [x, y, x + w, y + h];
                let covered: Vec<Rect> = others.iter().map(|r| intersect(cell, *r)).filter(|r| area(*r) > EPSILON).collect();
                (union_area(&covered) / (w * h)).clamp(0.0, 1.0)
            })
            .collect()
    }

    /// Covered share around a point: a small Gaussian over the cells.
    fn submerged(&self, local: Vec2) -> f32 {
        if self.submersion.iter().all(|v| *v == 0.0) {
            return 0.0;
        }
        let grid = [self.columns, self.rows];
        let at = [0, 1].map(|i| ((local[i] / (self.half[i] * 2.0)) + 0.5).clamp(0.0, 1.0) * grid[i] as f32 - 0.5);
        let center = at.map(|v| (v + 0.5).floor());
        let weight = |offset: f32| (-0.5 * offset * offset).exp() * smoothstep((2.5 - offset.abs()) * 2.0);
        let (mut sum, mut total) = (0.0, 0.0);
        for dy in -2..=2 {
            for dx in -2..=2 {
                let cell = [center[0] + dx as f32, center[1] + dy as f32];
                let share = weight(cell[0] - at[0]) * weight(cell[1] - at[1]);
                let [column, row] = [0, 1].map(|i| cell[i].clamp(0.0, (grid[i] - 1) as f32) as usize);
                sum += self.submersion[row * self.columns + column] * share;
                total += share;
            }
        }
        sum / total.max(EPSILON)
    }

    /// Direction macOS bends and lights the glass along: straight out from the
    /// sides, fanning out across the corner box, and turned halfway to the line
    /// from the centre on large regular glass.
    fn normal(&self, local: Vec2) -> Vec2 {
        let side = local.map(|v| if v >= 0.0 { 1.0 } else { -1.0 });
        let reach = self.corner.radius * (1.0 + CORNER_REACH_GAIN * self.corner.smoothing[0].min(self.corner.smoothing[1]));
        let q = [0, 1].map(|i| local[i].abs() - self.half[i] + reach);
        let straight = if q[0].min(q[1]) > 0.0 {
            let n = normalize(q.map(|v| v.max(EPSILON)));
            [side[0] * n[0], side[1] * n[1]]
        } else if q[0] >= q[1] {
            [side[0], 0.0]
        } else {
            [0.0, side[1]]
        };
        normalize([0, 1].map(|i| mix(straight[i], local[i] / self.half[i], self.fan)))
    }

    fn sample(&self, pos: Vec2, far: f32) -> Sample {
        let local = [pos[0] - self.center[0], pos[1] - self.center[1]];
        let edge = [local[0].abs() - self.half[0], local[1].abs() - self.half[1]];
        Sample { distance: round_rect_distance(edge, &self.corner, far), normal: self.normal(local), submerged: self.submerged(local) }
    }
}

fn hard_union(a: Sample, b: Sample) -> Sample {
    if a.distance <= b.distance { a } else { b }
}

fn smooth_union(a: Sample, b: Sample, smoothing: f32) -> Sample {
    // Edges that run the same way do not melt; edges that meet at an angle do.
    let alignment = (a.normal[0] * b.normal[0] + a.normal[1] * b.normal[1]).clamp(-1.0, 1.0);
    let angle = alignment.acos() / std::f32::consts::PI;
    let base = smoothing * (angle + angle * angle - angle * angle * angle).clamp(0.0, 1.0);
    if base <= EPSILON {
        return hard_union(a, b);
    }
    let h = (0.5 + 0.5 * (b.distance - a.distance) / base).clamp(0.0, 1.0);
    let submerged = mix(b.submerged, a.submerged, h);
    let k = base * (1.0 - smoothstep(submerged));
    let progress = if k <= EPSILON { 0.0 } else { (1.0 - (a.distance - b.distance).abs() / k).clamp(0.0, 1.0) };
    if progress <= EPSILON {
        return hard_union(a, b);
    }
    let rest = 1.0 - progress;
    let remapped = (progress - ACCELERATION * progress * rest * rest).clamp(0.0, 1.0);
    let derivative = (0.5 * remapped * (1.0 - ACCELERATION * (rest * rest - 2.0 * progress * rest))).clamp(0.0, 1.0);
    let weight = if a.distance <= b.distance { 1.0 - derivative } else { derivative };
    let blend = |x: f32, y: f32| x * weight + y * (1.0 - weight);
    Sample {
        distance: a.distance.min(b.distance) - k * 0.25 * remapped * remapped,
        normal: normalize([blend(a.normal[0], b.normal[0]), blend(a.normal[1], b.normal[1])]),
        submerged,
    }
}

impl Field {
    pub fn new(shapes: &[&Shape], recipe: &Recipe, spacing: f32, scale: f32) -> Self {
        let sizes = shapes.iter().map(|shape| shape.w.min(shape.h));
        let optics = recipe.optics(sizes.clone().fold(f32::MAX, f32::min), sizes.fold(0.0, f32::max));
        let mut packed: Vec<Packed> = shapes.iter().map(|shape| Packed::new(shape, &optics, scale)).collect();
        let rects: Vec<Rect> = packed.iter().map(Packed::rect).collect();
        for (index, shape) in packed.iter_mut().enumerate() {
            let others: Vec<Rect> = rects.iter().enumerate().filter(|(i, _)| *i != index).map(|(_, r)| *r).collect();
            shape.submersion = shape.measure_submersion(&others);
        }
        let smoothing = spacing.max(0.0) * scale;
        Self { shapes: packed, optics, smoothing, far: 16.0 * scale + smoothing }
    }

    /// Bounds in pixels: left, top, right, bottom.
    pub fn bounds(&self) -> Rect {
        self.shapes
            .iter()
            .map(Packed::rect)
            .fold([f32::MAX, f32::MAX, f32::MIN, f32::MIN], |a, r| [a[0].min(r[0]), a[1].min(r[1]), a[2].max(r[2]), a[3].max(r[3])])
    }

    pub fn sample(&self, pos: Vec2) -> Sample {
        let mut samples = self.shapes.iter().map(|shape| shape.sample(pos, self.far));
        let first = samples.next().expect("a field has at least one shape");
        samples.fold(first, |a, b| smooth_union(a, b, self.smoothing))
    }
}
