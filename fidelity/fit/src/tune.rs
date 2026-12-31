use crate::data::{Case, SCALE, lab};
use crate::laws::luma;
use crate::render::Style;

/// CIEDE2000 colour difference.
pub fn delta_e([l1, a1, b1]: [f32; 3], [l2, a2, b2]: [f32; 3]) -> f32 {
    let (c1, c2) = (a1.hypot(b1), a2.hypot(b2));
    let p7 = |c: f32| (c.powi(7) / (c.powi(7) + 6103515625.0)).sqrt();
    let g = 1.5 - 0.5 * p7((c1 + c2) / 2.0);
    let (a1, a2) = (a1 * g, a2 * g);
    let (c1, c2) = (a1.hypot(b1), a2.hypot(b2));
    let hue = |b: f32, a: f32| if a == 0.0 && b == 0.0 { 0.0 } else { b.atan2(a).to_degrees().rem_euclid(360.0) };
    let (h1, h2) = (hue(b1, a1), hue(b2, a2));
    let gray = c1 * c2 == 0.0;
    let dh = if gray { 0.0 } else { (h2 - h1 + 180.0).rem_euclid(360.0) - 180.0 };
    let dh_big = 2.0 * (c1 * c2).sqrt() * (dh / 2.0).to_radians().sin();
    let (lb, cb) = ((l1 + l2) / 2.0, (c1 + c2) / 2.0);
    let hb = if gray {
        h1 + h2
    } else if (h1 - h2).abs() > 180.0 {
        (h1 + h2 + 360.0) / 2.0
    } else {
        (h1 + h2) / 2.0
    };
    let cos = |d: f32| d.to_radians().cos();
    let t = 1.0 - 0.17 * cos(hb - 30.0) + 0.24 * cos(2.0 * hb) + 0.32 * cos(3.0 * hb + 6.0) - 0.2 * cos(4.0 * hb - 63.0);
    let theta = 30.0 * (-((hb.rem_euclid(360.0) - 275.0) / 25.0).powi(2)).exp();
    let l50 = (lb - 50.0) * (lb - 50.0);
    let (sl, sc, sh) = (1.0 + 0.015 * l50 / (20.0 + l50).sqrt(), 1.0 + 0.045 * cb, 1.0 + 0.015 * cb * t);
    let rt = -(2.0 * theta).to_radians().sin() * 2.0 * p7(cb);
    let (l, c, h) = ((l2 - l1) / sl, (c2 - c1) / sc, dh_big / sh);
    (l * l + c * c + h * h + rt * c * h).max(0.0).sqrt()
}

#[derive(Default, Clone, Copy)]
struct Mean(f64, f64);
impl Mean {
    fn add(&mut self, value: f32, weight: f32) {
        self.0 += f64::from(value * weight);
        self.1 += f64::from(weight);
    }
    fn get(&self) -> f64 {
        self.0 / self.1.max(1e-9)
    }
}

