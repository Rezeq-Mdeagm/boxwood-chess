import { expect, test } from '@playwright/test'
import { PIECE_NAMES, PuzzleRun } from '../../src/core/index.ts'
import type { MoveInput } from '../../src/core/index.ts'
import { dragMove, expectPiece, square, tapMove, watchConsole } from './helpers.ts'
import { CATEGORIES, GROUPS } from '../../src/puzzles/categories.ts'
import { current, play, solve, wrongMove } from './puzzle-helpers.ts'

test('the daily puzzle is the same for everyone, and solving it starts a streak', async ({ page, browser }) => {
  const problems = watchConsole(page)
  await page.goto('/puzzles')
  await page.getByRole('link', { name: /Today's puzzle/ }).click()
  const puzzle = await current(page)
  const other = await browser.newPage()
  await other.goto('/puzzles/daily')
  expect((await current(other)).id).toBe(puzzle.id)
  await other.close()
  await solve(page, puzzle)
  await expect(page.getByRole('heading', { name: 'Solved' })).toBeVisible()
  await expect(page.locator('.puzzle-corner')).toContainText('1 day in a row')
  await page.goto('/puzzles')
  await expect(page.getByRole('link', { name: /Today's puzzle/ })).toContainText('Solved')
  await expect(page.getByRole('link', { name: /Today's puzzle/ })).toContainText('1')
  expect(problems).toEqual([])
})

test("the player's side is at the bottom, whichever side that is", async ({ page }) => {
  await page.goto('/puzzles/rated')
  const seen = new Set<string>()
  let last: string | undefined
  for (let round = 0; round < 12 && seen.size < 2; round += 1) {
    const puzzle = await current(page, last)
    last = puzzle.id
    const { solver } = new PuzzleRun(puzzle)
    seen.add(solver)
    const [rank1, rank8] = [await square(page, 'a1').boundingBox(), await square(page, 'a8').boundingBox()]
    expect((rank1?.y ?? 0) > (rank8?.y ?? 0)).toBe(solver === 'w')
    await expect(page.locator('.puzzle-top')).toContainText(solver === 'w' ? 'White to move' : 'Black to move')
    await solve(page, puzzle)
    await page.getByRole('button', { name: 'Next puzzle' }).click()
  }
  expect(seen.size).toBe(2)
})

test('a wrong move slides back, offers help, and only the first try is rated', async ({ page }) => {
  await page.goto('/puzzles/rated')
  const puzzle = await current(page)
  const wrong = wrongMove(puzzle)
  const { solver, game } = new PuzzleRun(puzzle)
  const piece = `${solver === 'w' ? 'white' : 'black'} ${PIECE_NAMES[game.pieceAt(wrong.from)!.type]}`
  await dragMove(page, wrong.from, wrong.to)
  await expect(page.locator('.badge[data-kind="wrong"]')).toBeVisible()
  await expect(page.locator('main.puzzle')).toHaveAttribute('data-phase', 'retry')
  await expectPiece(page, wrong.from, piece)
  const rating = await page.locator('.puzzle-corner b').textContent()
  expect(Number(rating)).toBeLessThan(1200)
  // A second mistake and a hint don't cost anything more.
  await play(page, wrong)
  await expect(page.locator('main.puzzle')).toHaveAttribute('data-phase', 'retry')
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(page.locator('.sq[data-state~="hint"]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Solution' }).click()
  await expect(page.getByRole('heading', { name: 'The solution' })).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.puzzle-corner b')).toHaveText(rating as string)
  await expect(page.locator('.puzzle-news')).toContainText('Down')
  await page.reload()
  await current(page)
  await expect(page.locator('.puzzle-corner b')).toHaveText(rating as string)
})

test('solving first time raises the rating, and the next puzzle is there at once', async ({ page }) => {
  await page.goto('/puzzles/rated')
  const puzzle = await current(page)
  await solve(page, puzzle)
  await expect(page.locator('.puzzle-news')).toContainText('Up')
  const took = await page.evaluate(async () => {
    const button = [...document.querySelectorAll('button')].find((entry) => entry.textContent === 'Next puzzle') as HTMLButtonElement
    const main = () => document.querySelector<HTMLElement>('main.puzzle')?.dataset['puzzle']
    const before = main()
    const start = performance.now()
    button.click()
    while (main() === before) await new Promise((resolve) => requestAnimationFrame(resolve))
    return performance.now() - start
  })
  expect(took).toBeLessThan(100)
})

test('puzzle rush: three mistakes end the run and the best score is kept', async ({ page }) => {
  await page.goto('/puzzles/rush')
  await page.getByRole('button', { name: 'Start' }).click()
  let last: string | undefined
  for (let index = 0; index < 2; index += 1) {
    const puzzle = await current(page, last)
    last = puzzle.id
    await solve(page, puzzle)
  }
  for (let index = 0; index < 3; index += 1) {
    const puzzle = await current(page, last)
    last = puzzle.id
    await play(page, wrongMove(puzzle))
  }
  await expect(page.locator('.rush-over .medal b')).toHaveText('2')
  await expect(page.getByText('That is your best run yet.')).toBeVisible()
  await page.goto('/puzzles')
  await expect(page.getByRole('link', { name: /Puzzle rush/ })).toContainText('2')
})

test('puzzle rush ends when the three minutes are up', async ({ page }) => {
  await page.clock.install()
  await page.goto('/puzzles/rush')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.locator('.rush-time')).toBeVisible()
  await page.clock.runFor(181_000)
  await expect(page.locator('.rush-over .medal b')).toHaveText('0')
})

test('a finished puzzle opens on the explore board with engine lines', async ({ page }) => {
  await page.goto('/puzzles/theme/mateIn1')
  const puzzle = await current(page)
  await solve(page, puzzle)
  await expect(page.locator('.puzzle-note')).toContainText(/mate/i)
  await page.getByRole('button', { name: 'Explore' }).click()
  await expect(page.locator('.line')).not.toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('.line').first()).toContainText('M1')
  await page.locator('.line').first().click()
  await expect(page.locator('.lines')).toContainText('Checkmate')
})

test('puzzles fit small screens, with the explanation readable', async ({ page }) => {
  for (const [width, height] of [[360, 740], [360, 600], [740, 360]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/puzzles/daily')
    await expect(page.locator('.board-grid')).toBeVisible()
    const report = await page.evaluate(() => {
      const note = (document.querySelector('.puzzle-note') as HTMLElement).getBoundingClientRect()
      const board = (document.querySelector('.board') as HTMLElement).getBoundingClientRect()
      return {
        scrolls: document.documentElement.scrollHeight > innerHeight,
        note: Math.round(note.height),
        covers: note.top < board.bottom - 1 && note.left < board.right - 1,
      }
    })
    expect(report.scrolls).toBe(false)
    expect(report.covers).toBe(false)
    expect(report.note).toBeGreaterThan(60)
  }
})

test('you can step back and forward through a puzzle, and every move is explained', async ({ page }) => {
  await page.goto('/puzzles/theme/sacrifice')
  let puzzle = await current(page)
  while (puzzle.moves.length < 4) {
    await solve(page, puzzle)
    const before = puzzle.id
    await page.getByRole('button', { name: 'Next puzzle' }).click()
    puzzle = await current(page, before)
  }
  const run = new PuzzleRun(puzzle)
  const first = run.expected as MoveInput
  await play(page, first)
  run.attempt(first)
  run.reply()
  await expect(page.locator('main.puzzle')).toHaveAttribute('data-phase', 'play')
  // The move that was right is explained while the next one is being looked for.
  await expect(page.locator('.move-words-head strong')).toHaveText(run.game.moves[1]!.san)
  await expect(page.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(3)
  // Looking back stops the puzzle for a moment: pieces can't move until you return.
  await page.getByRole('button', { name: 'Previous move' }).click()
  await page.getByRole('button', { name: 'Previous move' }).click()
  await expect(page.locator('.move-words')).toContainText('gave you the chance')
  const next = run.expected as MoveInput
  await tapMove(page, next.from, next.to)
  await expect(page.locator('main.puzzle')).toHaveAttribute('data-phase', 'play')
  await page.getByRole('button', { name: 'Back to the puzzle' }).click()
  while (!run.solved) {
    const move = run.expected as MoveInput
    await expect(page.locator('main.puzzle')).toHaveAttribute('data-phase', /play|retry/)
    await play(page, move)
    run.attempt(move)
    run.reply()
    await page.waitForTimeout(150)
  }
  await expect(page.getByRole('heading', { name: 'Solved' })).toBeVisible()
  // Every move has its say, from the last one back to the first.
  for (let ply = run.game.ply; ply > 1; ply -= 1) {
    await expect(page.locator('.move-words-head strong')).toHaveText(run.game.moves[ply - 1]!.san)
    await expect(page.locator('.move-words p').nth(1)).not.toBeEmpty()
    await page.keyboard.press('ArrowLeft')
  }
})

test('every kind of puzzle has plenty of puzzles, and says how many', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'once is enough')
  test.setTimeout(300_000)
  await page.goto('/puzzles')
  await expect(page.locator('.skills')).toContainText(/133,000 puzzles of 81 kinds/)
  for (const group of GROUPS) {
    await page.getByRole('tab', { name: group.name }).click()
    const counts = page.locator('.category-count')
    await expect(counts).toHaveCount(group.items.length)
    for (const count of await counts.allInnerTexts()) expect(Number(count.replace(/\D/g, '')), `${group.name}: ${count}`).toBeGreaterThan(1000)
  }
  for (const { id } of CATEGORIES) {
    await page.goto(`/puzzles/theme/${id}`)
    expect((await current(page)).themes, id).toContain(id)
  }
})

test('puzzles from an opening are one tap away from learning it', async ({ page }) => {
  await page.goto('/learn/opening/caro-kann')
  await page.getByRole('button', { name: 'Solve puzzles' }).click()
  await expect(page).toHaveURL(/\/puzzles\/theme\/caroKann$/)
  const puzzle = await current(page)
  await solve(page, puzzle)
  await expect(page.locator('.puzzle-ideas')).toContainText('The game began with the Caro-Kann Defense.')
})

test('a category shows how it is going, and gives a medal after five clean solves', async ({ page }) => {
  await page.goto('/puzzles')
  await page.getByRole('tab', { name: 'Tactics' }).click()
  const tile = page.getByRole('link', { name: /^Pins/ })
  await expect(tile).toContainText('5 for bronze')
  await tile.click()
  let last: string | undefined
  for (let index = 0; index < 5; index += 1) {
    const puzzle = await current(page, last)
    last = puzzle.id
    await solve(page, puzzle)
    await expect(page.locator('.puzzle-corner b')).toHaveText(String(index + 1))
    if (index < 4) await page.getByRole('button', { name: 'Next puzzle' }).click()
  }
  await expect(page.locator('.toast')).toContainText('Bronze medal: pins')
  await expect(page.locator('.medal-progress')).toContainText('5 of 20 for silver')
  await page.goto('/puzzles')
  await expect(page.getByRole('link', { name: /^Pins.*bronze medal/ })).toContainText('100%')
})

test('a mistake waits in its own list until it is solved', async ({ page }) => {
  await page.goto('/puzzles/theme/fork')
  const puzzle = await current(page)
  await play(page, wrongMove(puzzle))
  await expect(page.locator('main.puzzle')).toHaveAttribute('data-phase', 'retry')
  await solve(page, puzzle)
  await page.goto('/puzzles')
  await expect(page.getByRole('link', { name: /Your mistakes/ })).toContainText('1')
  await page.getByRole('link', { name: /Your mistakes/ }).click()
  expect((await current(page)).id).toBe(puzzle.id)
  await solve(page, puzzle)
  await expect(page.locator('.puzzle-news')).toContainText('Repaired')
  await page.getByRole('button', { name: 'Next puzzle' }).click()
  await expect(page.getByText('Nothing to repair.')).toBeVisible()
})

test('a puzzle streak ends with the first mistake, and the best one is kept', async ({ page }) => {
  await page.goto('/puzzles/streak')
  await page.getByRole('button', { name: 'Start' }).click()
  let last: string | undefined
  for (let index = 0; index < 2; index += 1) {
    const puzzle = await current(page, last)
    last = puzzle.id
    await solve(page, puzzle)
  }
  await play(page, wrongMove(await current(page, last)))
  await expect(page.locator('.rush-over .medal b')).toHaveText('2')
  await page.goto('/puzzles')
  await expect(page.getByRole('link', { name: /Puzzle streak/ })).toContainText('2')
})

test("an earlier day's puzzle can be caught up on", async ({ page }) => {
  await page.goto('/puzzles')
  const yesterday = page.getByRole('list', { name: 'The last six days' }).getByRole('link').nth(4)
  await expect(yesterday).toHaveAccessibleName(/not solved yet/)
  await yesterday.click()
  await expect(page.locator('.game-title h1')).toContainText('Puzzle of')
  await solve(page, await current(page))
  await expect(page.locator('.puzzle-news')).toContainText('This day is filled in now.')
  await page.goto('/puzzles')
  await expect(page.getByRole('list', { name: 'The last six days' }).getByRole('link').nth(4)).toHaveAccessibleName(/, solved/)
  // Only today's puzzle keeps a streak going.
  await expect(page.getByText('Solve it to start a streak')).toBeVisible()
})
