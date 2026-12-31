//! Compares the engine with native captures of the scenes of make-fit-scenes.mjs.
//!   cargo run --release -p glassform-fit -- map <folder>     where the error sits
//!   cargo run --release -p glassform-fit -- tune <folder>    better numbers for the recipe
//! It includes the engine's modules, because it needs their private parts.
#![allow(dead_code)]
#[path = "../../../crates/glassform/src/blur.rs"]
mod blur;
#[path = "../../../crates/glassform/src/laws.rs"]
mod laws;
#[path = "../../../crates/glassform/src/recipe.rs"]
mod recipe;
#[path = "../../../crates/glassform/src/render.rs"]
mod render;
#[path = "../../../crates/glassform/src/scene.rs"]
mod scene;
#[path = "../../../crates/glassform/src/sdf.rs"]
mod sdf;

mod data;
mod tune;

#[derive(Clone, Debug, PartialEq)]
pub enum Error {
    Size { expected: usize, actual: usize },
    Scene(String),
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["map", folder] => tune::map(&data::load(folder), &render::Style::default()),
        ["tune", folder, rest @ ..] => {
            let cases = data::load(folder);
            tune::map(&cases, &tune::tune(&cases, rest));
        }
        _ => eprintln!("usage: glassform-fit map|tune <folder>"),
    }
}

#[cfg(test)]
mod tests {
    /// Scenes the recipe was never tuned on: the mean CIEDE2000 error stays low.
    #[test]
    fn stays_close_to_captures_it_was_not_tuned_on() {
        let cases = super::data::load("../holdout");
        assert_eq!(cases.len(), 12);
        let (all, edge) = super::tune::score(&cases, &super::render::Style::default(), None, true);
        assert!(all < 0.7 && edge < 2.4, "error {all}, at the edge {edge}");
    }
}
