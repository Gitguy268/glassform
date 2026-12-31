import { expect, test } from '@playwright/test'
import { trackErrors } from './helpers'

type Page = { clicks: number; set: (options: object) => void; unmount: () => void }

for (const name of ['react', 'vue', 'svelte', 'solid', 'solid1', 'angular']) {
  test(`${name}: draws glass, follows its options and cleans up`, async ({ page }) => {
    const errors = trackErrors(page)
    await page.goto(`/e2e/pages/frameworks.html?name=${name}`)
    const layers = page.locator('#pill > [data-glassform-layer]')
    await expect(layers).toHaveCount(4)
    await expect(page.locator('#chip > [data-glassform-layer]')).toHaveCount(4)
    const pill = page.locator('#pill')
    await expect(pill).toHaveClass(/glassy/)
    await expect(pill).toHaveText('Glass')
    expect(await pill.evaluate((element) => element.tagName)).toBe('BUTTON')

    // The rest of the page shows through, so an option change is a change of pixels.
    const look = async () => (await page.screenshot({ clip: { x: 70, y: 60, width: 220, height: 68 } })).toString('base64')
    const set = (options: object) => page.evaluate((next) => (window as unknown as Page).set(next), options)
    const plain = await look()
    await set({ tint: '#ff3b30' })
    await expect.poll(look).not.toBe(plain)
    await set({ interactive: true })
    await expect.poll(look, { message: 'an option that is left out goes back to its default' }).toBe(plain)
    await expect(layers).toHaveCount(4)
    await pill.click()
    expect(await page.evaluate(() => (window as unknown as Page).clicks)).toBe(1)

    await page.evaluate(() => (window as unknown as Page).unmount())
    await expect(page.locator('[data-glassform-layer], filter')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
