//! Draws the test scenes, to compare them with Apple's glass:
//!   cargo run --example scenes -- ../../fidelity /folder/for/the/pictures
use bevy::asset::RenderAssetUsages;
use bevy::camera::{ImageRenderTarget, RenderTarget};
use bevy::image::{CompressedImageFormats, ImageSampler, ImageType};
use bevy::prelude::*;
use bevy::render::RenderPlugin;
use bevy::render::render_resource::TextureFormat;
use bevy::render::view::screenshot::{Screenshot, ScreenshotCaptured, save_to_disk};
use glassform_bevy::{GlassLook, GlassPlugin, LiquidGlass};
use std::{fs, path::Path};

fn main() {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let [fidelity, out] = arguments.as_slice() else { panic!("usage: scenes fidelity-folder output-folder") };
    fs::create_dir_all(out).expect("the output folder can be made");
    let file = fs::read(Path::new(fidelity).join("scenes.json")).expect("scenes.json");
    let scenes: serde_json::Value = serde_json::from_slice(&file).expect("valid scenes");

    let mut app = App::new();
    app.add_plugins(DefaultPlugins.set(RenderPlugin { synchronous_pipeline_compilation: true, ..default() })).add_plugins(GlassPlugin);
    app.finish();
    app.cleanup();
    for scene in scenes["scenes"].as_array().expect("a list of scenes") {
        let [shape] = scene["shapes"].as_array().expect("a list of shapes").as_slice() else { continue };
        let number = |key: &str| shape[key].as_f64().unwrap_or(f64::INFINITY) as f32;
        let background = fs::read(Path::new(fidelity).join("backgrounds").join(format!("{}.png", scene["background"].as_str().unwrap()))).unwrap();
        let world = app.world_mut();
        let mut images = world.resource_mut::<Assets<Image>>();
        let picture = Image::from_buffer(
            &background,
            ImageType::Extension("png"),
            CompressedImageFormats::NONE,
            true,
            ImageSampler::nearest(),
            RenderAssetUsages::default(),
        );
        let picture = images.add(picture.expect("a PNG"));
        let target = images.add(Image::new_target_texture(720, 480, TextureFormat::Rgba8UnormSrgb, None));
        let target = RenderTarget::Image(ImageRenderTarget { handle: target, scale_factor: 2.0 });
        let camera = world.spawn((Camera2d, Msaa::Off, target.clone())).id();
        let sprite = world.spawn(Sprite { image: picture, custom_size: Some(Vec2::new(360.0, 240.0)), ..default() }).id();
        let glass = world
            .spawn((
                Node {
                    position_type: PositionType::Absolute,
                    left: Val::Px(number("x")),
                    top: Val::Px(number("y")),
                    width: Val::Px(number("w")),
                    height: Val::Px(number("h")),
                    ..default()
                },
                UiTargetCamera(camera),
                LiquidGlass {
                    look: match (shape["variant"].as_str(), scene["appearance"].as_str()) {
                        (Some("clear"), _) => GlassLook::Clear,
                        (_, Some("dark")) => GlassLook::RegularDark,
                        _ => GlassLook::RegularLight,
                    },
                    corner_radius: if shape["shape"] == "rect" { number("radius") } else { f32::INFINITY },
                    tint: shape["tint"].as_str().map_or(Color::NONE, |hex| Srgba::hex(hex).expect("a colour").into()),
                    ..default()
                },
            ))
            .id();
        for _ in 0..8 {
            app.update();
        }
        let path = Path::new(out).join(format!("{}.png", scene["id"].as_str().unwrap()));
        app.world_mut()
            .spawn(Screenshot(target))
            .observe(save_to_disk(path.clone()))
            .observe(|_: On<ScreenshotCaptured>, mut done: ResMut<Done>| done.0 = true);
        app.insert_resource(Done(false));
        for _ in 0..500 {
            app.update();
            std::thread::sleep(std::time::Duration::from_millis(2));
            if app.world().resource::<Done>().0 {
                break;
            }
        }
        assert!(app.world().resource::<Done>().0, "no picture of {}", path.display());
        for entity in [camera, sprite, glass] {
            app.world_mut().despawn(entity);
        }
    }
}

#[derive(Resource)]
struct Done(bool);
