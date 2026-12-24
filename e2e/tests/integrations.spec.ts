import { expect, test } from '@playwright/test'
import { canvasPixels, skipWithoutWebGl2, trackErrors } from './helpers'

test('Three.js WebGLRenderer: glass composites over the 3D scene', async ({ page }) => {
  await skipWithoutWebGl2(page, test.skip)
  const errors = trackErrors(page)
  await page.goto('/e2e/pages/three.html')
  await page.waitForFunction(() => (window as unknown as { __frames?: number }).__frames! > 5)
  expect(await page.evaluate(() => (window as unknown as { __tier: string }).__tier)).toBe('webgl2')
  const { width, data } = await canvasPixels(page)
  // The glass interior (centre of the capsule) is not the black clear colour.
  const i = (240 * width + 360) * 4
  expect(data[i] + data[i + 1] + data[i + 2]).toBeGreaterThan(30)
  expect(errors).toEqual([])
})

test('CSS tier applies the material and refracts only where the engine renders it', async ({ page }, info) => {
  await page.goto('/e2e/pages/css.html')
  await page.waitForFunction(() => (window as unknown as { __frames?: number }).__frames)
  const state = await page.evaluate(async () => {
    const { nativeFace, resolveMaterial } = await import('@glassform/core')
    const material = resolveMaterial({ variant: 'regular', appearance: 'light' })
    const filterOf = (name: string) => {
      const style = getComputedStyle(document.querySelector(`#pill [data-glassform-layer="${name}"]`)!)
      return style.backdropFilter || (style as unknown as { webkitBackdropFilter: string }).webkitBackdropFilter
    }
    const face = nativeFace('regular-light', 68, material)
    return {
      backdrop: filterOf('backdrop'),
      tint: filterOf('tint'),
      blur: material.blur * 0.45,
      saturation: face.chroma(0.4) / (face.white - face.black),
      steps: [...document.querySelectorAll('filter')].map((filter) => filter.childElementCount),
      refracting: (document.querySelector('#pill') as unknown as { refracting: boolean }).refracting,
    }
  })
  // The CSS tier uses the same native recipe as the GPU renderer: in one SVG
  // filter where backdrop-filter renders those, in stacked CSS filters elsewhere.
  if (info.project.name.startsWith('chromium')) {
    expect(state.refracting).toBe(true)
    expect(state.backdrop).toContain('url(')
    expect(Math.min(...state.steps)).toBeGreaterThan(8)
  } else {
    expect(state.refracting).toBe(false)
    expect(state.backdrop).toContain(`blur(${Number(state.blur.toFixed(2))}px)`)
    expect(state.tint).toContain(`saturate(${Number(state.saturation.toFixed(3))})`)
  }
})