/// Mean error by kind of glass and place, with how much brighter native is.
pub fn map(cases: &[Case], style: &Style) {
    const NAMES: [&str; 3] = ["regular light", "regular dark", "clear"];
    let mut bands = vec![[[Mean::default(); 3]; 24]; 9];
    let mut worst: Vec<(f64, f64, &Case)> = Vec::new();
    let mut total = [[Mean::default(); 2]; 2];
    for case in cases {
        let glass = case.glass(style);
        let size = case.scene.shapes[0].w.min(case.scene.shapes[0].h);
        let group = case.kind() * 3
            + if size <= 64.0 {
                0
            } else if size < 120.0 {
                1
            } else {
                2
            };
        let (mut all, mut edge) = (Mean::default(), Mean::default());
        for p in &case.probes {
            let pos = [p.x as f32 + 0.5, p.y as f32 + 0.5];
            let ours = glass.shade(&case.layers, p.x, p.y, pos).unwrap_or(case.layers.scene.data[p.y * case.layers.scene.width + p.x]);
            let error = delta_e(lab(ours), p.lab);
            let field = glass.field.sample(pos);
            let depth = -field.distance / SCALE;
            // Bands of half a point near the edge, wider ones further in.
            let band = if depth < -2.0 {
                0
            } else if depth < 4.0 {
                1 + ((depth + 2.0) * 2.0) as usize
            } else {
                (13 + ((depth - 4.0) / 6.0) as usize).min(23)
            };
            bands[group][band][0].add(error, p.weight);
            bands[group][band][1].add((luma(p.native) - luma(ours)) * 255.0, p.weight);
            let turned = field.normal[1].abs() < 0.5;
            bands[group][band][2].add(if turned { error } else { 0.0 }, if turned { p.weight } else { 0.0 });
            all.add(error, p.weight);
            total[usize::from(case.holdout)][0].add(error, p.weight);
            if p.edge {
                edge.add(error, p.weight);
                total[usize::from(case.holdout)][1].add(error, p.weight);
            }
        }
        worst.push((all.get(), edge.get(), case));
    }
    for (name, [all, edge]) in ["tuned on", "held back"].iter().zip(total) {
        println!("{name}: dE {:.3}, edge {:.3}", all.get(), edge.get());
    }
    for (group, rows) in bands.iter().enumerate() {
        println!("\n{} {}", NAMES[group / 3], ["up to 64", "64-120", "over 120"][group % 3]);
        for (band, [error, sign, side]) in rows.iter().enumerate().filter(|(_, r)| r[0].1 > 0.0) {
            let from = if band == 0 {
                -12.0
            } else if band < 13 {
                band as f32 * 0.5 - 2.5
            } else {
                4.0 + (band - 13) as f32 * 6.0
            };
            println!("  {from:6.1} pt  dE {:5.2}  native-ours {:6.1}  sides {:5.2}  share {:.0}", error.get(), sign.get(), side.get(), error.0 / 1000.0);
        }
    }
    worst.sort_by(|a, b| b.0.total_cmp(&a.0));
    println!("\nworst scenes");
    for (all, edge, case) in worst.iter().take(25) {
        let s = &case.scene.shapes[0];
        println!(
            "  {} dE {all:.2} edge {edge:.2} {:?} {:?} {:?} {}x{} r{:?} tint {:?} spacing {:?}",
            case.id, case.scene.appearance, s.variant, s.shape, s.w, s.h, s.radius, s.tint, case.scene.spacing
        );
    }
}

/// Mean error over all probes and over the edge, of one kind of glass or of all.
pub fn score(cases: &[Case], style: &Style, kind: Option<usize>, holdout: bool) -> (f64, f64) {
    let list: Vec<&Case> = cases.iter().filter(|c| c.holdout == holdout && kind.is_none_or(|k| c.kind() == k)).collect();
    let next = std::sync::atomic::AtomicUsize::new(0);
    let parts = std::thread::scope(|scope| {
        let jobs: Vec<_> = (0..8)
            .map(|_| {
                scope.spawn(|| {
                    let (mut all, mut edge) = (Mean::default(), Mean::default());
                    while let Some(case) = list.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
                        let glass = case.glass(style);
                        for p in &case.probes {
                            let ours = glass
                                .shade(&case.layers, p.x, p.y, [p.x as f32 + 0.5, p.y as f32 + 0.5])
                                .unwrap_or(case.layers.scene.data[p.y * case.layers.scene.width + p.x]);
                            let error = delta_e(lab(ours), p.lab);
                            all.add(error, p.weight);
                            if p.edge {
                                edge.add(error, p.weight)
                            }
                        }
                    }
                    (all, edge)
                })
            })
            .collect();
        jobs.into_iter()
            .map(|job| job.join().unwrap())
            .fold((Mean::default(), Mean::default()), |a, b| (Mean(a.0.0 + b.0.0, a.0.1 + b.0.1), Mean(a.1.0 + b.1.0, a.1.1 + b.1.1)))
    });
    (parts.0.get(), parts.1.get())
}

