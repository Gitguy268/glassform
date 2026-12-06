# glassform/fx

Small page effects for plain HTML sites. You copy the folder into a project. There is no build step and no npm package, and it works from `file://`.

```html
<link rel="stylesheet" href="fx/fx.css">
<script src="fx/fx.js" defer></script>
<script src="fx/shader-hero.js" defer></script> <!-- only if you use data-fx-shader -->
```

| Effect | How |
|---|---|
| Grain over the page | `<body class="fx-grain-page">` |
| Grain on one element | `class="fx-grain"` |
| Paper texture | `class="fx-paper"` |
| Halftone fade | `class="fx-halftone"` |
| Fluted glass | `class="fx-fluted"` |
| Shader background (grain, mesh or dither gradient) | `data-fx-shader="grain" data-colors="#a,#b,#c" data-shape="wave"` |
| Blur-in | `class="fx-blur-in"` |
| Word-by-word reveal | `data-fx-words` |
| Text scramble | `data-fx-scramble="700"` (duration in ms) |
| Rise on scroll | `class="fx-rise"` |
| Stagger children | `data-fx-stagger` |
| Stacking scroll cards | `class="fx-stack"` on the parent |
| Logo marquee | `.fx-marquee > .fx-track`, with the items repeated once and `aria-hidden="true"` on the copies |
| Spotlight cursor | `class="fx-spotlight"` |
| Parallax | `class="fx-parallax"` and `--fx-depth` |
| Fade-out logo footer | `class="fx-footer-word"` |
| Dot-grid digits | `data-fx-dots` |
| Press feedback | `class="fx-press"` |
| Sounds (off by default) | `data-fx-sound-toggle` on a button, and `data-fx-sound="click"` or `data-fx-sound="hover"` on elements |
| Page transitions | on by default between pages of the same site (View Transitions) |

How the effects behave:
- Everything turns static under `prefers-reduced-motion`.
- Content that is hidden until it scrolls into view stays visible if JS does not run.
- The shader loads only when it comes near the viewport.
- Without WebGL2 the shader falls back to a CSS gradient, which you set with `--fx-fallback`.

Run `fx/test.html` to see every effect on one page. Then run `pnpm e2e fx.spec` to check them.

`vendor/paper-shaders.min.js` is a subset of [Paper Shaders](https://github.com/paper-design/shaders) 0.0.82, released under Apache-2.0. Keep `paper-shaders.LICENSE` and `paper-shaders.NOTICE` next to it.

[MOTION.md](MOTION.md) has the 19-point motion checklist used to review pages.
