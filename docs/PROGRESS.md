# glassform progress

Plan: `~/.claude/plans/create-the-best-liquid-recursive-engelbart-of-a9615da3-7964-4575-9602-fbea3727bf33.md`

## Decisions (user, 2026-11-25)
- Name glassform, `@glassform/*`, MIT. Sources: liquid-dom@dd342ab, liquid-glass-studio@36e8ef2, shuding/liquid-glass@a2d2e84 (all MIT).
- Fidelity is measured against native SwiftUI captures (SSIM/ΔE), not promised.
- Live DOM on Firefox/WebKit: CSS tier by default, opt-in snapshot.
- Publish: GitHub + Pages + Vercel + rolling release + portfolio card. npm later (packages npm-ready, not published).
- Repo lives at /Volumes/sandisk/pro/glassform (exFAT: symlinks OK, hardlinks not; `.npmrc` package-import-method=copy; core.fileMode=false).

## Engine probe (Playwright 1.65.1, 2026-11-25, `node e2e/probe.mjs`)
| engine | WebGL2 | float RT | WebGPU adapter | HTML-in-Canvas |
|---|---|---|---|---|
| Chromium 159 headless | yes (SwiftShader) | yes | no | yes, shipped by default |
| Chromium 159 + `--enable-unsafe-webgpu --use-angle=metal` | yes (Metal M4) | yes | yes | yes |
| Firefox 159 | yes | EXT_color_buffer_float yes, half_float no | no | no |
| WebKit (Safari 27.2) | yes | yes | yes | no |

- HTML-in-Canvas in Chromium 159 uses the renamed API: canvas `content="drawable"` (not `layoutsubtree`), children need `drawable`, 2D `drawElementImage(el, x, y)`, WebGPU `queue.drawElementImageToTexture({ source: el }, { texture, size })` (not `copyElementImageToTexture`), WebGL `texElementSubImage2D(target, level, x, y, el, { width, height })`. Paint events still carry `changedElements`. liquid-dom@dd342ab uses the old names, so its DOM path does nothing in stock Chromium until updated.
- `CSS.supports`/style parsing says `backdrop-filter: url()` everywhere; only Chromium renders it, so that one sub-feature needs an engine check.
- No float render-target fallback is needed (every engine has EXT_color_buffer_float).

## Native reference (fidelity/)
- `fidelity/native/probe-macos-27.2.1.txt`: liquid-dom's AppKit runtime probe. NSGlassEffectView uses a private `glassBackground` CAFilter (inner refraction -60/20, blur 5, face colour matrix white 1.125 black 0.08 saturation 1.3, key-fill highlight angle π/2 spread 2π/3 amount 0.5, aberration null) plus `vibrantColorMatrix` filters.
- `GlassformReference.app` (swiftc, CLT only) renders `fidelity/scenes.json` (41 scenes) with SwiftUI `.glassEffect()` and captures them with ScreenCaptureKit. It needs Screen Recording permission (asked 2026-11-25, pending). CARenderer and cacheDisplay do not include glass (window-server effect).
- Run: `fidelity/native/capture.sh` (one scene: `GLASSFORM_SCENE=<id>`). Rebuilding the app changes its ad-hoc signature, so the permission may need granting again.

