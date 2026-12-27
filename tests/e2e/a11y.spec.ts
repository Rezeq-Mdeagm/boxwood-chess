import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { playAll, startLocal } from './helpers.ts'

const check = async (page: Page, name: string) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
  const report = violations.map(({ id, nodes }) => `${name}: ${id} on ${nodes.slice(0, 3).map((node) => node.target.join(' ')).join(', ')}`)
  expect(report).toEqual([])
}

/** Buttons have to be at least 44 pixels in both directions. Links inside a sentence don't. */
const checkSizes = async (page: Page, name: string) => {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a, select, input:not([type="radio"]):not([type="checkbox"]), summary')]
      .filter((item) => item.offsetParent && !item.closest('p, li, .moves-list, .lines') && !item.matches('[tabindex="-1"]'))
      .map((item) => ({ item, box: item.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.width < 43.5 || box.height < 43.5))
      .map(({ item, box }) => `${item.getAttribute('aria-label') ?? item.textContent?.trim()} ${Math.round(box.width)}x${Math.round(box.height)}`),
  )
  expect(small, name).toEqual([])
}

for (const look of ['light', 'dark'] as const) {
  test(`every screen passes the accessibility checks in ${look} mode`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' })
    await startLocal(page, '10+0')
    await playAll(page, 'e2e4 e7e5 g1f3 b8c6 f1b5')
    await check(page, 'game')
    await checkSizes(page, 'game')
    await page.getByRole('button', { name: 'More' }).click()
    await check(page, 'game menu')
    await page.getByRole('button', { name: /resigns/ }).click()
    await page.getByRole('button', { name: /Tap again/ }).click()
    await check(page, 'finished game')
    await checkSizes(page, 'finished game')
    await page.getByRole('button', { name: 'Review' }).click()
    await expect(page.locator('.game-title')).toContainText('Reviewed', { timeout: 60_000 })
    await page.locator('.move').nth(2).click()
    await check(page, 'review')
    await checkSizes(page, 'review')
    for (const path of [
      '/', '/computer', '/people', '/face-to-face', '/puzzles', '/puzzles/daily', '/puzzles/rush', '/puzzles/streak', '/puzzles/mistakes', '/board', '/explore', '/setup',
      '/learn', '/learn/openings', '/learn/endings', '/learn/squares', '/learn/lesson/rook', '/learn/opening/italian', '/learn/opening/italian/greco', '/learn/find/w',
      '/profile', '/profile/stats', '/profile/stats/moves', '/profile/stats/rating', '/profile/stats/puzzles', '/profile/trophies', '/profile/games', '/settings', '/import', '/credits', '/play/NOSUCHGAME', '/friends', '/leaders',
    ]) {
      await page.goto(path)
      await page.locator('h1').first().waitFor()
      await page.waitForTimeout(500)
      await check(page, path)
      await checkSizes(page, path)
    }
    await page.goto('/puzzles')
    for (const name of ['Patterns', 'Attack', 'Openings']) {
      await page.getByRole('tab', { name }).click()
      await page.waitForTimeout(300)
      await check(page, `/puzzles, ${name}`)
      await checkSizes(page, `/puzzles, ${name}`)
    }
  })
}
