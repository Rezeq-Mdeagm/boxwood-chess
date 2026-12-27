import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

export const center = async (page: Page, square: string) => {
  const box = await page.locator(`.board-grid [data-sq="${square}"]`).boundingBox()
  if (!box) throw new Error(`Square ${square} is not on the page`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, size: box.width }
}

/** Taps a square the way a finger or a mouse does. */
export const tap = async (page: Page, square: string) => {
  const { x, y } = await center(page, square)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.up()
}

export const tapMove = async (page: Page, from: string, to: string) => {
  await tap(page, from)
  await tap(page, to)
}

export const dragMove = async (page: Page, from: string, to: string) => {
  const start = await center(page, from)
  const end = await center(page, to)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 })
  await page.mouse.move(end.x, end.y, { steps: 4 })
  await page.mouse.up()
}

export const square = (page: Page, name: string) => page.locator(`.board-grid [data-sq="${name}"]`)

export const expectPiece = async (page: Page, name: string, piece: string) =>
  expect(square(page, name)).toHaveAttribute('aria-label', new RegExp(`^${name}, ${piece}(,|$)`))

export const playAll = async (page: Page, moves: string) => {
  for (const move of moves.split(/\s+/)) {
    await tapMove(page, move.slice(0, 2), move.slice(2, 4))
    await expect(square(page, move.slice(2, 4))).not.toHaveAttribute('aria-label', /empty/)
  }
}

/** Fails the test if the page logs an error or throws. */
export const watchConsole = (page: Page): string[] => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))
  return problems
}

export const startLocal = async (page: Page, clock = 'No clock') => {
  await page.goto('/face-to-face')
  await page.getByText(clock, { exact: true }).click()
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.locator('.board-grid')).toBeVisible()
}
