//! Apple-style liquid glass for the Bevy user interface.
//!
//! The glass is drawn after the 2D or 3D scene and before the user interface, so it refracts the
//! scene and other glass below it, but not other UI nodes.
use bevy::asset::uuid_handle;
use bevy::core_pipeline::schedule::{Core2d, Core2dSystems, Core3d, Core3dSystems};
use bevy::core_pipeline::{FullscreenShader, tonemapping::tonemapping};
use bevy::platform::collections::HashMap;
use bevy::prelude::*;
use bevy::render::camera::ExtractedCamera;
use bevy::render::render_resource::binding_types::{sampler, texture_2d, uniform_buffer_sized};
use bevy::render::render_resource::*;
use bevy::render::renderer::{RenderContext, RenderDevice, ViewQuery};
use bevy::render::view::ViewTarget;
use bevy::render::{Extract, ExtractSchedule, RenderApp};
use bevy::ui::{ComputedStackIndex, ComputedUiTargetCamera, UiGlobalTransform};
use bevy::ui_render::UiCameraMap;
use std::num::NonZeroU64;

/// Which of Apple's three glasses to draw.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Reflect)]
pub enum GlassLook {
    #[default]
    RegularLight,
    RegularDark,
    Clear,
}

/// Draws liquid glass behind a UI node.
#[derive(Component, Clone, Copy, Debug, PartialEq, Reflect)]
#[reflect(Component)]
#[require(Node)]
pub struct LiquidGlass {
    pub look: GlassLook,
    /// In logical pixels, at most half the short side. Infinity, the default, gives a capsule.
    pub corner_radius: f32,
    /// 0 for circular corners, 0.6 for Apple's.
    pub corner_smoothing: f32,
    pub tint: Color,
}

impl Default for LiquidGlass {
    fn default() -> Self {
        Self { look: GlassLook::default(), corner_radius: f32::INFINITY, corner_smoothing: 0.6, tint: Color::NONE }
    }
}

/// Draws every [`LiquidGlass`].
pub struct GlassPlugin;

const SHADERS: [(GlassLook, Handle<Shader>, &str); 3] = [
    (GlassLook::RegularLight, uuid_handle!("0b6a3f0e-6f0c-4c1b-9a55-3a4a1f6f7c01"), include_str!("shaders/regular_light.frag")),
    (GlassLook::RegularDark, uuid_handle!("0b6a3f0e-6f0c-4c1b-9a55-3a4a1f6f7c02"), include_str!("shaders/regular_dark.frag")),
    (GlassLook::Clear, uuid_handle!("0b6a3f0e-6f0c-4c1b-9a55-3a4a1f6f7c03"), include_str!("shaders/clear.frag")),
];

/// Bevy takes WGSL; the shaders of the ports share one source in GLSL.
fn to_wgsl(source: &str) -> String {
    let options = naga::front::glsl::Options::from(naga::ShaderStage::Fragment);
    let module = naga::front::glsl::Frontend::default().parse(&options, source).expect("the shader is valid GLSL");
    let info =
        naga::valid::Validator::new(naga::valid::ValidationFlags::all(), naga::valid::Capabilities::empty()).validate(&module).expect("the shader is valid");
    naga::back::wgsl::write_string(&module, &info, naga::back::wgsl::WriterFlags::empty()).expect("the shader fits WGSL")
}

impl Plugin for GlassPlugin {
    fn build(&self, app: &mut App) {
        app.register_type::<LiquidGlass>();
        let mut shaders = app.world_mut().resource_mut::<Assets<Shader>>();
        for (look, handle, source) in SHADERS {
            let shader = Shader::from_wgsl(to_wgsl(source), format!("glassform/{look:?}.wgsl"));
            shaders.insert(handle.id(), shader).expect("the handle is not an index");
        }
        let Some(render_app) = app.get_sub_app_mut(RenderApp) else { return };
        render_app
            .init_resource::<Panels>()
            .add_systems(ExtractSchedule, extract)
            .add_systems(Core2d, draw.in_set(Core2dSystems::PostProcess).after(tonemapping))
            .add_systems(Core3d, draw.in_set(Core3dSystems::PostProcess).after(tonemapping));
    }
}

struct Panel {
    camera: Entity,
    order: u32,
    look: GlassLook,
    center: Vec2,
    size: Vec2,
    radius: f32,
    smoothing: f32,
    scale: f32,
    tint: [f32; 4],
}

/// The glass of this frame, from back to front. Lengths are in physical pixels.
#[derive(Resource, Default)]
struct Panels(Vec<Panel>);

type GlassNode<'a> = (&'a LiquidGlass, &'a ComputedNode, &'a ComputedStackIndex, &'a UiGlobalTransform, &'a InheritedVisibility, &'a ComputedUiTargetCamera);