## Done
- [x] Import liquid-dom packages as @glassform/* (96 upstream tests green)
- [x] Fidelity scenes, backgrounds, native capture app (captures pending permission)
- [x] Engine probe
- [x] HTML-in-Canvas compat (new names; drawable hosts carry no CSS transform under the geometry API)
- [x] Content modes: element / media / snapshot (modern-screenshot) / overlay; Renderer.overlay sibling
- [x] WebGL2 backend (shaders-glsl.ts, webgl2/*), shared CPU packing; Chromium WebGL2 vs WebGPU SSIM 0.99999999
- [x] Face colour matrix + key light in both shader sets; materials.ts presets (seeded from probe, untuned)
- [x] fidelity/score.mjs (SSIM + CIEDE2000, mask = shapes + 24px halo)
- [x] @glassform/css (backdrop-filter tier + Chromium SVG refraction) and React GlassSurface
- [x] React: material prop, backend prop, Html source/fit/fallback
- [x] Three/R3F: WebGL2 path (classic WebGLRenderer + WebGPURenderer WebGL fallback), verified in 3 engines

## Gotchas
- Playwright WebKit/Firefox screenshots (headless and headed) do not include backdrop-filter; CSS tier is checked visually in Chromium and by computed style elsewhere.
- isolation:isolate is a backdrop root in WebKit/Firefox; the CSS tier uses z-index:0 instead.
- Three leaves CULL_FACE on; the attribute-less fullscreen triangle is clockwise, so GL passes disable culling.
- Three render targets are bottom-up: WebGl2GlassCore.render({ backdropFlipY: true }).
- GlassformReference needs its own Removable Volumes access, so it stages in ~/Library/Caches/glassform-fidelity.

## Status 2026-11-25 evening
- Done: site (apps/site), e2e (25 pass), repo files, README, CI + Pages workflows, history purged of third-party demo images.
- 41 native captures + per-scene filter dumps committed (fidelity/native/capture-all.sh, one launch per scene: the app segfaults after 2 scenes because windows are released on close; fix `win.isReleasedWhenClosed = false` in main.swift AFTER captures, since a rebuild loses the Screen Recording grant).
- Native values differ by variant (see materials.ts table). Added faceMaxLuma + adaptiveBezel (both shader sets).
- Baseline before tuning (chromium-webgpu): mean SSIM 0.741, ΔE 6.67. Native blur is much wider than CA radius 5 suggests; presets start at blur 14/16, no shadow.
- tune.mjs was started in the background (log: session scratchpad tune.log); it writes packages/core/src/presets.generated.ts and fidelity/tuning.json when done. If it did not finish, rerun `node fidelity/tune.mjs --minutes 11`.

## Tuned 2026-11-25
All engines: SSIM 0.941, ΔE 2.10, 70.5 % under ΔE 2 (before: 0.741 / 6.67). TINT_STRENGTH fitted to 0.08. Swift crash fixed in source (rebuild needs the permission again).

## Next (done unless noted)
1. Check presets.generated.ts, rebuild core, `node fidelity/score.mjs`, `node fidelity/publish-report.mjs`; put the real scores in README (How close to native / Tested tables) and drop the "pending" text.
2. Run `pnpm e2e`, rebuild site, recapture media (scripts/capture-media.mjs).
3. Publish: gh repo create Gitguy268/glassform --public (topics, description, homepage), push (gh credential helper), enable Pages (workflow), Vercel deploy (--archive=tgz), rolling release via ~/rolling-release (kind web, pages ["Pages","pages.yml"]), portfolio card (check.mjs count +1).

## Better fit (2026-12-31)
- `fidelity/make-fit-scenes.mjs` writes 432 random scenes; `fidelity/fit` maps the error and tunes the numbers with the Rust engine. 89 scenes are held back: SSIM 0.9858 -> 0.9916, dE 0.750 -> 0.606, edge dE 2.94 -> 1.89. The 41 scenes: 0.992 / 0.50 on every GPU engine, CSS tier 0.965 / 1.32.
- New in the formula: a group shares its optics (lens from the smallest shape, brightness and spill from the largest); regular glass mixes in an outward refraction in the last point before the edge; the tint covers the hairline except on dark glass; glow, line and hairline numbers differ per variant; corners are fitted to SwiftUI's own paths.
- Tried without gain: a softer or shifted edge, a blur share that changes with depth, a 2x lens map in the CSS tier. `fill`, the clear blur share and `sharpBlur` stay at their old values, because tuning them made two of the 41 scenes worse.
- The numbers in the laws below are from the first fit; `native-glass.ts` has the current ones.

## Native model rebuild (2026-12-17, branch `native-model`)
- The November captures were taken from an **inactive window**: no rim light, heavy blur, no visible lens. The 0.941 score measured the wrong look. The old renderer scores SSIM 0.842 / dE 6.86 on the active captures.
- `fidelity/native/capture.sh` captures its own windows through `SCShareableContent.currentProcess` (no Screen Recording permission) and makes every window report itself active. `--inactive` on the app gives the old look. Two runs give byte-identical PNGs.
- Result: every GPU engine SSIM 0.9881, dE 0.575, 95.0 % under dE 2. CSS tier 0.954 / 1.47 (Chromium SVG filter), 0.909 / 3.16 (filter off).
- Frame cost: about 12 % more than the old shader (60 vs 54 ms, WebGL2, 2880x1800, four shapes, forced readback, M4).
- tune.mjs, tuning.json and presets.generated.ts are gone; numbers live in `native-glass.ts` and `materials.ts`.

Laws (s = short side in pt, t = clamp((s-64)/96), d = depth from the edge in pt, blur radii are about 2.2 sigma):
- lens: displacement = amount * (1 - sqrt(1 - (1 - d/h)^2)), inward. regular amount min(s/2, 60), h min(s/4, 20); clear amount min(0.65 s, 60), h min(0.36 s, 20). `tests/native-glass.test.ts` checks these against Core Animation's own values.
- direction (lens and rim): radial from a corner box of r * (1 + 0.528665 * smoothing), straight out from the sides. Regular glass with s > 64 turns it halfway to position / half size.
- corners: each axis is smoothed by min(1, (half/r - 1) / 0.528665); |x/ex|^px + |y/ey|^py = 1 with e = r (1 + 0.3 a), p = 2 + 0.75 a. Within half a point of SwiftUI's outline.
- backdrop, clear: 50 % sharp + 50 % displaced blur (radius 4.8). regular: sharp mixed with a displaced blur (radius 9) by t, then 90 % lighten (light) or darken (dark) with an undisplaced blur (radius 32), then 50 % of that blur.
- spill: t * 0.196 (light) or t * 0.113 (dark) of a blur with sigma 55 pt.
- face clear: sat 1.11, white 1.08, black 0.125 (same in light and dark). regular dark: 1.3 / 1.125 / 0.125, then * (1 - (1 - m) * 0.892 * luma^1.15), m = 0.6 - 0.25 clamp((s-64)/40). regular light: 1.2 / 1.03 / 0.4 with gain 0.65 and m = 0.94, then 20 % white fill, chroma * 1.6. Large shapes add t * (a + b L + c L^2), see `lift`.
- rim: c + (line(d) W(angle) + glow(d)) * (M c - c) with the vibrantColorMatrix M per variant; hairline outside the edge subtracts 0.25.
- tint: 3x4 matrix on the face colour; light maps luma 0 -> table(hsv), luma 1 -> the tint itself; regular dark uses its own table.
- shadow: black 0.3, y 8, radius 53 at 160 pt; a tenth of it on small controls.

Gotchas:
- TypeScript 7 has no compiler API, which tsup needs; it is pinned to 6.0 and Dependabot ignores the major.
- A CSS superellipse has one exponent for both axes, so the CSS tier keeps plain arcs for capsules.
- Vercel only updates through a manual CLI deploy.
