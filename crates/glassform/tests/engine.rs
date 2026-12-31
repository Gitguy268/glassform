use glassform::{Error, Scene, Style, parse_color, render, render_json, resolve_corner, tint_matrix};
use serde_json::Value;

fn close(actual: f32, expected: &Value, what: &str) {
    let expected = expected.as_f64().unwrap() as f32;
    assert!((actual - expected).abs() <= 2e-5 * expected.abs().max(1.0), "{what}: {actual} instead of {expected}");
}

#[test]
fn laws_match_the_typescript_source() {
    let vectors: Value = serde_json::from_str(include_str!("../../../spec/vectors.json")).unwrap();
    let style = Style::default();
    for case in vectors["shapes"].as_array().unwrap() {
        let recipe = match case["optics"].as_str().unwrap() {
            "regular-light" => style.regular_light,
            "regular-dark" => style.regular_dark,
            _ => style.clear,
        };
        let what = format!("{} {}", case["optics"], case["size"]);
        let size = case["size"].as_f64().unwrap() as f32;
        let optics = recipe.optics(case["smallest"].as_f64().unwrap() as f32, size);
        for (actual, key) in [
            (optics.amount, "amount"),
            (optics.height, "height"),
            (optics.growth, "growth"),
            (optics.cap, "cap"),
            (optics.fan, "fan"),
            (optics.outer_reach, "outerReach"),
        ] {
            close(actual, &case[key], &format!("{what} {key}"));
        }
        for (index, luma) in vectors["lumas"].as_array().unwrap().iter().enumerate() {
            let (level, chroma) = recipe.face(&style.shading, &optics, luma.as_f64().unwrap() as f32);
            close(level, &case["level"][index], &format!("{what} level"));
            close(chroma, &case["chroma"][index], &format!("{what} chroma"));
        }
    }
    for case in vectors["tints"].as_array().unwrap() {
        let [r, g, b, _] = parse_color(case["color"].as_str().unwrap()).unwrap();
        let tint = tint_matrix([r, g, b], case["optics"] == "regular-dark");
        assert_eq!(tint.per_channel, case["perChannel"] == 1);
        for channel in 0..3 {
            close(tint.slope[channel], &case["slope"][channel], &format!("{} slope", case["color"]));
            close(tint.offset[channel], &case["offset"][channel], &format!("{} offset", case["color"]));
        }
    }
    for case in vectors["corners"].as_array().unwrap() {
        let number = |key: &str| case[key].as_f64().unwrap() as f32;
        let corner = resolve_corner([number("halfWidth"), number("halfHeight")], number("cornerRadius"), number("cornerSmoothing"));
        close(corner.radius, &case["radius"], "radius");
        for (pair, name) in [(corner.smoothing, "smoothing"), (corner.extent, "extent"), (corner.exponent, "exponent")] {
            close(pair[0], &case[format!("{name}X")], name);
            close(pair[1], &case[format!("{name}Y")], name);
        }
    }
}

const W: usize = 200;
const H: usize = 120;

/// Black and white stripes, half transparent.
fn stripes() -> Vec<u8> {
    (0..W * H).flat_map(|i| if (i % W / 10).is_multiple_of(2) { [0, 0, 0, 200] } else { [255, 255, 255, 200] }).collect()
}

fn draw(scene: &str) -> Vec<u8> {
    let mut pixels = stripes();
    render_json(&mut pixels, W, H, scene).unwrap();
    pixels
}

#[test]
fn draws_only_where_the_glass_is_and_keeps_alpha() {
    let before = stripes();
    let after = draw(r#"{ "shapes": [{ "x": 50, "y": 40, "w": 100, "h": 40, "variant": "clear" }] }"#);
    let pixel = |image: &[u8], x: usize, y: usize| image[(y * W + x) * 4..][..4].to_vec();
    assert_ne!(pixel(&before, 100, 60), pixel(&after, 100, 60));
    assert_eq!(pixel(&before, 5, 5), pixel(&after, 5, 5));
    assert!(after.as_chunks::<4>().0.iter().all(|p| p[3] == 200));
}

#[test]
fn close_shapes_melt_only_with_spacing() {
    let scene = |spacing: &str| {
        draw(&format!(
            r#"{{ {spacing} "shapes": [{{ "x": 40, "y": 30, "w": 56, "h": 56, "variant": "clear" }}, {{ "x": 104, "y": 30, "w": 56, "h": 56, "variant": "clear" }}] }}"#
        ))
    };
    let gap = |image: &[u8]| image[(58 * W + 100) * 4];
    assert_eq!(gap(&scene("")), gap(&stripes()));
    assert_ne!(gap(&scene(r#""spacing": 40,"#)), gap(&stripes()));
}

#[test]
fn shapes_may_hang_off_the_image_or_miss_it() {
    draw(r#"{ "shapes": [{ "x": -50, "y": -20, "w": 400, "h": 300, "shape": "rect" }, { "x": 9000, "y": 0, "w": 10, "h": 10 }, { "w": 0 }] }"#);
    draw(r#"{ "shapes": [{ "x": 20, "y": 20, "w": 0.01, "h": 90, "shape": "rect", "radius": 0 }] }"#);
    render(&mut [], 0, 0, &Scene::default()).unwrap();
}

#[test]
fn bad_input_is_an_error() {
    let scene = r#"{ "shapes": [{ "w": 10, "h": 10 }] }"#;
    assert_eq!(render_json(&mut [0; 8], 2, 2, scene), Err(Error::Size { expected: 16, actual: 8 }));
    assert!(render_json(&mut [], usize::MAX, 2, scene).is_err());
    for bad in [
        "",
        "[1]",
        r#"{ "shapes": 3 }"#,
        r#"{ "scale": 0 }"#,
        r#"{ "size": [0, 0] }"#,
        r#"{ "scale": 1e30 }"#,
        r#"{ "shapes": [{ "w": 1e30 }] }"#,
        r#"{ "shapes": [{ "shape": "star" }] }"#,
        r##"{ "shapes": [{ "tint": "#12" }] }"##,
        r#"{ "shapes": [{ "tint": "blauw é" }] }"#,
    ] {
        assert!(matches!(render_json(&mut stripes(), W, H, bad), Err(Error::Scene(_))), "{bad}");
    }
}
