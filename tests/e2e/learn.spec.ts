import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LESSONS } from '../../src/learn/lessons.ts'
import { OPENINGS } from '../../src/learn/openings.ts'
import { Game } from '../../src/core/index.ts'
import { expectPiece, square, tapMove, watchConsole } from './helpers.ts'

test.setTimeout(120_000)

/** Makes the move the green arrow shows. */
const followArrow = async (page: Page) => {
  await page.getByRole('button', { name: 'Show me' }).click()
  const [from, to] = await page.evaluate(() => {
    const main = document.querySelector('main') as HTMLElement
    return [main.dataset['from'], main.dataset['to']]
  })
  await tapMove(page, from as string, to as string)
}

test('a lesson from the first coin to its stars', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/learn')
  await expect(page.locator('.learn-count')).toContainText('0 of 19 done')
  await page.getByRole('button', { name: 'Begin: The rook' }).click()
  await expect(page.locator('.lesson-text')).toContainText('The rook moves in a straight line')
  await expect(page.locator('.board-coin')).toHaveCount(1)
  // A rook can't move diagonally, so nothing happens.
  await tapMove(page, 'a1', 'b2')
  await expectPiece(page, 'a1', 'white rook')
  await tapMove(page, 'a1', 'a7')
  await expect(page.locator('.lesson-text')).toContainText('That is how a rook moves.')
  await page.getByRole('button', { name: 'Next' }).click()
  await tapMove(page, 'c2', 'c7')
  await tapMove(page, 'c7', 'g7')
  await page.getByRole('button', { name: 'Next' }).click()
  // The long way round costs nothing but time, and starting over puts the rook back.
  await tapMove(page, 'a1', 'h1')
  await page.getByRole('button', { name: 'Start over' }).click()
  await expectPiece(page, 'a1', 'white rook')
  for (const [from, to] of [['a1', 'b1'], ['b1', 'b5'], ['b5', 'a5']] as const) await tapMove(page, from, to)
  await page.getByRole('button', { name: 'Next' }).click()
  for (const [from, to] of [['d3', 'd7'], ['d7', 'g7'], ['g7', 'g2']] as const) await tapMove(page, from, to)
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByRole('heading', { name: 'Lesson done' })).toBeVisible()
  await expect(page.getByRole('img', { name: '3 of 3 stars' })).toBeVisible()
  await page.getByRole('button', { name: 'All lessons' }).click()
  await expect(page.locator('.learn-count')).toContainText('1 of 19 done')
  await page.reload()
  await expect(page.locator('.lesson-tile', { hasText: 'The rook' }).getByRole('img', { name: '3 of 3 stars' })).toBeVisible()
  expect(problems).toEqual([])
})

test('a wrong move goes back and says why', async ({ page }) => {
  await page.goto('/learn/lesson/stalemate')
  await tapMove(page, 'g2', 'g6')
  await expect(page.locator('.puzzle-note')).toContainText('draw by stalemate')
  await expectPiece(page, 'g2', 'white queen')
  await tapMove(page, 'g2', 'g7')
  await expect(page.locator('.lesson-text')).toContainText('Checkmate.')
})

test('every lesson can be finished with help', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Once is enough')
  test.setTimeout(240_000)
  for (const lesson of LESSONS) {
    await page.goto(`/learn/lesson/${lesson.id}`)
    for (let index = 1; index <= lesson.tasks.length; index += 1) {
      await expect(page.locator('main')).toHaveAttribute('data-task', String(index))
      for (let step = 0; step < 8 && (await page.locator('main').getAttribute('data-phase')) !== 'done'; step += 1) {
        await followArrow(page)
        const picker = page.getByRole('dialog', { name: /promote|become/i })
        if (await picker.isVisible().catch(() => false)) {
          const knight = lesson.id === 'promotion' && index === 3
          await picker.getByRole('button', { name: knight ? /knight/i : /queen/i }).click()
        }
        await page.waitForTimeout(60)
      }
      await expect(page.locator('main'), `${lesson.id} ${index}`).toHaveAttribute('data-phase', 'done')
      await page.getByRole('button', { name: /^(Next|Finish)$/ }).click()
    }
    await expect(page.getByRole('heading', { name: 'Lesson done' })).toBeVisible()
  }
  await page.goto('/learn')
  await expect(page.locator('.learn-count')).toContainText('19 of 19 done')
})

