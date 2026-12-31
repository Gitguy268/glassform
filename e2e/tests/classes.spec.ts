import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'

// Headless WebKit does not paint backdrop-filter, so there these tests see only the rim, tint and shadow.

type Clip = { x: number; y: number; width: number; height: number }
const pixels = async (page: Page, clip?: Clip) => PNG.sync.read(await page.screenshot({ clip })).data
/** Largest difference in one colour channel. A busy GPU rounds a little differently from one frame to the next. */
const difference = (a: Buffer, b: Buffer) => a.reduce((worst, value, index) => Math.max(worst, Math.abs(value - b[index])), 0)
const ROUNDING = 3

test('glass.css and the Tailwind utilities draw the same glass', async ({ page }) => {
  await page.goto('/e2e/pages/classes.html?css=plain')
  const plain = await pixels(page)
  await page.goto('/e2e/pages/classes.html?css=tailwind')
  expect(difference(await pixels(page), plain)).toBeLessThanOrEqual(ROUNDING)
})

for (const css of ['plain', 'tailwind']) {
  test(`${css} classes: position, colour scheme and reduced transparency`, async ({ page, browserName }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`/e2e/pages/classes.html?css=${css}`)
    const position = (id: string) => page.locator(id).evaluate((element) => getComputedStyle(element).position)
    expect(await position('#static')).toBe('relative')
    expect(await position('#placed')).toBe('absolute')

    const automatic = { x: 210, y: 20, width: 150, height: 60 }
    const fixed = { x: 0, y: 195, width: 400, height: 85 }
    const before = [await pixels(page, automatic), await pixels(page, fixed)]
    await page.emulateMedia({ colorScheme: 'dark' })
    expect(difference(await pixels(page, automatic), before[0])).toBeGreaterThan(20)
    expect(difference(await pixels(page, fixed), before[1])).toBeLessThanOrEqual(ROUNDING)

    test.skip(browserName !== 'chromium', 'only Chromium can emulate reduced transparency')
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' },
    ] })
    const middle = { x: 260, y: 45, width: 40, height: 10 }
    const solid = await pixels(page, middle)
    await page.evaluate(() => { document.body.style.background = '#123456' })
    expect(difference(await pixels(page, middle), solid)).toBeLessThanOrEqual(ROUNDING)
  })
}
