import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectPiece, playAll, square, startLocal, tapMove, watchConsole } from './helpers.ts'

const middle = async (page: Page, name: string) => {
  const box = await square(page, name).boundingBox()
  if (!box) throw new Error('No board')
  return [box.x + box.width / 2, box.y + box.height / 2] as const
}

const touch = async (page: Page, name: string) => page.mouse.click(...(await middle(page, name)))

const drag = async (page: Page, from: readonly [number, number], to: readonly [number, number]) => {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(...to, { steps: 5 })
  await page.mouse.up()
}

test('a position is put together by hand and played out', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/profile/games')
  await page.getByRole('link', { name: /Set up a position/ }).click()
  await expectPiece(page, 'e1', 'white king')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Empty board' }).click()
  await expect(page.locator('.setup-note')).toContainText('Put a white king on the board.')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled()
  // Tap a piece, then squares.
  await page.getByRole('button', { name: 'White king' }).click()
  await touch(page, 'f6')
  await page.getByRole('button', { name: 'Black king' }).click()
  await touch(page, 'f8')
  await page.getByRole('button', { name: 'White rook' }).click()
  await touch(page, 'a1')
  await touch(page, 'b1')
  // Tapping it again takes it away.
  await touch(page, 'b1')
  await expectPiece(page, 'a1', 'white rook')
  await expect(square(page, 'b1')).toHaveAttribute('aria-label', /empty/)
  // Drag one from the tray, move it, and drop it off the board.
  const tray = await page.getByRole('button', { name: 'Black knight' }).boundingBox()
  if (!tray) throw new Error('No tray')
  await drag(page, [tray.x + tray.width / 2, tray.y + tray.height / 2], await middle(page, 'd4'))
  await expectPiece(page, 'd4', 'black knight')
  await page.getByRole('button', { name: 'Move pieces', exact: true }).click()
  await drag(page, await middle(page, 'd4'), await middle(page, 'c2'))
  await expectPiece(page, 'c2', 'black knight')
  await drag(page, await middle(page, 'c2'), [tray.x + tray.width / 2, tray.y + tray.height / 2])
  await expect(square(page, 'c2')).toHaveAttribute('aria-label', /empty/)
  await expect(page.locator('main')).toHaveAttribute('data-fen', '5k2/8/5K2/8/8/8/8/R7 w - - 0 1')

  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'White against the computer' }).click()
  await expect(page).toHaveURL(/\/game$/)
  await expect(page.locator('.game-title')).toContainText('Level 1')
  await tapMove(page, 'a1', 'a8')
  await expect(page.getByRole('heading', { name: 'You win' })).toBeVisible()
  expect(problems).toEqual([])
})

test('a position code can be pasted, and a wrong one is refused', async ({ page }) => {
  await page.goto('/setup')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByLabel('Position code (FEN)').fill('nonsense')
  await page.getByRole('button', { name: 'Use it' }).click()
  await expect(page.locator('.toast')).toContainText("isn't a position")
  await page.getByLabel('Position code (FEN)').fill('4k3/8/8/8/8/8/4P3/4K2R w K - 0 1')
  await page.getByRole('button', { name: 'Use it' }).click()
  await expectPiece(page, 'e2', 'white pawn')
  await page.getByRole('button', { name: 'Explore' }).click()
  await expect(page).toHaveURL(/\/explore\?fen=/)
  await expectPiece(page, 'h1', 'white rook')
  // And back again from the analysis board.
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.locator('main')).toHaveAttribute('data-fen', '4k3/8/8/8/8/8/4P3/4K2R w K - 0 1')
})

test('a game becomes a picture and an animation', async ({ page }) => {
  await startLocal(page)
  await playAll(page, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Share as a picture or animation' }).click()
  await expect(page.locator('.share-shot img')).toBeVisible()
  const [picture] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save the picture' }).click()])
  const png = readFileSync(await picture.path())
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350])
  const [film] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.getByRole('button', { name: 'Whole game as an animation' }).click()])
  expect(film.suggestedFilename()).toMatch(/\.gif$/)
  const gif = readFileSync(await film.path())
  expect(gif.subarray(0, 6).toString()).toBe('GIF89a')
  // The start and seven moves: one picture each.
  expect(gif.toString('latin1').split('\x21\xf9\x04').length - 1).toBe(8)
  expect(gif.length).toBeLessThan(700_000)
})

test('newcomers find their level', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New here? Find your level' }).click()
  await page.getByRole('button', { name: /I know the rules/ }).click()
  await expect(page).toHaveURL(/\/computer$/)
  await expect(page.getByRole('switch', { name: 'Play with the coach' })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Play level 2' })).toBeVisible()
  // It asks only once.
  await page.goto('/')
  await expect(page.getByRole('link', { name: /^Today/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /New here/ })).toHaveCount(0)
})

test('the editor fits every screen', async ({ page }) => {
  await page.goto('/setup')
  await page.locator('.board').waitFor()
  for (const [width, height] of [[360, 740], [360, 600], [320, 568], [740, 360], [1280, 720]] as const) {
    await page.setViewportSize({ width, height })
    const report = await page.evaluate(() => {
      const root = document.scrollingElement as HTMLElement
      const board = (document.querySelector('.board') as HTMLElement).getBoundingClientRect()
      const covering = [...document.querySelectorAll<HTMLElement>('.setup-note, .game-top, .game-bottom, .game-deck, .game-head')].filter((element) => {
        const box = element.getBoundingClientRect()
        return box.left < board.right - 1 && box.right > board.left + 1 && box.top < board.bottom - 1 && box.bottom > board.top + 1
      })
      const outside = [...document.querySelectorAll<HTMLElement>('.setup button')].filter((button) => {
        const box = button.getBoundingClientRect()
        return button.offsetParent && (box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5 || box.left < -0.5)
      })
      return { scrolls: root.scrollHeight > innerHeight || root.scrollWidth > innerWidth, covering: covering.map((element) => element.className), outside: outside.map((button) => button.textContent || button.ariaLabel) }
    })
    expect(report, `${width} x ${height}`).toEqual({ scrolls: false, covering: [], outside: [] })
  }
})
