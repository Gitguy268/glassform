# glassform-bevy

Liquid glass for the user interface of Bevy 0.20.

## Install

```sh
cargo add glassform-bevy --git https://github.com/Gitguy268/glassform
```

## Use

```rust,no_run
use bevy::prelude::*;
use glassform_bevy::{GlassLook, GlassPlugin, LiquidGlass};

fn main() {
    App::new().add_plugins((DefaultPlugins, GlassPlugin)).add_systems(Startup, setup).run();
}

fn setup(mut commands: Commands) {
    commands.spawn(Camera2d);
    commands.spawn((
        Node { width: Val::Px(220.0), height: Val::Px(68.0), ..default() },
        LiquidGlass { look: GlassLook::RegularDark, tint: Color::srgba(0.04, 0.52, 1.0, 0.5), ..default() },
    ));
}
```

The glass is drawn after the 2D or 3D scene and before the user interface. It refracts the scene and the glass below it, but not other UI nodes. Every piece of glass is one pass over the whole picture. It draws one shape per element; shapes that melt together are only in the [web](../../packages/core) and [Rust](../glassform) versions.

## Tests

Against 40 captures of Apple's glass it scores SSIM 0.989 and a mean ΔE2000 of 0.59, on a Mac.

```sh
cd crates/glassform-bevy && cargo run --example scenes -- ../../fidelity out
```
