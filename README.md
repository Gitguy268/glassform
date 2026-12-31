<div align="center">

# glassform

Liquid glass for every browser, and for apps, games and images in other languages.

[Live site](https://gitguy268.github.io/glassform/) · [Vercel mirror](https://glassform-ten.vercel.app) · [Playground](https://gitguy268.github.io/glassform/#/playground) · [Docs](https://gitguy268.github.io/glassform/#/docs) · [Languages](https://gitguy268.github.io/glassform/#/languages) · [Fidelity](#how-close-to-native) · [Install](#install)

[![CI](https://github.com/Gitguy268/glassform/actions/workflows/ci.yml/badge.svg)](https://github.com/Gitguy268/glassform/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Browsers](https://img.shields.io/badge/browsers-Chromium%20%C2%B7%20Firefox%20%C2%B7%20Safari-555)
![Backends](https://img.shields.io/badge/backends-WebGPU%20%C2%B7%20WebGL2%20%C2%B7%20CSS-555)

<img src="docs/media/demo.webp" alt="Three glass shapes floating and melting into each other over a moving colourful backdrop" width="860">

</div>

glassform renders Apple-style liquid glass on the web: a lens that bends what is behind it toward the rim, a bright edge facing the light, a soft one facing away, a gentle lift of the colours underneath, and shapes that melt together when they come close. It runs on WebGPU where the browser has an adapter, on WebGL2 everywhere else, and as plain CSS over ordinary pages. The same measured recipe also drives a Rust engine with bindings for eight languages, and ports for SwiftUI, Compose, Flutter, Godot and Bevy.

I built it on [liquid-dom](https://github.com/AndrewPrifer/liquid-dom) by Andras Prifer, which is WebGPU-only and needs a Chrome flag for DOM content. glassform adds the WebGL2 backend, works with the HTML-in-Canvas API that now ships in Chromium, adds fallbacks for Firefox and Safari, SwiftUI-style materials, a CSS tier, and a harness that measures the result against native SwiftUI glass.

## What runs where

| Browser | Renderer | Live HTML behind GPU glass | CSS tier refraction |
| --- | --- | --- | --- |
| Chrome, Edge, Brave, Opera 159+ | WebGPU, else WebGL2 | Yes, through HTML-in-Canvas | Yes |
| Safari 26+ | WebGPU, else WebGL2 | Snapshot, or live overlay on top | Blur and colour only |
| Firefox | WebGPU where enabled, else WebGL2 | Snapshot, or live overlay on top | Blur and colour only |

Images, video, canvases and Three.js or React Three Fiber scenes refract in every browser. Backends and content modes are picked by feature detection.

## Packages

| Package | Use it when |
| --- | --- |
| [`@glassform/react`](packages/react) | You write React. `LiquidCanvas` for GPU glass, `GlassSurface` for glass over page content. |
| [`@glassform/css`](packages/css) | Glass over an ordinary page without a framework: `glass(el)` or `<glass-surface>`. |
| [`@glassform/vue`](packages/vue), [`svelte`](packages/svelte), [`solid`](packages/solid), [`angular`](packages/angular) | Glass over page content in one of these frameworks. |
| [`@glassform/tailwind`](packages/tailwind) | Tailwind utilities such as `glass` and `glass-tint-blue-500/60`, without JavaScript or a lens. |
| [`@glassform/core`](packages/core) | Imperative scene graph, `Renderer` (WebGPU and WebGL2), materials and content sources. |
| [`@glassform/three`](packages/three) | You render a Three.js scene and want glass over it. |
| [`@glassform/r3f`](packages/r3f) | React Three Fiber. |
| [`@glassform/layout`](packages/layout) | SwiftUI-style layout with no renderer attached. |

## Other languages

Each folder has a readme with its own install steps and a tested example. The [Languages page](https://gitguy268.github.io/glassform/#/languages) shows them side by side.

| For | Folder | What you get |
| --- | --- | --- |
| Rust | [`crates/glassform`](crates/glassform) | Glass drawn onto an image, on the CPU; also a command |
| C and C++ | [`bindings/c`](bindings/c) | The Rust engine as a library with a CMake example |
| Python | [`bindings/python`](bindings/python) | The Rust engine for Pillow, NumPy and bytes |
| Go | [`bindings/go`](bindings/go) | The Rust engine as WebAssembly, no C compiler |
| C# | [`bindings/dotnet`](bindings/dotnet) | The Rust engine for .NET |
| Java 22+ | [`bindings/java`](bindings/java) | The Rust engine for `BufferedImage` and bytes |
| Ruby, PHP, Zig | [`ruby`](bindings/ruby), [`php`](bindings/php), [`zig`](bindings/zig) | The Rust engine for bytes |
| SwiftUI | [`ports/swift`](ports/swift) | Apple's own glass on macOS 26, iOS 26 and newer, the same look in Metal before that |
| Compose | [`ports/compose`](ports/compose) | A modifier for the desktop and Android 13+ |
| Flutter | [`ports/flutter`](ports/flutter) | A widget; the lens needs Impeller |
| Godot 4 | [`ports/godot`](ports/godot) | A control node |
| Bevy 0.20 | [`crates/glassform-bevy`](crates/glassform-bevy) | A component for UI nodes |

All languages that draw onto an image take the same scene:

```python
import glassform
from PIL import Image

photo = Image.open("photo.png")
scene = {"shapes": [{"x": 40, "y": 60, "w": 240, "h": 80, "tint": "#0a84ff"}]}
glassform.render(photo, scene).save("out.png")
```

## Install

For the web packages, build them from this repository; they are not on npm yet. You need Node.js 22+ and pnpm 10.

```sh
git clone https://github.com/Gitguy268/glassform.git
cd glassform
pnpm install
pnpm build
pnpm --filter @glassform/site dev     # the site with every demo, on http://127.0.0.1:5199
```

To use the packages in another project before they are published, add them as `file:` or `link:` dependencies pointing at `packages/<name>`.

## Use

```tsx
import { LiquidCanvas, ZStack, Html, Frame, GlassContainer, Glass, GlassSurface } from '@glassform/react'

// GPU glass over an image, video or canvas: refracts in every browser.
<LiquidCanvas style={{ width: 420, height: 280 }}>
  <ZStack>
    <Html zIndex={-1} sizing="fill" source={coverImage} fit="cover" />
    <GlassContainer material={{ variant: 'regular' }} spacing={24}>
      <Frame width={260} height={64}>
        <Glass cornerRadius={32} onClick={play} />
      </Frame>
    </GlassContainer>
  </ZStack>
</LiquidCanvas>

// Glass over the page itself, no canvas.
<GlassSurface cornerRadius="capsule" interactive>Play</GlassSurface>
```

```js
import { Renderer, Scene, Html, Container, Glass, resolveMaterial } from '@glassform/core'

const scene = new Scene()
scene.add(new Html({ width: 800, height: 600, zIndex: -1, source: video }))
const container = new Container({ ...resolveMaterial({ variant: 'clear' }), x: 120, y: 120 })
container.add(new Glass({ width: 280, height: 96, cornerRadius: 48 }))
scene.add(container)

const renderer = new Renderer({ scene }) // backend: 'auto' | 'webgpu' | 'webgl2'
document.body.append(renderer.canvas)
console.log(await renderer.ready)         // 'webgpu' or 'webgl2'
```

The [docs page](https://gitguy268.github.io/glassform/#/docs) covers every prop, Three.js, React Three Fiber and the CSS tier.

<img src="docs/media/playground.webp" alt="The playground: three draggable glass shapes over a colourful backdrop next to sliders for blur, refraction, saturation and light" width="100%">

## How close to native

The [`fidelity/`](fidelity) folder measures the difference with Apple's own glass:

- `native/capture.sh` builds a small SwiftUI app, renders 41 scenes with `.glassEffect()` in active windows and captures them, along with the Core Animation filter values macOS uses. It needs the Command Line Tools and no permissions.
- `score.mjs` renders the same scenes in every engine and compares them inside the glass plus a 24 px halo.

| Engine | Renderer | Mean SSIM | Mean ΔE2000 | Pixels under ΔE 2 |
| --- | --- | --- | --- | --- |
| Chromium | WebGPU | 0.992 | 0.50 | 95.8 % |
| Chromium | WebGL2 | 0.992 | 0.50 | 95.8 % |
| Firefox | WebGL2 | 0.992 | 0.50 | 95.8 % |
| Safari (WebKit) | WebGPU | 0.992 | 0.50 | 95.8 % |
| Chromium | CSS tier | 0.965 | 1.32 | 82.7 % |
| Chromium | CSS tier, SVG filter off | 0.910 | 3.15 | 68.3 % |
| Chromium | CSS classes, Tailwind | 0.902 | 3.42 | 63.6 % |

| Outside the browser | Mean SSIM | Mean ΔE2000 | Pixels under ΔE 2 |
| --- | --- | --- | --- |
| Rust and the languages that call it | 0.992 | 0.49 | 95.9 % |
| SwiftUI before macOS 26 | 0.993 | 0.48 | 96.3 % |
| Compose on the desktop | 0.993 | 0.51 | 95.6 % |
| Compose for Android, shader run on the desktop | 0.990 | 0.55 | 94.3 % |
| Godot | 0.990 | 0.54 | 94.3 % |
| Flutter | 0.989 | 0.56 | 93.9 % |
| Bevy | 0.989 | 0.59 | 92.7 % |

The app and game ports draw one shape per element, so their scores leave out the scene with melting shapes.

Measured on 2026-12-31 against macOS 27.2.1; macOS 27.3.1 draws the same scenes the same way. A ΔE2000 around 1 is the smallest colour difference most people can see side by side. The worst GPU scene averages 1.04 (a light card over high-contrast stripes) and the best 0.10.

The recipe was tuned on 343 other captures. On 89 captures it never saw, two backgrounds among them, the shared recipe scores SSIM 0.992 and ΔE 0.61 (Rust engine). Twelve of those are in [`fidelity/holdout`](fidelity/holdout) and run as a test.

<img src="docs/media/compare.webp" alt="Four scenes, each rendered by SwiftUI and by glassform side by side" width="100%">

The first version reported SSIM 0.941. Its reference captures came from an inactive window, where macOS draws glass greyer, blurrier and without a rim light, so it matched the wrong look. Scored against the new captures it gets SSIM 0.842 and ΔE 6.86.

<details>
<summary>Where it still differs</summary>

- Edges are the weakest part: thin lines of pixels along the rim and around the corners differ, most visibly on clear glass over hard stripes.
- Safari and Firefox do not render SVG filters on a backdrop, so the CSS tier has no lens there.
- macOS greys glass out when its window loses focus. glassform always draws the active look.
- The recipe comes from macOS captures. iOS and future OS versions may look different.

</details>

## Tested

| What | Where | Result |
| --- | --- | --- |
| Unit tests (layout, core, css, react) | Node, vitest | 147 pass |
| Lens size rules against the filter values macOS reports, 40 scenes | Node, vitest | pass |
| Backend selection, forced WebGL2, refraction, content modes, clicks on glass content | Chromium, Chromium with WebGPU, Firefox, WebKit (Playwright 1.66) | pass |
| Three.js WebGLRenderer path, CSS tier | same four | pass |
| CSS tier with reduced transparency and reduced motion | Chromium | pass |
| WebGL2 vs WebGPU parity | Chromium with WebGPU | pass |
| Fidelity against native SwiftUI glass, 41 scenes | all four, vs macOS 27.2.1 captures | SSIM 0.992, ΔE 0.50 |
| Site pages load without console errors | same four | pass |
| Vue, Svelte, Solid, Angular, Tailwind and plain classes | same four | pass |
| Rust engine, C, C++, Python, Go, C#, Java, Ruby, PHP, Zig: 41 scenes within 1 of 255 levels of Rust, bad input gives an error | macOS, Linux in CI; Windows in CI for C, C++, Python, Go, C# and Java | pass |
| SwiftUI, Compose, Flutter, Godot, Bevy: 40 scenes against native glass | M4 Mac; in CI also Compose and Godot on Linux, and Flutter | SSIM 0.989 or higher |
| Compile for iOS and Android | CI | pass |

## Not tested

| What | Why |
| --- | --- |
| Real Safari and Firefox `backdrop-filter` rendering | Playwright's WebKit and Firefox screenshots leave it out; the CSS tier is checked by computed style there, and scored in Chromium with the SVG filter off |
| iOS and Android, in browsers and with the SwiftUI, Compose and Flutter ports | no devices in the test setup, so speed on phones is unknown |
| SwiftUI port on a real system before macOS 26 | the fallback was forced on macOS 27 |
| Angular before version 22 | not installed in the tests |
| Windows and Linux GPUs | tests ran on an Apple M4 Mac |
| WebGPU and Firefox WebGL2 in CI | GitHub's runners have no GPU, so CI skips those tests (with a stated reason); they run locally |

<details>
<summary>How it works</summary>

The scene graph and layout come from liquid-dom. Shapes in a container share one signed distance field, so they can melt together.

Glass made with a material uses the recipe in `packages/core/src/native-glass.ts`. The lens shifts the backdrop by `amount * (1 - sqrt(1 - u²))`, where `u` runs from 1 at the edge to 0 at the lens depth, and both grow with the shape's short side. Regular glass then blends the sharp image with a wide blur that only lightens (light mode) or darkens (dark mode), takes up some of the colour around it on large shapes, and maps the result through a face curve. A rim light from above and below, a thin dark outline and a shadow that grows with the shape finish it. The numbers come from Core Animation's `glassBackground` filter and from captures of test charts; [`docs/PROGRESS.md`](docs/PROGRESS.md) lists them.

Containers without a material keep liquid-dom's hand-tunable lens: bezel profiles, index of refraction, a movable light and dispersion.

The WGSL passes in `packages/core/src/shaders.ts` have GLSL twins in `shaders-glsl.ts`. Storage buffers become RGBA32F data textures, uniform structs become vec4 arrays, and the CPU packing in `shape-packing.ts` feeds both.

Html nodes get their pixels in one of four ways: live DOM through HTML-in-Canvas (`content="drawable"`, `drawElementImageToTexture`), a media source, a DOM snapshot made with modern-screenshot, or a live overlay that sits above the canvas. Content on glass stays real, clickable DOM in every mode.

</details>

<details>
<summary>Project layout</summary>

| Path | What |
| --- | --- |
| `packages/*` | the web packages |
| `crates/*` | the Rust engine, its C interface and the Bevy port |
| `bindings/*` | the Rust engine in other languages |
| `ports/*` | SwiftUI, Compose, Flutter and Godot |
| `spec/` | the recipe as JSON, test values and the shader of the ports, written by `scripts/export-recipe.mjs` |
| `apps/site` | the site: showcase, playground, CSS tier, 3D, languages, fidelity, docs |
| `demo/*` | smaller examples from liquid-dom (minimal, blending, Three.js) |
| `fidelity/` | native reference app, scenes, scorer |
| `e2e/` | Playwright tests and test pages |
| `scripts/` | generated artwork, README media and recipe files |

</details>

## Credits

- [liquid-dom](https://github.com/AndrewPrifer/liquid-dom) by Andras Prifer (MIT): the scene graph, WebGPU renderer, layout engine, React, Three.js and R3F packages and the showcase demos.
- [liquid-glass-studio](https://github.com/iyinchao/liquid-glass-studio) by Charles Yin (MIT): ideas for the dual-backend design and the list of effects.
- [liquid-glass](https://github.com/shuding/liquid-glass) by Shu Ding (MIT): the SVG displacement idea behind the CSS tier.

See [NOTICE](NOTICE) for details. Not affiliated with Apple. "Liquid Glass" is Apple's name for its design material.

## License

MIT. See [LICENSE](LICENSE). Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).
