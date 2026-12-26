import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { expectPiece, tapMove, watchConsole } from './helpers.ts'

test.setTimeout(90_000)

/** A game against the computer with the coach, picked up in the middle. */
const resume = async (page: Page, moves: string, ply: number) => {
  await page.addInitScript(
    ([pgn, count]) => {
      if (localStorage.getItem('boxwood.current')) return
      const now = Date.now()
      const game = {
        id: 'coached', mode: 'computer', createdAt: now, updatedAt: now, pgn, ply: count, level: 1, human: 'w', helped: true, coach: [],
        players: { w: 'You', b: 'Level 1, First steps' }, control: null, clock: null, clockHistory: [], outcome: null,
      }
      localStorage.setItem('boxwood.current', JSON.stringify(game))
    },
    [`${moves} *`, ply] as const,
  )
  await page.goto('/game')
  await expect(page.locator('.coach')).toBeVisible()
}

test('the coach explains both sides, and marks your moves', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/computer')
  await expect(page.getByRole('group', { name: 'Clock' })).toBeVisible()
  await page.getByRole('switch', { name: 'Play with the coach' }).click()
  // The coach takes its time, so there is no clock to choose.
  await expect(page.getByRole('group', { name: 'Clock' })).toHaveCount(0)
  await page.getByRole('button', { name: /^Play level/ }).click()
  await expect(page.locator('.coach')).toContainText('You begin.')
  await tapMove(page, 'e2', 'e4')
  await expect(page.locator('.coach')).toContainText('e4 is a book move. Takes space in the center.', { timeout: 15_000 })
  await expect(page.locator('.coach')).toContainText('Black plays', { timeout: 15_000 })
  await expect(page.locator('.badge')).toBeVisible()
  await expect(page.locator('.move[data-tag="book"]')).toHaveCount(1)
  // The marks are still there after a refresh.
  await page.reload()
  await expect(page.locator('.move[data-tag="book"]')).toHaveCount(1)
  await expect(page.locator('.coach')).toContainText('e4 is a book move')

  // It can leave and come back during the game.
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Play on without the coach' }).click()
  await expect(page.locator('.coach')).toHaveCount(0)
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Ask the coach to watch' }).click()
  await expect(page.locator('.coach')).toBeVisible()
  expect(problems).toEqual([])
})

test('the coach stops a blunder before the computer answers', async ({ page }) => {
  await resume(page, '1. e4 e5 2. Qh5 Nc6', 4)
  await tapMove(page, 'h5', 'h7')
  await expect(page.locator('.coach h2')).toHaveText(/Qxh7 is a blunder$/, { timeout: 15_000 })
  await expect(page.locator('.coach')).toContainText('It allows Rxh7. That costs the queen for a pawn.')
  await expect(page.locator('.board-shapes [data-tone="bad"]')).toHaveCount(1)
  // The computer waits for the decision.
  await page.waitForTimeout(1500)
  await expectPiece(page, 'h7', 'white queen')
  await page.getByRole('button', { name: 'Show better' }).click()
  await expect(page.locator('.coach')).toContainText('was better')
  await expect(page.locator('.board-shapes [data-tone="good"]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Take it back' }).click()
  await expectPiece(page, 'h5', 'white queen')
  await expectPiece(page, 'h7', 'black pawn')

  // Or the move stands, and the game goes on.
  await tapMove(page, 'h5', 'h7')
  await page.getByRole('button', { name: 'Keep it' }).click({ timeout: 15_000 })
  await expect(page.locator('.coach')).toContainText('Black plays', { timeout: 15_000 })
  await expect(page.locator('.move[data-tag="blunder"]')).toHaveCount(1)
})

test('the coach warns when something can be taken', async ({ page }) => {
  await resume(page, '1. e4 e5 2. Qh5 Nf6', 4)
  await expect(page.locator('.coach')).toContainText('Careful. Your queen on h5 can be taken.')
  await expect(page.locator('.board-shapes [data-tone="bad"]')).toHaveCount(1)
  // The hint says what the move is good for.
  await page.getByRole('button', { name: 'Hint' }).click()
  await page.getByRole('button', { name: 'Show where' }).click({ timeout: 15_000 })
  await expect(page.locator('.coach')).toContainText(/^Try .+\. .+/)
})

test('the coach fits small screens', async ({ page }) => {
  await resume(page, '1. e4 e5 2. Qh5 Nf6', 4)
  await expect(page.locator('.coach')).toContainText('Careful.')
  for (const [width, height] of [[360, 740], [360, 640], [360, 600], [740, 360], [1280, 720]] as const) {
    await page.setViewportSize({ width, height })
    const report = await page.evaluate(() => {
      const board = (document.querySelector('.board') as HTMLElement).getBoundingClientRect()
      const words = document.querySelector('.coach-words') as HTMLElement
      const covering = [...document.querySelectorAll<HTMLElement>('.coach, .game-moves, .game-deck, .game-head, .game-top')].filter((element) => {
        const box = element.getBoundingClientRect()
        return box.left < board.right - 1 && box.right > board.left + 1 && box.top < board.bottom - 1 && box.bottom > board.top + 1
      })
      return { covering: covering.map((element) => element.className), cut: words.scrollHeight > words.clientHeight + 1, board: Math.round(board.width) }
    })
    expect(report, `${width} x ${height}`).toMatchObject({ covering: [], cut: false })
    if (width === 360) expect(report.board, `${width} x ${height}`).toBeGreaterThanOrEqual(height > 700 ? 360 : 300)
  }
})
