# @glassform/css

Liquid glass over ordinary page content: text, scrolling lists, video. No canvas and no GPU context, so you can use as many surfaces as you like.

It draws the same macOS recipe as the GPU renderer. In Chromium one SVG filter does nearly all of it: the lens, the blur layers, the face curve and the tint, with `corner-shape` for continuous corners. Firefox and Safari parse `backdrop-filter: url()` but do not render it, so they get stacked blur and colour filters, the rim light and the shadow, without the lens.

Against 41 captures of SwiftUI glass it scores a mean ΔE2000 of 1.32 with the SVG filter and 3.15 without (the GPU renderer scores 0.50).

With `prefers-reduced-transparency` a surface turns solid and keeps its rim and shadow, and with `prefers-reduced-motion` a press no longer makes it bounce.

## Install

From a clone of the repository (the packages are not on npm yet):

```sh
pnpm install && pnpm build
```

## Use

```html
<script type="module">import '@glassform/css/element'</script>

<glass-surface corner-radius="capsule" interactive>Play</glass-surface>
<glass-surface variant="clear" tint="#0a84ff" corner-radius="24">Tinted</glass-surface>
```

```js
import { glass } from '@glassform/css'

const handle = glass(document.querySelector('.toolbar'), {
  variant: 'regular',     // 'regular' | 'clear' | 'identity'
  appearance: 'auto',     // 'light' | 'dark' | 'auto' (prefers-color-scheme)
  cornerRadius: 'capsule',// px, 'capsule' or 'auto' (reads border-radius)
  cornerSmoothing: 0.6,   // 0 circular, 0.6 iOS-like
  refraction: 'auto',     // 'auto' | 'svg' | 'none'
  interactive: true,      // pointer highlight and press bounce
  params: { blur: 8 },    // override any material parameter
})
handle.update({ tint: '#ff3b30' })
handle.refracting         // true where SVG refraction is active
handle.destroy()
```

`update()` changes some options and keeps the others; `replace()` puts the ones you leave out back to their defaults.

React, Vue, Svelte, Solid and Angular have their own packages: `@glassform/react`, `vue`, `svelte`, `solid` and `angular`.

### Without JavaScript

```html
<link rel="stylesheet" href="node_modules/@glassform/css/glass.css">

<nav class="glass" style="border-radius: 24px">Menu</nav>
<button class="glass-clear" style="border-radius: 24px; --glass-tint: #0a84ff80">Play</button>
```

`glass` follows the colour scheme, `glass-light` and `glass-dark` do not, and `glass-clear` is the clear variant. These classes have no lens, look like a 64 px control at every size, and use `::before` and `::after`. They score SSIM 0.902 and a mean ΔE2000 of 3.42. For Tailwind there is `@glassform/tailwind`.

## Notes

- The element gets `position: relative` (if static) and `z-index: 0` so its layers sit under its content. `isolation: isolate` is avoided on purpose: WebKit and Firefox treat it as a backdrop root, and the blur would see nothing.
- The engine check for SVG refraction (`supportsSvgBackdropFilter()`) is the only place glassform looks at the browser brand. Rendering support for `backdrop-filter: url()` cannot be detected from script.
- For glass over images, video, canvases or 3D scenes, the GPU renderer in `@glassform/core` refracts in every browser.

## License

MIT. The refraction idea comes from [shuding/liquid-glass](https://github.com/shuding/liquid-glass) (MIT); see NOTICE.
