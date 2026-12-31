// Scores glassform against native SwiftUI captures.
//   node fidelity/score.mjs [--engines chromium-webgpu,chromium-webgl2,chromium-css,chromium-css-blur,chromium-css-classes,firefox,webkit] [--scenes id,id] [--params json]
//   node fidelity/score.mjs --images rust=fidelity/out/rust,python=folder
// --images scores PNGs that another renderer drew of the same scenes; scenes
// without a PNG are left out, and --min-ssim 0.95 fails when one of these
// renderers scores lower. Writes fidelity/out/<engine>/<scene>.png,
// fidelity/out/report.html and, for runs over every scene, the engine's entry
// in fidelity/report.json (summary, committed).
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from '@playwright/test'
import { PNG } from 'pngjs'
import { startServer } from '../e2e/serve.mjs'
import { compare, readPng } from './lib/metrics.mjs'

const root = new URL('.', import.meta.url).pathname
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, value, index, all) => {
  if (value.startsWith('--')) acc.push([value.slice(2), all[index + 1]])
  return acc
}, []))

export const ENGINES = {
  'chromium-webgpu': { type: chromium, args: ['--enable-unsafe-webgpu', '--use-angle=metal'], backend: 'webgpu' },
  'chromium-webgl2': { type: chromium, args: ['--use-angle=metal'], backend: 'webgl2' },
  'chromium-css': { type: chromium, args: ['--use-angle=metal'], backend: 'css' },
  'chromium-css-blur': { type: chromium, args: ['--use-angle=metal'], backend: 'css&refraction=none' },
  'chromium-css-classes': { type: chromium, args: ['--use-angle=metal'], backend: 'css&classes=1' },
  firefox: { type: firefox, args: [], backend: 'auto' },
  webkit: { type: webkit, args: [], backend: 'auto' },
}

/** Weight mask: glass shapes plus a halo (in capture pixels), 0 elsewhere. */
export function sceneMask(spec, scale = 2, halo = 24) {
  return (x, y) => {
    for (const s of spec.shapes) {
      if (x >= (s.x * scale) - halo && x < (s.x + s.w) * scale + halo && y >= (s.y * scale) - halo && y < (s.y + s.h) * scale + halo) return 1
    }
    return 0
  }
}

/** Opens an engine on the fidelity page. */
export async function openEngine(name, port = 5199) {
  const engine = ENGINES[name]
  const browser = await engine.type.launch({ args: engine.args })
  const page = await browser.newPage({ viewport: { width: 360, height: 240 }, deviceScaleFactor: 2 })
  await page.goto(`http://127.0.0.1:${port}/e2e/pages/fidelity.html?backend=${engine.backend}`)
  await page.waitForFunction(() => window.__ready, null, { timeout: 30000 })
  const backend = await page.evaluate(() => window.__ready.backend)
  return { browser, page, backend }
}

/** Renders a scene and returns its PNG (720x480). */
export async function renderScene(page, id, params = {}) {
  await page.evaluate(([sceneId, p]) => window.__show(sceneId, p), [id, params])
  const buffer = await page.screenshot({ type: 'png' })
  const png = PNG.sync.read(buffer)
  return { buffer, image: { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) } }
}

async function main() {
  const { scenes } = JSON.parse(readFileSync(`${root}scenes.json`, 'utf8'))
  const selected = args.scenes ? scenes.filter((s) => args.scenes.split(',').includes(s.id)) : scenes
  const images = Object.fromEntries((args.images?.split(',') ?? []).map((pair) => pair.split('=')))
  const browsers = args.engines?.split(',') ?? (args.images ? [] : Object.keys(ENGINES))
  const engines = [...browsers, ...Object.keys(images)]
  const params = args.params ? JSON.parse(args.params) : {}
  const server = await startServer(5199)
  const results = {}
  const summarize = (engineName, backend) => {
    const values = Object.values(results[engineName].scenes)
    if (values.length) {
      const mean = (key) => values.reduce((sum, value) => sum + value[key], 0) / values.length
      results[engineName].mean = { ssim: mean('ssim'), meanDeltaE: mean('meanDeltaE'), under2: mean('under2') }
    }
    console.log(engineName, backend, `${values.length} scenes`, results[engineName].mean ?? '(nothing to compare)')
  }
  for (const [name, folder] of Object.entries(images)) {
    results[name] = { backend: 'images', scenes: {} }
    for (const spec of selected) {
      const path = `${folder}/${spec.id}.png`
      if (!existsSync(path)) continue
      mkdirSync(`${root}out/${name}`, { recursive: true })
      if (resolve(path) !== resolve(`${root}out/${name}/${spec.id}.png`)) copyFileSync(path, `${root}out/${name}/${spec.id}.png`)
      results[name].scenes[spec.id] = compare(readPng(path), readPng(`${root}native-captures/${spec.id}.png`), sceneMask(spec))
    }
    summarize(name, 'images')
    if (args['min-ssim'] && !(results[name].mean?.ssim >= Number(args['min-ssim']))) process.exitCode = 1
  }
  // Engines are independent, so they run side by side.
  await Promise.all(browsers.map(async (engineName) => {
    const { browser, page, backend } = await openEngine(engineName)
    mkdirSync(`${root}out/${engineName}`, { recursive: true })
    results[engineName] = { backend, scenes: {} }
    for (const spec of selected) {
      const nativePath = `${root}native-captures/${spec.id}.png`
      const { buffer, image } = await renderScene(page, spec.id, params)
      writeFileSync(`${root}out/${engineName}/${spec.id}.png`, buffer)
      if (!existsSync(nativePath)) continue
      const native = readPng(nativePath)
      results[engineName].scenes[spec.id] = compare(image, native, sceneMask(spec))
    }
    await browser.close()
    summarize(engineName, backend)
  }))
  server.close()
  if (selected.length === scenes.length && !args.params) {
    const previous = JSON.parse(readFileSync(`${root}report.json`, 'utf8'))
    const report = { date: new Date().toISOString().slice(0, 10), results: { ...previous.results, ...results } }
    writeFileSync(`${root}report.json`, JSON.stringify(report, null, 2) + '\n')
  }
  const rows = selected.map((spec) => `<tr><td>${spec.id}</td><td><img src="../native-captures/${spec.id}.png"></td>${engines.map((e) => {
    const r = results[e].scenes[spec.id]
    return `<td><img src="${e}/${spec.id}.png"><br>${r ? `SSIM ${r.ssim.toFixed(4)} · ΔE ${r.meanDeltaE.toFixed(2)}` : ''}</td>`
  }).join('')}</tr>`).join('\n')
  writeFileSync(`${root}out/report.html`, `<!doctype html><meta charset="utf-8"><title>Fidelity report</title><style>body{font:13px system-ui;background:#111;color:#eee}img{width:240px}td{vertical-align:top;padding:4px}</style><table><tr><th>scene</th><th>native</th>${engines.map((e) => `<th>${e}</th>`).join('')}</tr>${rows}</table>`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
