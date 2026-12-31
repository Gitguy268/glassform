//! Draws every scene of a scenes file, for `fidelity/score.mjs --images`.
//!   cargo run --release --example scenes -- fidelity/scenes.json fidelity/backgrounds out-folder [--raw]
//! With `--raw` it writes test cases for the bindings: `<id>.json`, and the pixels before
//! (`<id>.in`) and after (`<id>.out`) as bare RGBA bytes of 720 x 480 pixels.
//! `index.txt` lists the ids.
use std::{collections::HashMap, fs::File, io::BufReader};

include!("../src/png_io.rs");

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let raw = args.last().is_some_and(|arg| arg == "--raw");
    if raw {
        args.pop();
    }
    let [scenes, backgrounds, out] = args.as_slice() else {
        return Err("usage: scenes <scenes.json> <backgrounds> <out> [--raw]".into());
    };
    std::fs::create_dir_all(out)?;
    let file: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(scenes)?)?;
    let mut images = HashMap::new();
    let mut spent = std::time::Duration::ZERO;
    let list = file["scenes"].as_array().ok_or("no scenes")?;
    for scene in list {
        let (id, name) = (scene["id"].as_str().ok_or("scene without id")?, scene["background"].as_str().ok_or("scene without background")?);
        if !images.contains_key(name) {
            images.insert(name, read_png(&format!("{backgrounds}/{name}.png"))?);
        }
        let (mut pixels, width, height) = images[name].clone();
        let start = std::time::Instant::now();
        glassform::render_json(&mut pixels, width, height, &scene.to_string())?;
        spent += start.elapsed();
        if raw {
            assert_eq!((width, height), (720, 480));
            std::fs::write(format!("{out}/{id}.json"), scene.to_string())?;
            std::fs::write(format!("{out}/{id}.in"), &images[name].0)?;
            std::fs::write(format!("{out}/{id}.out"), &pixels)?;
            continue;
        }
        write_png(&format!("{out}/{id}.png"), &pixels, width, height)?;
    }
    if raw {
        let ids: Vec<&str> = list.iter().filter_map(|scene| scene["id"].as_str()).collect();
        std::fs::write(format!("{out}/index.txt"), ids.join("\n") + "\n")?;
    }
    println!("{} scenes, {:.1} ms each", list.len(), spent.as_secs_f64() * 1000.0 / list.len() as f64);
    Ok(())
}
