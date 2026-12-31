# Changelog

## Unreleased

- `crates/glassform`: a Rust engine and command that draw the same glass onto images.
- `bindings`: the Rust engine for C, C++, Python, Go, C#, Java, Ruby, PHP and Zig. The rolling release has the C library and Python wheels.
- Site: a Languages page with an example for each of them, and their scores on the Fidelity page.
- `ports`: glass for SwiftUI, Compose (desktop and Android), Flutter and Godot, and `crates/glassform-bevy` for Bevy. They share one shader, `spec/glass.frag`.
- `@glassform/vue`, `svelte`, `solid` and `angular`: glass over ordinary page content as a component, directive, attachment or ref.
- `@glassform/tailwind` and `@glassform/css/glass.css`: glass as plain CSS classes, without JavaScript and without the lens.
- `glass()` handles have `replace()`. `GlassSurface` for React now drops an option that you stop passing.
- Regular and clear glass now follow the recipe macOS uses for active windows: size-dependent lens, layered blur, face curve, rim light, tint matrix, shadow and continuous corners. Mean ΔE2000 against SwiftUI is 0.50 (was 6.86 against the same captures), SSIM 0.992 (was 0.842).
- The recipe is tuned on 343 more captures and checked on 89 others. The rim, the hairline and the corner outline follow macOS more closely, and shapes in one container share a lens that fits the smallest.
- The CSS tier turns solid with `prefers-reduced-transparency` and does not bounce with `prefers-reduced-motion`.
- Fixed: the CSS tier's lens strength depended on where the pixels of its lens map fell.
- The old reference captures showed an inactive window. They are replaced by 41 captures of active windows, taken without Screen Recording permission.
- `optics` on `Container` and `GlassContainer` selects the recipe; `null` keeps the hand-tunable lens.
- The CSS tier uses the same recipe, through one SVG filter in Chromium, and `corner-shape` where it exists.
- `cornerSmoothing` follows Apple's continuous corner on each side separately, so capsules no longer need `0`.
- Changed: material presets have new `blur`, `thickness`, `bezelWidth` and light values, and tint alpha is used at full strength. Overrides written for the old presets may need new values.
- Removed: `fidelity/tune.mjs`, `GENERATED_PRESETS_INFO`.
- Fixed: type bundling (TypeScript pinned to 6.0) and the Three.js browser test after a dependency update.

## 0.1.0 (unreleased)

First version.

- WebGPU renderer from liquid-dom, plus a WebGL2 backend with the same passes (Firefox, older Safari, GPU-less Chromium).
- Works with the HTML-in-Canvas API that ships in Chromium 159 (`content="drawable"`, `drawElementImageToTexture`, `updateElementGeometry`).
- Content modes for browsers without HTML-in-Canvas: media sources, DOM snapshots and a live DOM overlay.
- SwiftUI-style materials (`regular`, `clear`, `identity`, tint, light and dark) seeded from the macOS `glassBackground` filter, with a face colour matrix and key light.
- `@glassform/css`: glass over ordinary pages with `glass()` and `<glass-surface>`, SVG refraction on Chromium.
- React: `material` prop, `backend` prop, `Html` media sources, `GlassSurface`.
- Three.js and React Three Fiber on WebGLRenderer as well as WebGPURenderer.
- Fidelity harness: SwiftUI reference app, 41 native captures, SSIM and CIEDE2000 scorer, preset tuner. Presets fitted to macOS 27.2.1: mean SSIM 0.941, mean ΔE2000 2.10 in Chromium, Firefox and WebKit (0.741 / 6.67 before tuning).
- Site with showcase, playground, CSS tier, 3D and docs.
