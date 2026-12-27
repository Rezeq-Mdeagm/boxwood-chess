// The 3D board. These run on machines without a graphics card too, just more slowly.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { center, watchConsole } from './helpers.ts'

test.setTimeout(150_000)

const cell = (page: Page, name: string) => page.locator(`.board3d [data-sq="${name}"]`)
const at = async (page: Page, name: string) => {
  const box = await cell(page, name).boundingBox()
  if (!box) throw new Error(`Square ${name} is not on the page`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, size: box.width }
}
const tap3d = async (page: Page, name: string) => {
  const { x, y } = await at(page, name)
  await page.mouse.click(x, y)
}
/** Pieces are tapped where they can be seen: by the head, above the square they stand on. */
const tapPiece = async (page: Page, name: string) => {
  const { x, y } = await at(page, name)
  const { height } = (await cell(page, name).boundingBox()) ?? { height: 0 }
  await page.mouse.click(x, y - height * 0.5)
}
const expect3d = (page: Page, name: string, piece: string) =>
  expect(cell(page, name)).toHaveAttribute('aria-label', new RegExp(`^${name}, ${piece}(,|$)`))

const open3d = async (page: Page) => {
  await page.goto('/face-to-face')
  await page.getByRole('button', { name: 'Start game' }).click()
  await page.getByRole('button', { name: 'Show the 3D board' }).click()
  await expect(page.locator('.board3d[data-ready]')).toBeVisible({ timeout: 60_000 })
}
/** Waits until the camera has come to rest. */
const rest = async (page: Page) => {
  let last = ''
  await expect
    .poll(
      async () => {
        const now = JSON.stringify([await at(page, 'a1'), await at(page, 'h8')])
        const same = now === last
        last = now
        return same
      },
      { timeout: 20_000, intervals: [400] },
    )
    .toBe(true)
}

/** Counts every draw call, so the test knows when the board is being redrawn. */
const countDraws = (page: Page) =>
  page.addInitScript(() => {
    const counter = window as unknown as { draws: number }
    counter.draws = 0
    for (const name of ['drawElements', 'drawArrays'] as const) {
      const original = WebGL2RenderingContext.prototype[name] as (...args: unknown[]) => void
      ;(WebGL2RenderingContext.prototype as unknown as Record<string, unknown>)[name] = function (this: unknown, ...args: unknown[]) {
        counter.draws += 1
        return original.apply(this, args)
      }
    }
  })
const draws = (page: Page) => page.evaluate(() => (window as unknown as { draws: number }).draws)

test('switching to 3D and back keeps the game going', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/face-to-face')
  await page.getByRole('button', { name: 'Start game' }).click()
  for (const name of ['e2', 'e4', 'e7', 'e5']) {
    const { x, y } = await center(page, name)
    await page.mouse.click(x, y)
  }
  await page.getByRole('button', { name: 'Show the 3D board' }).click()
  // The flat board stays up until the 3D one is ready.
  await expect(page.locator('.board-grid')).toBeVisible()
  await expect(page.locator('.board3d[data-ready]')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.board-grid')).toHaveCount(0)
  await expect3d(page, 'e4', 'white pawn')
  await expect3d(page, 'e5', 'black pawn')

  // Tap a piece, then a square, from the player's side.
  await tapPiece(page, 'd2')
  await expect(cell(page, 'd4')).toHaveAttribute('data-state', /target/)
  await tap3d(page, 'd4')
  await expect3d(page, 'd4', 'white pawn')
  await expect(page.locator('.moves-list')).toContainText('d4')

  // Drag a piece, seen from straight above.
  await page.getByRole('button', { name: 'Look from above' }).click()
  await rest(page)
  const [from, to] = [await at(page, 'e5'), await at(page, 'd4')]
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: 3 })
  await page.mouse.up()
  await expect3d(page, 'd4', 'black pawn')
  await expect(page.locator('.moves-list')).toContainText('exd4')

  // An illegal drop changes nothing.
  const [knight, far] = [await at(page, 'g1'), await at(page, 'g5')]
  await page.mouse.move(knight.x, knight.y)
  await page.mouse.down()
  await page.mouse.move(far.x, far.y, { steps: 3 })
  await page.mouse.up()
  await expect3d(page, 'g1', 'white knight')

  await page.getByRole('button', { name: 'Show the flat board' }).click()
  await expect(page.locator('.board-grid [data-sq="d4"]')).toHaveAttribute('aria-label', /black pawn/)
  await expect(page.locator('.board3d')).toHaveCount(0)
  expect(problems).toEqual([])
})