test('an opening line, first with help and then from memory', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/learn/openings')
  await page.getByRole('link', { name: /Italian Game/ }).click()
  await page.getByRole('button', { name: /Fried Liver Attack/ }).click()
  const line = OPENINGS[0]!.lines.find((entry) => entry.id === 'fried-liver')!
  const game = new Game()
  for (const san of line.moves.split(' ')) game.play(san)
  const mine = game.moves.filter((move) => move.color === 'w')
  await expect(page.locator('.puzzle-note')).toContainText('Now play e4. Takes space in the center.')
  for (const [index, move] of mine.entries()) {
    await expect(page.locator('main')).toHaveAttribute('data-ply', String(index * 2), { timeout: 5000 })
    await tapMove(page, move.from, move.to)
  }
  await page.getByRole('button', { name: 'From memory' }).click()
  // No arrow now. A slip shows the move and costs a star.
  await expect(page.locator('.board-shapes [data-tone="good"]')).toHaveCount(0)
  await tapMove(page, 'd2', 'd4')
  await expect(page.locator('.puzzle-note')).toContainText('In this line you play e4')
  await expectPiece(page, 'd2', 'white pawn')
  for (const [index, move] of mine.entries()) {
    await expect(page.locator('main')).toHaveAttribute('data-ply', String(index * 2), { timeout: 5000 })
    await tapMove(page, move.from, move.to)
  }
  await expect(page.getByRole('img', { name: '2 of 3 stars' })).toBeVisible()
  await page.getByRole('button', { name: 'Play on' }).click()
  await expect(page).toHaveURL(/\/game$/)
  await expectPiece(page, 'f7', 'white knight')
  expect(problems).toEqual([])
})

test('finding squares against the clock', async ({ page }) => {
  await page.goto('/learn/find/b')
  await page.getByRole('button', { name: 'Start' }).click()
  const layer = page.locator('.finder-layer')
  const tapSquare = async (name: string) => {
    const box = await square(page, name).boundingBox()
    const base = await layer.boundingBox()
    if (!box || !base) throw new Error('No board')
    await layer.click({ position: { x: box.x + box.width / 2 - base.x, y: box.y + box.height / 2 - base.y } })
  }
  for (let round = 1; round <= 3; round += 1) {
    const target = (await page.locator('main').getAttribute('data-target')) as string
    const other = target === 'a1' ? 'h8' : 'a1'
    await tapSquare(other)
    await expect(page.locator('.finder-note')).toContainText(`That was ${other}`)
    await tapSquare(target)
    await expect(page.locator('.puzzle-top')).toContainText(`${round} found`)
  }
  await expect(page.getByRole('heading', { name: 'A new best' })).toBeVisible({ timeout: 40_000 })
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('link', { name: /As Black/ })).toContainText('3')
})

test('an ending is played out against the computer', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('boxwood.current')) return
    const now = Date.now()
    // One move before the end of the ladder.
    const pgn = '[SetUp "1"]\n[FEN "7k/R7/8/1R6/8/8/8/7K w - - 0 1"]\n\n*'
    const game = { id: 'ladder', mode: 'computer', createdAt: now, updatedAt: now, pgn, ply: 0, level: 8, human: 'w', helped: true, coach: [], practice: true, ending: 'two-rooks', players: { w: 'You', b: 'Level 8' }, control: null, clock: null, clockHistory: [], outcome: null }
    localStorage.setItem('boxwood.current', JSON.stringify(game))
  })
  await page.goto('/game')
  await expect(page.locator('.game-title')).toContainText('Goal: checkmate')
  await expect(page.locator('.coach')).toContainText('Win this. One rook holds a line')
  await tapMove(page, 'b5', 'b8')
  await expect(page.getByRole('heading', { name: 'Well played' })).toBeVisible()
  await page.goto('/learn/endings')
  await expect(page.getByRole('button', { name: /Two rooks/ })).toContainText('Done 1 of 1, best 1 move')
  // It says nothing about the eighth level.
  await page.goto('/computer')
  await expect(page.locator('.roster-crown')).toHaveCount(0)
  await page.goto('/learn/endings')
  await page.getByRole('button', { name: /King and queen/ }).click()
  await expect(page.locator('.game-title')).toContainText('Goal: checkmate')
  await expect(page.locator('.game-title')).toContainText('King and queen')
})

test('lessons and openings fit every screen', async ({ page }) => {
  for (const path of ['/learn/lesson/safety', '/learn/lesson/castling', '/learn/opening/kings-indian/classical', '/learn/find/w']) {
    await page.goto(path)
    await page.locator('.board').waitFor()
    for (const [width, height] of [[360, 740], [360, 600], [320, 568], [740, 360], [1280, 720]] as const) {
      await page.setViewportSize({ width, height })
      const report = await page.evaluate(() => {
        const root = document.scrollingElement as HTMLElement
        const board = (document.querySelector('.board') as HTMLElement).getBoundingClientRect()
        const note = document.querySelector('.puzzle-note') as HTMLElement
        const covering = [...document.querySelectorAll<HTMLElement>('.puzzle-note, .game-moves, .game-deck, .game-head, .game-top')].filter((element) => {
          const box = element.getBoundingClientRect()
          return box.height > 1 && box.left < board.right - 1 && box.right > board.left + 1 && box.top < board.bottom - 1 && box.bottom > board.top + 1
        })
        return {
          scrolls: root.scrollHeight > innerHeight || root.scrollWidth > innerWidth,
          covering: covering.map((element) => element.className),
          cut: note.scrollHeight > note.clientHeight + 1,
        }
      })
      expect(report, `${path} at ${width} x ${height}`).toEqual({ scrolls: false, covering: [], cut: false })
    }
  }
})
