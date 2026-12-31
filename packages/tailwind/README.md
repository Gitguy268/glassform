# @glassform/tailwind

Liquid glass utilities for Tailwind CSS 4.1 and newer. Only CSS, no JavaScript.

## Install

From a clone of the repository (the packages are not on npm yet):

```sh
pnpm install && pnpm build
```

## Use

```css
@import 'tailwindcss';
@import '@glassform/tailwind';
```

```html
<nav class="glass rounded-full px-6 py-3">Menu</nav>
<button class="glass glass-tint-blue-500/60 rounded-full px-6 py-3 text-white">Play</button>
```

| Utility | Glass |
| --- | --- |
| `glass` | regular; dark where your `dark:` variant applies |
| `glass-light`, `glass-dark` | regular, always light or always dark |
| `glass-clear` | clear |
| `glass-tint-<color>` | tint from your theme, with an optional opacity such as `/60`; also `glass-tint-[#0a84ff]` |

An element needs one of the first four. All of them take variants, such as `hover:glass-tint-red-500`.

## Limits

- No lens: the page behind the glass is blurred and recoloured, not refracted. [@glassform/css](../css) adds the lens in Chromium with a little JavaScript.
- The look is that of a 64 px control. Apple's glass changes a little with its size; these classes do not.
- A tint is a flat colour, so an opaque one hides the page.
- The classes use `::before` and `::after` of the element.
- With `prefers-reduced-transparency` the surface turns solid.

The numbers come from the same recipe as every other glassform renderer. Against the 41 captures of SwiftUI glass these classes score SSIM 0.902 and a mean ΔE2000 of 3.42.

## License

MIT
