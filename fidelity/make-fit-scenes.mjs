// Writes many random scenes, and extra backgrounds for them, to tune the recipe on.
//   node fidelity/make-fit-scenes.mjs <folder>
//   GlassformReference --capture --scenes <folder>/scenes.json --backgrounds <folder>/backgrounds --out <folder>/captures
// Scenes marked `"holdout": true` are never tuned on: a fifth of the scenes, and
// everything on the backgrounds `confetti` and `panels`. The result is the same
// on every run.
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const out = process.argv[2]
if (!out) throw new Error('usage: node fidelity/make-fit-scenes.mjs <folder>')
const source = fileURLToPath(new URL('./backgrounds/', import.meta.url))
mkdirSync(`${out}/backgrounds`, { recursive: true })
for (const name of readdirSync(source)) if (name.endsWith('.png') && !name.startsWith('.')) copyFileSync(source + name, `${out}/backgrounds/${name}`)

let state = 7
function random(low = 0, high = 1) {
  state = (state + 0x6d2b79f5) | 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return low + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (high - low)
}
const pick = (list) => list[Math.floor(random(0, list.length))]
const W = 360, H = 240

/** Paints a 2x background; `color(x, y)` gets points and returns 0-255 RGB. Four samples per pixel. */
function background(name, color) {
  const png = new PNG({ width: W * 2, height: H * 2 })
  for (let y = 0; y < H * 2; y += 1) {
    for (let x = 0; x < W * 2; x += 1) {
      const sum = [0, 0, 0]
      for (const [dx, dy] of [[0.125, 0.125], [0.375, 0.125], [0.125, 0.375], [0.375, 0.375]]) {
        color(x / 2 + dx, y / 2 + dy).forEach((v, i) => { sum[i] += v / 4 })
      }
      png.data.set([...sum.map(Math.round), 255], (y * W * 2 + x) * 4)
    }
  }
  writeFileSync(`${out}/backgrounds/${name}.png`, PNG.sync.write(png))
}
const rgb = (low, high) => [random(low, high), random(low, high), random(low, high)]
const layered = (base, items, inside) => (x, y) => {
  let color = base
  for (const item of items) if (inside(item, x, y)) color = item.color
  return color
}
const rects = (count, low, high, size) => Array.from({ length: count }, () => ({ x: random(-20, W), y: random(-20, H), w: random(...size), h: random(...size), color: rgb(low, high) }))
const inRect = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h
const inCircle = (c, x, y) => Math.hypot(x - c.x, y - c.y) < c.w / 2

const bands = Array.from({ length: 40 }, () => rgb(0, 255))
background('diagonal', (x, y) => bands[Math.floor((x + y * 0.7) / 14) % 40])
background('mosaic', layered([128, 128, 128], rects(140, 0, 255, [15, 70]), inRect))
const glows = Array.from({ length: 9 }, () => ({ x: random(0, W), y: random(0, H), r: random(40, 130), color: rgb(20, 150) }))
background('dusk', (x, y) => glows.reduce((sum, g) => {
  const share = Math.exp(-((x - g.x) ** 2 + (y - g.y) ** 2) / (g.r * g.r))
  return sum.map((v, i) => Math.min(v + share * g.color[i], 255))
}, [12, 14, 26]))
background('confetti', layered([246, 243, 236], rects(260, 20, 255, [4, 34]), inCircle))
background('panels', layered([236, 238, 242], [
  { x: 0, y: 0, w: 96, h: H, color: [28, 30, 38] }, { x: 96, y: 0, w: W, h: 36, color: [255, 255, 255] },
  ...rects(9, 40, 235, [40, 110]),
  ...Array.from({ length: 46 }, (_, i) => ({ x: 104 + (i % 2) * 130, y: 44 + Math.floor(i / 2) * 8.5, w: random(40, 118), h: 2.5, color: rgb(40, 120) })),
], inRect))

const TRAIN = ['stripes', 'photo', 'gradient', 'checker', 'text', 'diagonal', 'mosaic', 'dusk', 'white', 'black']
const scenes = []
for (let index = 0; index < 400; index += 1) {
  const holdoutBackground = index % 8 === 7
  const variant = random() < 0.3 ? 'clear' : 'regular'
  const appearance = random() < 0.4 ? 'dark' : 'light'
  const kind = pick(['capsule', 'capsule', 'circle', 'rect', 'rect', 'rect'])
  const round = (value) => Math.round(value * 2) / 2
  const h = round(24 * (220 / 24) ** random(0, 1))
  const w = kind === 'circle' ? h : round(random(h, 340))
  const tint = random() < 0.15 ? `#${rgb(0, 255).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}${pick(['', '', '80'])}` : undefined
  const shape = {
    x: round(random(4, W - w - 4)), y: round(random(4, H - h - 4)), w, h, shape: kind, variant,
    ...(kind === 'rect' ? { radius: round(random(4, h / 2)) } : {}), ...(tint ? { tint } : {}),
  }
  scenes.push({
    id: `fit-${String(index).padStart(3, '0')}`, size: [W, H], appearance, spacing: null,
    background: holdoutBackground ? pick(['confetti', 'panels']) : pick(TRAIN),
    holdout: holdoutBackground || random() < 0.1, shapes: [shape],
  })
}
// Pairs that melt together.
for (let index = 0; index < 32; index += 1) {
  const size = Math.round(random(36, 100))
  const gap = Math.round(random(-10, 30))
  const variant = pick(['regular', 'clear'])
  const second = Math.round(size * random(0.6, 1))
  scenes.push({
    id: `melt-${String(index).padStart(2, '0')}`, size: [W, H], appearance: pick(['light', 'dark']),
    spacing: Math.round(random(8, 48)), background: index % 4 === 3 ? pick(['confetti', 'panels']) : pick(TRAIN.slice(0, 7)), holdout: index % 4 === 3,
    shapes: [
      { x: 60, y: 60, w: size, h: size, shape: 'circle', variant },
      { x: 60 + size + gap, y: 60 + Math.round(random(-20, 20)), w: second, h: second, shape: 'circle', variant },
    ],
  })
}
writeFileSync(`${out}/scenes.json`, JSON.stringify({ version: 1, scale: 2, scenes }, null, 1) + '\n')
console.log(`${scenes.length} scenes, ${scenes.filter((s) => s.holdout).length} held back`)
