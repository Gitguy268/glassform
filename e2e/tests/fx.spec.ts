import { test, expect } from '@playwright/test'

// fx kit self-check: word split, scramble settles, dot digits, sounds off by default,
// reduced motion shows everything at once.
test('fx kit basics', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto('/fx/test.html')
  await expect(page.locator('#words .fx-w')).toHaveCount(5)
  await expect(page.locator('#words')).toHaveAttribute('aria-label', 'Small tools that feel good')
  await expect(page.locator('#scr')).toHaveText('scramble me', { timeout: 3000 })
  await expect(page.locator('#dots svg')).toHaveCount(4)
  await expect(page.locator('#dots')).toHaveAttribute('aria-label', '2026')
  await expect(page.locator('#snd')).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as any).fx.sound.on)).toBe(false)
  await page.click('#snd')
  await expect(page.locator('#snd')).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('fx-sound'))).toBe('1')
  await expect(page.locator('#stack > *').nth(2)).toHaveAttribute('style', /--i: 2/)
  // classes added by a later deferred script still get revealed
  await page.locator('#late').scrollIntoViewIfNeeded()
  await expect(page.locator('#late')).toHaveClass(/fx-in/)
})

test('fx kit reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/fx/test.html')
  await expect(page.locator('#words .fx-w').first()).toHaveCSS('opacity', '1')
  const anim = await page.locator('.fx-track').evaluate((el) => getComputedStyle(el).animationName)
  expect(anim).toBe('none')
  await expect(page.locator('.fx-marquee [aria-hidden="true"]').first()).toBeHidden()
})