/// Every number the tuner may change: name, kind of glass (none = shared), first step.
macro_rules! numbers {
    ($($field:ident $step:literal),*; $($shared:ident $shared_step:literal),*) => {
        const RECIPE: &[(&str, f32)] = &[$((stringify!($field), $step)),*];
        const SHARED: &[(&str, f32)] = &[$((stringify!($shared), $shared_step)),*];
        fn number<'a>(style: &'a mut Style, kind: Option<usize>, name: &str) -> &'a mut f32 {
            let recipe = match kind {
                Some(0) => &mut style.regular_light,
                Some(1) => &mut style.regular_dark,
                Some(_) => &mut style.clear,
                None => return match name { $(stringify!($shared) => &mut style.shading.$shared,)* _ => unreachable!() },
            };
            match name { $(stringify!($field) => &mut recipe.$field,)* _ => unreachable!() }
        }
    };
}
numbers!(glow 0.05, glow_depth 0.4, glow_floor 0.01, glow_spread 0.1, line_gain 0.1, outer 0.3, hairline_fade 0.1, hairline_depth 0.05, hairline_base 0.1, body_mix 0.05, saturation 0.03, fill 0.01, spill 0.03, cap_gain 0.04, black_level 0.01, white_level 0.01;
    line_width 0.1, line_power 0.1, hairline_width 0.1, hairline_spread 0.1, sharp_blur 0.05, extend_share 0.03, wide_share 0.03, cap_power 0.05, ring_offset 1.0, ring_falloff 10.0);

/// Coordinate search: steps each number up and down, and shrinks the step when neither helps.
pub fn tune(cases: &[Case], rest: &[&str]) -> Style {
    let rounds: usize = rest.first().and_then(|r| r.parse().ok()).unwrap_or(4);
    let only: Vec<&str> = rest.iter().skip(1).copied().collect();
    let mut style = Style::default();
    let value = |style: &Style, kind| {
        let (all, edge) = score(cases, style, kind, false);
        all + 0.3 * edge
    };
    let report = |label: &str, style: &Style| {
        let ((a, b), (c, d)) = (score(cases, style, None, false), score(cases, style, None, true));
        println!("{label}: tuned on {a:.4} edge {b:.3} | held back {c:.4} edge {d:.3}");
    };
    report("start", &style);
    // Start from an earlier result: TUNE="light glow 0.52; shared ring_offset 10"
    for item in std::env::var("TUNE").unwrap_or_default().split(';').filter(|item| !item.trim().is_empty()) {
        let [kind, name, value] = item.split_whitespace().collect::<Vec<_>>()[..] else { panic!("{item}") };
        let kind = ["light", "dark", "clear"].iter().position(|k| *k == kind);
        *number(&mut style, kind, name) = value.parse().unwrap();
    }
    report("with TUNE", &style);
    let mut steps: Vec<(Option<usize>, &str, f32)> = SHARED
        .iter()
        .map(|(name, step)| (None, *name, *step))
        .chain((0..3).flat_map(|kind| RECIPE.iter().map(move |(name, step)| (Some(kind), *name, *step))))
        .filter(|(_, name, _)| only.is_empty() || only.contains(name))
        .collect();
    for round in 0..rounds {
        for (kind, name, step) in &mut steps {
            let mut best = value(&style, *kind);
            let mut moved = false;
            for sign in [1.0, -1.0] {
                loop {
                    let mut next = style;
                    let number = number(&mut next, *kind, name);
                    *number += sign * *step;
                    if *number <= 0.0 {
                        *number = 0.0
                    }
                    let result = value(&next, *kind);
                    if result >= best - 1e-5 {
                        break;
                    }
                    (best, style, moved) = (result, next, true);
                }
                if moved {
                    break;
                }
            }
            if !moved {
                *step *= 0.4
            }
        }
        report(&format!("round {}", round + 1), &style);
    }
    let before = Style::default();
    for (kind, name, _) in &steps {
        let (old, new) = (*number(&mut before.clone(), *kind, name), *number(&mut style, *kind, name));
        if (old - new).abs() > 1e-6 {
            println!("{} {name}: {old} -> {new:.4}", kind.map_or("shared", |k| ["light", "dark", "clear"][k]))
        }
    }
    style
}
