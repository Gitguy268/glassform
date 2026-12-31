//! The multi-resolution blur of `packages/core/src/renderer/adaptive-blur.ts`:
//! halve the image until 13 taps are enough, blur, and stretch it back.
use std::num::NonZero;

#[derive(Clone)]
pub struct Plane<const N: usize> {
    pub width: usize,
    pub height: usize,
    pub data: Vec<[f32; N]>,
}

/// Runs `row(y, pixels)` for every row, spread over the processor's cores.
pub fn for_rows<T: Send>(data: &mut [T], width: usize, row: impl Fn(usize, &mut [T]) + Sync) {
    let height = data.len() / width.max(1);
    // Threads cost more than they save on small images; WebAssembly has none.
    let threads = if data.len() < 16_384 { 1 } else { std::thread::available_parallelism().map_or(1, NonZero::get) };
    if threads == 1 {
        data.chunks_mut(width.max(1)).enumerate().for_each(|(y, pixels)| row(y, pixels));
        return;
    }
    let share = height.div_ceil(threads);
    std::thread::scope(|scope| {
        for (part, rows) in data.chunks_mut(share * width).enumerate() {
            let row = &row;
            scope.spawn(move || rows.chunks_mut(width).enumerate().for_each(|(y, pixels)| row(part * share + y, pixels)));
        }
    });
}

impl<const N: usize> Plane<N> {
    pub fn from_rows(width: usize, height: usize, row: impl Fn(usize, &mut [[f32; N]]) + Sync) -> Self {
        let mut data = vec![[0.0; N]; width * height];
        for_rows(&mut data, width, row);
        Self { width, height, data }
    }

    /// Bilinear sample at a pixel position (centres at .5), clamped to the edge.
    #[inline]
    pub fn sample(&self, x: f32, y: f32) -> [f32; N] {
        let fx = (x - 0.5).clamp(0.0, (self.width - 1) as f32);
        let fy = (y - 0.5).clamp(0.0, (self.height - 1) as f32);
        let (x0, y0) = (fx as usize, fy as usize);
        let (x1, y1) = ((x0 + 1).min(self.width - 1), (y0 + 1).min(self.height - 1));
        let (tx, ty) = (fx - x0 as f32, fy - y0 as f32);
        let (top, bottom) = (y0 * self.width, y1 * self.width);
        let (a, b, c, d) = (&self.data[top + x0], &self.data[top + x1], &self.data[bottom + x0], &self.data[bottom + x1]);
        std::array::from_fn(|i| {
            let upper = a[i] + (b[i] - a[i]) * tx;
            upper + (c[i] + (d[i] - c[i]) * tx - upper) * ty
        })
    }

    fn half(&self) -> Self {
        let (width, height) = (self.width.div_ceil(2), self.height.div_ceil(2));
        let (sx, sy) = (self.width as f32 / width as f32, self.height as f32 / height as f32);
        Self::from_rows(width, height, |y, row| {
            let cy = (y as f32 + 0.5) * sy;
            for (x, out) in row.iter_mut().enumerate() {
                let cx = (x as f32 + 0.5) * sx;
                let taps = [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)].map(|(dx, dy)| self.sample(cx + dx, cy + dy));
                *out = std::array::from_fn(|i| 0.25 * (taps[0][i] + taps[1][i] + taps[2][i] + taps[3][i]));
            }
        })
    }

    fn stretch(&self, width: usize, height: usize) -> Self {
        let (sx, sy) = (self.width as f32 / width as f32, self.height as f32 / height as f32);
        Self::from_rows(width, height, |y, row| {
            for (x, out) in row.iter_mut().enumerate() {
                *out = self.sample((x as f32 + 0.5) * sx, (y as f32 + 0.5) * sy);
            }
        })
    }

    fn gauss(&self, dx: f32, dy: f32) -> Self {
        const CENTER: f32 = 0.13702282;
        const PAIRS: [(f32, f32); 3] = [(1.4584295, 0.23933733), (3.4039848, 0.1394403), (5.3518057, 0.052710965)];
        Self::from_rows(self.width, self.height, |y, row| {
            let cy = y as f32 + 0.5;
            for (x, out) in row.iter_mut().enumerate() {
                let cx = x as f32 + 0.5;
                *out = self.data[y * self.width + x].map(|v| v * CENTER);
                for (offset, weight) in PAIRS {
                    let a = self.sample(cx + dx * offset, cy + dy * offset);
                    let b = self.sample(cx - dx * offset, cy - dy * offset);
                    for i in 0..N {
                        out[i] += (a[i] + b[i]) * weight;
                    }
                }
            }
        })
    }

    /// Blur with a radius in pixels, about 2.2 times the sigma.
    pub fn blur(&self, radius: f32) -> Self {
        if radius <= 0.0 {
            return self.clone();
        }
        let level = (radius / 6.0).log2().ceil().max(0.0) as usize;
        let mut sizes = vec![(self.width, self.height)];
        let mut current = None;
        for _ in 0..level {
            let next = current.as_ref().unwrap_or(self).half();
            sizes.push((next.width, next.height));
            current = Some(next);
        }
        let step = radius / (1 << level) as f32 / 6.0;
        let mut result = current.as_ref().unwrap_or(self).gauss(step, 0.0).gauss(0.0, step);
        for (width, height) in sizes.into_iter().rev().skip(1) {
            result = result.stretch(width, height);
        }
        result
    }
}
