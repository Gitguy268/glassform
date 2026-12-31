//! `glassform in.png scene.json out.png`
use std::{fs::File, io::BufReader, process::ExitCode};

fn run(args: &[String]) -> Result<(), Box<dyn std::error::Error>> {
    let [input, scene, output] = args else {
        return Err("usage: glassform <in.png> <scene.json> <out.png>".into());
    };
    let (mut pixels, width, height) = read_png(input)?;
    glassform::render_json(&mut pixels, width, height, &std::fs::read_to_string(scene)?)?;
    write_png(output, &pixels, width, height)
}

include!("png_io.rs");

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("glassform: {error}");
            ExitCode::FAILURE
        }
    }
}