test('the camera turns within limits and snaps back', async ({ page }) => {
  await open3d(page)
  await rest(page)
  const home = await at(page, 'a1')
  const board = await page.locator('.board3d').boundingBox()
  if (!board) throw new Error('No board')
  const [x, y] = [board.x + board.width / 2, board.y + board.height * 0.42]
  // Drag across the empty middle of the board, much further than the camera may go.
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + board.width * 0.3, y - board.height * 0.1, { steps: 5 })
  await page.mouse.up()
  await rest(page)
  expect(await at(page, 'a1')).not.toEqual(home)
  // Every corner stays in the picture.
  for (const name of ['a1', 'a8', 'h1', 'h8']) {
    const corner = await at(page, name)
    expect(corner.x, name).toBeGreaterThan(board.x)
    expect(corner.x, name).toBeLessThan(board.x + board.width)
    expect(corner.y, name).toBeGreaterThan(board.y)
    expect(corner.y, name).toBeLessThan(board.y + board.height)
  }
  await page.getByRole('button', { name: 'Look from your side' }).click()
  await rest(page)
  const back = await at(page, 'a1')
  expect(Math.abs(back.x - home.x) + Math.abs(back.y - home.y)).toBeLessThan(1)

  // Flipping swings the camera to the other side of the table.
  await page.getByRole('button', { name: 'Flip' }).click()
  await rest(page)
  const flipped = await at(page, 'h8')
  expect(Math.abs(flipped.x - home.x) + Math.abs(flipped.y - home.y)).toBeLessThan(2)
})

test('draws only when something moves, and never above twice the screen resolution', async ({ browser }, info) => {
  const context = await browser.newContext({ ...info.project.use, deviceScaleFactor: 3 })
  const page = await context.newPage()
  await countDraws(page)
  await open3d(page)
  await rest(page)
  await page.waitForTimeout(600)
  const before = await draws(page)
  expect(before).toBeGreaterThan(0)
  await page.waitForTimeout(1500)
  expect(await draws(page)).toBe(before)
  await tapPiece(page, 'e2')
  await tap3d(page, 'e4')
  await expect3d(page, 'e4', 'white pawn')
  await expect.poll(() => draws(page)).toBeGreaterThan(before)
  const { ratio } = await page.locator('.board3d canvas').evaluate((canvas: HTMLCanvasElement) => ({ ratio: canvas.width / canvas.clientWidth }))
  expect(ratio).toBeLessThanOrEqual(2)
  await context.close()
})

test('the keyboard and promotion work in 3D', async ({ page }) => {
  await open3d(page)
  await cell(page, 'e2').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect3d(page, 'e4', 'white pawn')
  const press = async (move: string) => {
    for (const name of [move.slice(0, 2), move.slice(2)]) await cell(page, name).dispatchEvent('click')
    await expect(cell(page, move.slice(2))).toHaveAttribute('data-state', /last/)
  }
  for (const move of ['d7d5', 'e4d5', 'c7c6', 'd5c6', 'a7a6', 'c6b7', 'a6a5']) await press(move)
  await cell(page, 'b7').dispatchEvent('click')
  await cell(page, 'a8').dispatchEvent('click')
  const picker = page.getByRole('dialog', { name: /Promote/ })
  await expect(picker.getByRole('button')).toHaveCount(4)
  await picker.getByRole('button', { name: 'rook' }).click()
  await expect3d(page, 'a8', 'white rook')
  await expect(page.locator('.moves-list')).toContainText('bxa8=R')
})

test('every set stands on the 3D board', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The same drawing code runs on both layouts')
  test.setTimeout(240_000)
  const problems = watchConsole(page)
  await page.addInitScript(() => localStorage.setItem('boxwood.settings', JSON.stringify({ view3d: true })))
  await page.goto('/board')
  await expect(page.locator('.board3d[data-ready]')).toBeVisible({ timeout: 60_000 })
  await page.getByRole('tab', { name: 'Pieces' }).click()
  const picture = async () => (await page.locator('.board3d canvas').screenshot()).toString('base64')
  let last = await picture()
  for (const name of ['Tournament', 'Minimal', 'Neon', 'Pixel', 'Marble', 'Metal', 'Glass', 'Wood']) {
    await page.locator('#look-choices').getByRole('button', { name: new RegExp(`^${name}`) }).click()
    await expect.poll(picture, { timeout: 20_000 }).not.toBe(last)
    await page.waitForTimeout(700)
    last = await picture()
  }
  expect(problems).toEqual([])
})

test('a device without 3D falls back to the flat board', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext as (...args: unknown[]) => unknown
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      return String(args[0]).startsWith('webgl') ? null : original.apply(this, args)
    } as typeof HTMLCanvasElement.prototype.getContext
  })
  await page.goto('/face-to-face')
  await page.getByRole('button', { name: 'Start game' }).click()
  await page.getByRole('button', { name: 'Show the 3D board' }).click()
  await expect(page.locator('.toast')).toContainText("The 3D board can't open here")
  const { x, y } = await center(page, 'e2')
  await page.mouse.click(x, y)
  await expect(page.locator('.board-grid [data-sq="e4"]')).toHaveAttribute('data-state', /target/)
})
