import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectPiece, playAll, square, startLocal, tapMove, watchConsole } from './helpers.ts'

test.setTimeout(120_000)

/** White hangs a queen, and Black misses it at first. */
const GAME = 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7'
const BAD = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 f6e4 c4f7 e8e7 f7b3 d8e8'

const resign = async (page: Page) => {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /resigns/ }).click()
  await page.getByRole('button', { name: /Tap again/ }).click()
}

const review = async (page: Page, moves: string, ended = false) => {
  await startLocal(page)
  await playAll(page, moves)
  if (!ended) await resign(page)
  await page.getByRole('button', { name: 'Review' }).click()
}

test('the review fills in while you watch, and labels every move', async ({ page }) => {
  const problems = watchConsole(page)
  await review(page, BAD)
  // It starts at once, and the graph grows as the engine works through the game.
  await expect(page.locator('.game-title')).toContainText('Looking at move')
  const width = () => page.locator('.graph-dark').evaluate((rect) => Number(rect.getAttribute('width')))
  const early = await width()
  await expect.poll(width, { timeout: 30_000 }).toBeGreaterThan(early)
  await expect(page.locator('.game-title')).toContainText('Reviewed, 0-1', { timeout: 60_000 })
  expect(await width()).toBeCloseTo(1000, 0)
  await expect(page.locator('.move .visually-hidden')).toHaveCount(BAD.split(' ').length)
  const counts = (await page.locator('.tally tbody td').allInnerTexts()).map(Number)
  expect(counts.reduce((sum, count) => sum + count, 0)).toBe(BAD.split(' ').length)

  // Tapping a point of the graph jumps to that move.
  const box = await page.locator('.graph').boundingBox()
  if (!box) throw new Error('No graph')
  await page.mouse.click(box.x + 9 + (box.width - 18) * (4 / 12), box.y + box.height / 2)
  await expect(page.locator('.game.review')).toHaveAttribute('data-ply', '4')
  await expectPiece(page, 'c6', 'black knight')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.game.review')).toHaveAttribute('data-ply', '5')

  // The next time, the finished review is there straight away.
  await page.reload()
  await expect(page.locator('.game-title')).toContainText('Reviewed')
  expect(problems).toEqual([])
})

test('each mistake shows a better move, and can be tried again', async ({ page }) => {
  await review(page, BAD)
  await expect(page.locator('.game-title')).toContainText('Reviewed', { timeout: 60_000 })
  // 6. Bb3 lets Black off the hook.
  await page.locator('.move', { hasText: 'Bb3' }).click()
  await expect(page.locator('.review-note h2')).toHaveText(/6\. Bb3 is a (mistake|blunder)/)
  await expect(page.locator('.review-note')).toContainText('was better')
  await expect(page.locator('.board-shapes [data-tone="good"]')).toHaveCount(1)
  await expect(page.locator('.badge')).toBeVisible()

  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.board-shapes')).toHaveCount(0)
  await expectPiece(page, 'f7', 'white bishop')
  // A worse move slides back.
  await tapMove(page, 'a2', 'a3')
  await expect(page.locator('.review-note h2')).toHaveText("a3 isn't better", { timeout: 15_000 })
  await expectPiece(page, 'a2', 'white pawn')
  await page.getByRole('button', { name: 'Show the best move' }).click()
  await expect(page.locator('.board-shapes [data-tone="good"]')).toHaveCount(1)
  const best = /^(\S+) is the best move/.exec(await page.locator('.review-note h2').innerText())?.[1]
  expect(best).toBeTruthy()
  await page.getByRole('button', { name: 'Back to the review' }).click()

  // The better move is accepted.
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(square(page, 'd2')).toHaveAttribute('aria-label', /white pawn/)
  await tapMove(page, 'd2', 'd4')
  await expect(page.locator('.review-note h2')).toHaveText('d4 is better', { timeout: 15_000 })

  // Or the game can be played on from here against the computer.
  await page.getByRole('button', { name: 'Play on' }).click()
  await expect(page).toHaveURL(/\/game$/)
  await expectPiece(page, 'f7', 'white bishop')
})

test('a game that ended in checkmate is reviewed to the end', async ({ page }) => {
  await review(page, GAME, true)
  await expect(page.locator('.game-title')).toContainText('Reviewed, 1-0', { timeout: 60_000 })
  await page.locator('.move', { hasText: 'Qxf7#' }).click()
  await expect(page.locator('.review-note h2')).toHaveText('4. Qxf7# is the best move')
  await page.locator('.move', { hasText: 'Nf6' }).click()
  await expect(page.locator('.review-note h2')).toHaveText('3… Nf6 is a blunder')
})

test('the review fits small screens', async ({ page }) => {
  await review(page, BAD)
  await expect(page.locator('.tally')).toBeVisible()
  for (const [width, height] of [[360, 740], [360, 600], [320, 568], [740, 360]] as const) {
    await page.setViewportSize({ width, height })
    const report = await page.evaluate(() => {
      const root = document.scrollingElement as HTMLElement
      const note = document.querySelector('.review-note') as HTMLElement
      const board = (document.querySelector('.board') as HTMLElement).getBoundingClientRect()
      const covering = [...document.querySelectorAll<HTMLElement>('.review-graph, .review-note, .game-moves, .game-deck, .game-head')].filter((element) => {
        const box = element.getBoundingClientRect()
        return box.left < board.right - 1 && box.right > board.left + 1 && box.top < board.bottom - 1 && box.bottom > board.top + 1
      })
      return {
        scrolls: root.scrollHeight > innerHeight || root.scrollWidth > innerWidth,
        cut: note.scrollHeight > note.clientHeight + 1,
        covering: covering.map((element) => element.className),
      }
    })
    expect(report, `${width} x ${height}`).toEqual({ scrolls: false, cut: false, covering: [] })
  }
})
