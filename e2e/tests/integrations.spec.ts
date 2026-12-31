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

test('CSS tier turns solid with reduced transparency and stays still with reduced motion', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('chromium'), 'only Chromium can emulate reduced transparency')
  await page.goto('/e2e/pages/css.html')
  await page.waitForFunction(() => (window as unknown as { __frames?: number }).__frames)
  const look = () => page.evaluate(() => {
    const layer = (name: string) => getComputedStyle(document.querySelector(`#pill [data-glassform-layer="${name}"]`)!)
    return { filter: layer('backdrop').backdropFilter, color: layer('tint').backgroundColor }
  })
  const session = await page.context().newCDPSession(page)
  const emulate = (features: Array<{ name: string; value: string }>) => session.send('Emulation.setEmulatedMedia', { features })

  await emulate([{ name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-reduced-motion', value: 'reduce' }])
  await expect.poll(look).toEqual({ filter: 'none', color: 'rgb(245, 245, 245)' })
  await page.mouse.move(180, 130)
  await page.mouse.down()
  expect(await page.evaluate(() => document.querySelector<HTMLElement>('#pill')!.style.transform)).toBe('')
  await page.mouse.up()

  await emulate([])
  await expect.poll(async () => (await look()).filter).toContain('url(')
  await page.mouse.down()
  expect(await page.evaluate(() => document.querySelector<HTMLElement>('#pill')!.style.transform)).toBe('scale(1.04)')
})
