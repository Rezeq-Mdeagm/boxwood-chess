import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { startLocal, watchConsole } from './helpers.ts'

const variable = (page: Page, name: string) =>
  page.evaluate((key) => document.documentElement.style.getPropertyValue(key), name)

const setColor = async (page: Page, label: string, color: string) =>
  page.getByLabel(label, { exact: true }).evaluate((input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, color)

test('changes show at once and survive a refresh', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/board')
  await page.getByRole('button', { name: 'Late arcade' }).click()
  await expect.poll(() => variable(page, '--sq-dark')).toBe('#36415C')
  await page.getByRole('tab', { name: 'Board' }).click()
  await page.getByRole('button', { name: 'Plum' }).click()
  await page.getByText('Outside', { exact: true }).click()
  await page.getByRole('tab', { name: 'Colors' }).click()
  await setColor(page, 'Light squares', '#ffeedd')
  await setColor(page, 'White pieces', '#12e0a0')
  await expect.poll(() => variable(page, '--sq-light')).toBe('#ffeedd')
  await page.reload()
  expect(await variable(page, '--sq-light')).toBe('#ffeedd')
  expect(await variable(page, '--white-fill')).toBe('#12e0a0')
  expect(await variable(page, '--sq-dark')).toBe('#8A78AE')
  expect(await variable(page, '--p-wk')).toContain('12e0a0')
  await expect(page.locator('.edge-files')).toBeVisible()
  expect(problems).toEqual([])
})

test('3D sets are photographed again in new colors, and the pictures are kept', async ({ page }, info) => {
  test.setTimeout(120_000)
  test.skip(info.project.name === 'phone', 'The same drawing code runs on both layouts')
  await page.goto('/board')
  await page.getByRole('tab', { name: 'Colors' }).click()
  await setColor(page, 'White pieces', '#7fb8e0')
  await expect.poll(() => variable(page, '--p-wk'), { timeout: 90_000 }).toContain('data:image/webp')
  // The other side keeps its ready-made pictures.
  expect(await variable(page, '--p-bk')).toContain('/pieces/wood/bk-256.webp')
  const tint = await page.evaluate(async () => {
    const url = document.documentElement.style.getPropertyValue('--p-wp').slice(5, -2)
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d') as CanvasRenderingContext2D
    context.drawImage(image, 0, 0, 64, 64)
    return [...context.getImageData(32, 44, 1, 1).data]
  })
  expect(tint[2] as number).toBeGreaterThan(tint[0] as number)
  await page.reload()
  expect(await variable(page, '--p-wk')).toContain('data:image/webp')
})

test('warns about hidden pieces and fixes them in one tap', async ({ page }) => {
  await page.goto('/board')
  await page.getByRole('button', { name: 'Paper cut' }).click()
  await page.getByRole('tab', { name: 'Colors' }).click()
  await setColor(page, 'Black pieces', '#8fb3c9')
  await setColor(page, 'Black outline', '#8ab0c8')
  await expect(page.getByRole('alert')).toContainText("Black's pieces are hard to see on the dark squares.")
  await page.getByRole('button', { name: 'Fix the colors' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('saves, shares and deletes a theme', async ({ page, context, browser }, info) => {
  if (info.project.name === 'computer') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/board')
  await page.getByRole('button', { name: 'Foundry' }).click()
  await page.getByPlaceholder('Name your theme').fill('  Steel   evening ')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Steel evening', exact: true })).toBeVisible()
  if (info.project.name === 'computer') {
    await page.getByRole('button', { name: 'Share Steel evening' }).click()
    await expect(page.locator('.toast')).toHaveText('Link copied')
    const link = await page.evaluate(() => navigator.clipboard.readText())
    const friend = await browser.newPage()
    await friend.goto(link)
    await expect(friend.getByText('Someone shared Steel evening with you.')).toBeVisible()
    await friend.getByRole('button', { name: 'Use this theme' }).click()
    await expect.poll(() => variable(friend, '--sq-dark')).toBe('#73849A')
    await friend.close()
  }
  await page.getByRole('button', { name: 'Delete Steel evening' }).click()
  await expect(page.getByRole('button', { name: 'Steel evening', exact: true })).toHaveCount(0)
})

test('restyling during a game keeps the game going', async ({ page }) => {
  await startLocal(page)
  await page.getByRole('button', { name: 'Board and pieces' }).click()
  await page.getByRole('button', { name: 'Surprise me' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.game .board-grid')).toBeVisible()
  await expect(page.locator('.pc')).toHaveCount(32)
})

test('fits a 360 pixel screen without anything cut off', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/board')
  for (const tab of ['Themes', 'Board', 'Pieces', 'Colors']) {
    await page.getByRole('tab', { name: tab }).click()
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(wide).toBe(false)
  }
})
