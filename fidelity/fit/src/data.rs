//! The captures, with the blurred backdrops they need.
use crate::blur::Plane;
use crate::laws::{Recipe, luma};
use crate::render::{Glass, Layers, Style};
use crate::scene::{Appearance, Scene, Shape, Variant};
use std::{collections::HashMap, fs::File, io::BufReader, sync::Arc};

pub const SCALE: f32 = 2.0;

/// One pixel to compare: position, native colour (Lab) and how many pixels it stands for.
pub struct Probe {
    pub x: usize,
    pub y: usize,
    pub native: [f32; 3],
    pub lab: [f32; 3],
    pub weight: f32,
    /// Within 3 pixels of the outline.
    pub edge: bool,
}

pub struct Case {
    pub id: String,
    pub scene: Scene,
    pub holdout: bool,
    pub layers: Layers,
    pub probes: Vec<Probe>,
}

impl Case {
    pub fn shapes(&self) -> Vec<&Shape> {
        self.scene.shapes.iter().collect()
    }
    pub fn kind(&self) -> usize {
        match (self.scene.shapes[0].variant, self.scene.appearance) {
            (Variant::Clear, _) => 2,
            (_, Appearance::Dark) => 1,
            _ => 0,
        }
    }
    pub fn recipe<'a>(&self, style: &'a Style) -> &'a Recipe {
        [&style.regular_light, &style.regular_dark, &style.clear][self.kind()]
    }
    pub fn glass<'a>(&self, style: &'a Style) -> Glass<'a> {
        Glass::new(&self.shapes(), &self.scene, style, SCALE).expect("the scenes are valid")
    }
}

fn read(path: &str) -> Plane<3> {
    let mut decoder = png::Decoder::new(BufReader::new(File::open(path).unwrap_or_else(|e| panic!("{path}: {e}"))));
    decoder.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut reader = decoder.read_info().unwrap();
    let mut data = vec![0; reader.output_buffer_size().unwrap()];
    let info = reader.next_frame(&mut data).unwrap();
    assert_eq!(info.color_type, png::ColorType::Rgba, "{path}");
    let data = data.chunks(4).map(|p| [p[0], p[1], p[2]].map(|v| f32::from(v) / 255.0)).collect();
    Plane { width: info.width as usize, height: info.height as usize, data }
}

pub fn lab(rgb: [f32; 3]) -> [f32; 3] {
    let [r, g, b] = rgb.map(|c| if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) });
    let f = |t: f32| if t > 216.0 / 24389.0 { t.cbrt() } else { (24389.0 / 27.0 * t + 16.0) / 116.0 };
    let x = f((r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047);
    let y = f(r * 0.2126729 + g * 0.7151522 + b * 0.072175);
    let z = f((r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883);
    [116.0 * y - 16.0, 500.0 * (x - y), 200.0 * (y - z)]
}

pub fn load(folder: &str) -> Vec<Case> {
    let file: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(format!("{folder}/scenes.json")).unwrap()).unwrap();
    let list = file["scenes"].as_array().unwrap();
    let style = Style::default();
    let mut names: Vec<&str> = list.iter().map(|s| s["background"].as_str().unwrap()).collect();
    names.sort_unstable();
    names.dedup();
    // Backdrop and blurs per background: sharp, regular wide, regular body, clear wide.
    let backdrops: HashMap<&str, [Arc<Plane<3>>; 4]> = names
        .into_iter()
        .map(|name| {
            let sharp = read(&format!("{folder}/backgrounds/{name}.png"));
            let blurred = |radius: f32| Arc::new(sharp.blur(radius * SCALE));
            let set = [blurred(style.regular_light.blur), blurred(style.regular_light.body_blur), blurred(style.clear.blur)];
            let [wide, body, clear] = set;
            (name, [Arc::new(sharp), wide, body, clear])
        })
        .collect();

    let load_one = |entry: &serde_json::Value| {
        let id = entry["id"].as_str().unwrap().to_string();
        let scene: Scene = serde_json::from_value(entry.clone()).unwrap();
        let [sharp, wide, body, clear] = backdrops[entry["background"].as_str().unwrap()].clone();
        let is_clear = scene.shapes[0].variant == Variant::Clear;
        let layers =
            if is_clear { Layers { scene: sharp, body: clear.clone(), wide: clear, shadow: None } } else { Layers { scene: sharp, body, wide, shadow: None } };
        let mut case = Case { id, scene, holdout: entry["holdout"] == true, layers, probes: Vec::new() };
        let native = read(&format!("{folder}/captures/{}.png", case.id));
        let far = |x: usize, y: usize| luma(native.data[y * native.width + x]) - luma(case.layers.scene.data[y * native.width + x]);
        if [far(1, 1), far(native.width - 2, 1), far(1, native.height - 2)].iter().all(|d| d.abs() > 0.2) {
            println!("skipped {}: the capture has no backdrop", case.id);
            return None;
        }
        let glass = case.glass(&style);
        let shadow = glass.shadow(native.width, native.height, |x, y| [x as f32 + 0.5, y as f32 + 0.5]);
        // Every edge pixel up to a limit, and an even spread of the rest: glass plus a 24 pixel halo.
        let (mut edge, mut rest) = (Vec::new(), Vec::new());
        for y in 0..native.height {
            for x in 0..native.width {
                let distance = glass.field.sample([x as f32 + 0.5, y as f32 + 0.5]).distance;
                if distance < 24.0 {
                    let color = native.data[y * native.width + x];
                    let probe = Probe { x, y, native: color, lab: lab(color), weight: 1.0, edge: distance.abs() <= 3.0 };
                    if probe.edge { edge.push(probe) } else { rest.push(probe) }
                }
            }
        }
        let thin = |list: Vec<Probe>, limit: usize| {
            let step = list.len().div_ceil(limit).max(1);
            // A step that shares no factor with the row length would still line up; hash instead.
            list.into_iter().enumerate().filter(move |(i, _)| ((*i as u32).wrapping_mul(2654435761) as usize).is_multiple_of(step)).map(move |(_, mut p)| {
                p.weight = step as f32;
                p
            })
        };
        case.probes = thin(edge, 900).chain(thin(rest, 1100)).collect();
        case.layers.shadow = shadow;
        Some(case)
    };
    std::thread::scope(|scope| {
        let load_one = &load_one;
        let jobs: Vec<_> = list.chunks(list.len().div_ceil(8)).map(|part| scope.spawn(move || part.iter().filter_map(load_one).collect::<Vec<_>>())).collect();
        jobs.into_iter().flat_map(|job| job.join().unwrap()).collect()
    })
}