fn extract(mut panels: ResMut<Panels>, nodes: Extract<Query<GlassNode>>, cameras: Extract<UiCameraMap>) {
    let mut cameras = cameras.get_mapper();
    panels.0.clear();
    panels.0.extend(nodes.iter().filter(|(_, node, _, _, visible, _)| visible.get() && !node.is_empty()).filter_map(
        |(glass, node, order, transform, _, camera)| {
            // The glass follows a node's scale, but not its rotation.
            let (zoom, _, center) = transform.to_scale_angle_translation();
            let scale = zoom.y.abs() / node.inverse_scale_factor;
            Some(Panel {
                camera: cameras.map(camera)?,
                order: order.0,
                look: glass.look,
                center,
                size: node.size() * zoom.abs(),
                radius: (glass.corner_radius.max(0.0) * scale).min(1e6),
                smoothing: glass.corner_smoothing,
                scale,
                tint: glass.tint.to_srgba().to_f32_array(),
            })
        },
    ));
    panels.0.sort_by_key(|panel| panel.order);
}

/// Size of `Glass` in the shader: two vectors and three numbers, rounded up to 16 bytes.
const UNIFORM_SIZE: NonZeroU64 = NonZeroU64::new(48).unwrap();

#[allow(clippy::too_many_arguments)]
fn draw(
    view: ViewQuery<(&ViewTarget, &ExtractedCamera)>,
    panels: Res<Panels>,
    pipelines: Res<PipelineCache>,
    fullscreen: Res<FullscreenShader>,
    device: Res<RenderDevice>,
    mut linear: Local<Option<Sampler>>,
    mut made: Local<HashMap<(GlassLook, TextureFormat), CachedRenderPipelineId>>,
    mut context: RenderContext,
) {
    let entity = view.entity();
    let (target, camera) = view.into_inner();
    let corner = camera.viewport.as_ref().map_or(Vec2::ZERO, |viewport| viewport.physical_position.as_vec2());
    let layout = BindGroupLayoutDescriptor::new(
        "glassform",
        &BindGroupLayoutEntries::sequential(
            ShaderStages::FRAGMENT,
            (
                texture_2d(TextureSampleType::Float { filterable: true }),
                sampler(SamplerBindingType::Filtering),
                uniform_buffer_sized(false, Some(UNIFORM_SIZE)),
            ),
        ),
    );
    let linear =
        linear.get_or_insert_with(|| device.create_sampler(&SamplerDescriptor { mag_filter: FilterMode::Linear, min_filter: FilterMode::Linear, ..default() }));
    let format = target.main_texture_format();
    for panel in panels.0.iter().filter(|panel| panel.camera == entity) {
        let id = *made.entry((panel.look, format)).or_insert_with(|| {
            let (_, shader, _) = SHADERS.into_iter().find(|(look, ..)| *look == panel.look).expect("every look has a shader");
            pipelines.queue_render_pipeline(RenderPipelineDescriptor {
                label: Some("glassform".into()),
                layout: vec![layout.clone()],
                vertex: fullscreen.to_vertex_state(),
                fragment: Some(FragmentState {
                    shader,
                    targets: vec![Some(ColorTargetState { format, blend: None, write_mask: ColorWrites::ALL })],
                    ..default()
                }),
                ..default()
            })
        });
        // Still compiling: the glass appears a few frames later.
        let Some(pipeline) = pipelines.get_render_pipeline(id) else { continue };
        let corner = corner + panel.center - panel.size / 2.0;
        let numbers = [corner.x, corner.y, panel.size.x, panel.size.y].into_iter().chain(panel.tint).chain([panel.radius, panel.smoothing, panel.scale, 0.0]);
        let uniforms = device.create_buffer_with_data(&BufferInitDescriptor {
            label: Some("glassform"),
            contents: &numbers.flat_map(f32::to_le_bytes).collect::<Vec<u8>>(),
            usage: BufferUsages::UNIFORM,
        });
        let picture = target.post_process_write();
        let bindings = device.create_bind_group(
            "glassform",
            &pipelines.get_bind_group_layout(&layout),
            &BindGroupEntries::sequential((picture.source, &*linear, uniforms.as_entire_binding())),
        );
        let mut pass = context.command_encoder().begin_render_pass(&RenderPassDescriptor {
            label: Some("glassform"),
            color_attachments: &[Some(RenderPassColorAttachment {
                view: picture.destination,
                depth_slice: None,
                resolve_target: None,
                ops: Operations::default(),
            })],
            ..default()
        });
        pass.set_pipeline(pipeline);
        pass.set_bind_group(0, &bindings, &[]);
        pass.draw(0..3, 0..1);
    }
}

/// Compiles the example of the readme.
#[cfg(doctest)]
#[doc = include_str!("../README.md")]
struct Readme;

#[cfg(test)]
mod tests {
    #[test]
    fn shaders_translate() {
        for (look, _, source) in super::SHADERS {
            assert!(super::to_wgsl(source).contains("@fragment"), "{look:?}");
        }
    }
}
