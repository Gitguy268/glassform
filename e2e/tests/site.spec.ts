import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { skipWithoutWebGl2, trackErrors } from './helpers'

test.skip(!existsSync(new URL('../../apps/site/dist/index.html', import.meta.url)), 'the site is not built')

for (const route of ['', 'showcase', 'playground', 'web', '3d', 'languages', 'fidelity', 'docs']) {
  test(`site page "${route}" loads without errors`, async ({ page }) => {
    if (['', 'showcase', 'playground', '3d'].includes(route)) await skipWithoutWebGl2(page, test.skip)
    const errors = trackErrors(page)
    await page.goto(`/apps/site/dist/index.html#/${route}`)
    await expect(page.locator('main :is(h1, canvas)').first()).toBeVisible({ timeout: 30_000 })
    await page.waitForLoadState('networkidle')
    expect(errors).toEqual([])
  })
}

test('every language has an example', async ({ page }) => {
  await page.goto('/apps/site/dist/index.html#/languages')
  await expect(page.locator('.choices button')).toHaveCount(20)
  for (const section of await page.locator('main section').all()) {
    for (const choice of await section.locator('.choices button').all()) {
      await choice.click()
      await expect(choice).toHaveAttribute('aria-pressed', 'true')
      await expect(section.locator('h3:text-is("Use") ~ .code pre').first()).toHaveText(/glass/i)
    }
  }
})
