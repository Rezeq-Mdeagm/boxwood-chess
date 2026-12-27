import { expect, test } from '@playwright/test'
import { square, tapMove, watchConsole } from './helpers.ts'

test('computer games and saved puzzles work without internet', async ({ page, context }) => {
  test.setTimeout(150_000)
  await page.goto('/')
  // The service worker registers a few seconds after the first screen, then saves the app.
  await page.evaluate(async () => {
    const registration = await new Promise<ServiceWorkerRegistration>((resolve) => void navigator.serviceWorker.ready.then(resolve))
    return registration.active?.state
  })
  await page.goto('/settings')
  await page.getByRole('button', { name: /Save all puzzles/ }).click()
  await expect(page.getByText('All 134,500 puzzles are saved on this device.')).toBeVisible({ timeout: 60_000 })

  await context.setOffline(true)
  const problems = watchConsole(page)
  // A cold start on a deep link, straight from the saved copy.
  await page.goto('/computer')
  await page.getByText('Instant', { exact: true }).click()
  await page.getByRole('button', { name: /Play level/ }).click()
  await tapMove(page, 'e2', 'e4')
  await expect(page.locator('.move')).toHaveCount(2, { timeout: 20_000 })

  await page.goto('/puzzles/rated')
  await expect(page.locator('.game.puzzle')).toBeVisible()
  await expect(page.locator('.puzzle-top')).toContainText('to move')
  await page.goto('/puzzles/theme/fork')
  await expect(square(page, 'e4')).toBeVisible()
  // Pieces still have their pictures.
  const drawn = await page.evaluate(async () => {
    const url = getComputedStyle(document.documentElement).getPropertyValue('--p-wk').slice(5, -2)
    const image = new Image()
    image.src = url
    await image.decode()
    return image.naturalWidth
  })
  expect(drawn).toBe(256)
  expect(problems).toEqual([])
})

test('an update swaps saved puzzles for the new ones', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/credits')
  // As if all of the first pack had been saved here.
  await page.evaluate(async () => {
    const cache = await caches.open('boxwood-puzzles')
    for (let number = 1; number <= 42; number += 1) await cache.put(`/puzzle-files/${String(number).padStart(2, '0')}.json`, new Response('[]'))
  })
  await page.reload()
  const saved = () =>
    page.evaluate(async () => {
      const names = (await (await caches.open('boxwood-puzzles')).keys()).map((request) => new URL(request.url).pathname)
      return { old: names.filter((name) => !name.startsWith('/puzzle-files/2/')).length, now: names.length }
    })
  await expect.poll(saved, { timeout: 60_000 }).toEqual({ old: 0, now: 268 })
  await page.goto('/settings')
  await expect(page.getByText('All 134,500 puzzles are saved on this device.')).toBeVisible()
})

test('can be installed as an app', async ({ page }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = (await (await page.request.get(href as string)).json()) as { name: string; display: string; icons: { src: string; purpose?: string }[] }
  expect(manifest).toMatchObject({ name: 'Boxwood chess', display: 'standalone' })
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true)
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200)
})
