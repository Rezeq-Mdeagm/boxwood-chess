import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { Game, PIECE_NAMES } from '../../src/core/index.ts'
import type { PlayedMove } from '../../src/core/index.ts'
import { expectPiece, square, tap, tapMove, watchConsole } from './helpers.ts'

const start = async (page: Page, level: number, side: 'White' | 'Black' = 'White', pace: 'Natural' | 'Instant' = 'Instant') => {
  await page.goto('/computer')
  await page.getByRole('radio', { name: new RegExp(`Level ${level},`) }).check({ force: true })
  await page.getByText(side, { exact: true }).click()
  await page.getByText('No clock', { exact: true }).click()
  await page.getByText(pace, { exact: true }).click()
  // A person takes at least a second to choose, and the engine loads meanwhile.
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: `Play level ${level}` }).click()
  await expect(page.locator('.board-grid')).toBeVisible()
}

const moveCount = (page: Page) => page.locator('.moves-list button.move').count()

const lastMoves = (page: Page) =>
  page.locator('.moves-list button.move').evaluateAll((buttons) => buttons.map((button) => button.textContent ?? ''))

/** Plays one move by hand, including the promotion picker. */
const playByHand = async (page: Page, move: PlayedMove) => {
  await tapMove(page, move.from, move.to)
  if (move.promotion) {
    await page.getByRole('dialog', { name: /Promote/ }).getByRole('button', { name: PIECE_NAMES[move.promotion] }).click()
  }
}

/** A quick, simple opponent: mates if it can, takes the biggest free piece, otherwise plays something. */
const choose = (game: Game, seed: { value: number }): PlayedMove => {
  const moves = game.legalMoves()
  const mate = moves.find((move) => move.mate)
  if (mate) return mate
  const worth = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
  const captures = moves
    .filter((move) => move.captured && worth[move.captured] >= worth[move.piece])
    .sort((a, b) => worth[b.captured ?? 'p'] - worth[a.captured ?? 'p'])
  if (captures[0]) return captures[0]
  seed.value = (seed.value * 1103515245 + 12345) % 2147483648
  return moves[Math.floor((seed.value / 2147483648) * moves.length)] as PlayedMove
}

test.describe('full games against the computer', () => {
  for (let level = 1; level <= 8; level += 1) {
    test(`level ${level} plays a whole game without an error`, async ({ page }, info) => {
      test.skip(info.project.name === 'phone' && ![1, 5].includes(level), 'Every level runs once, on the computer layout')
      test.setTimeout(420_000)
      const problems = watchConsole(page)
      const human = level % 2 ? 'White' : 'Black'
      await start(page, level, human)
      const game = new Game()
      const seed = { value: 97 + level }
      const result = page.getByRole('region', { name: 'Result' })
      const takeReply = async () => {
        await expect.poll(() => moveCount(page), { timeout: 20_000 }).toBe(game.ply + 1)
        const san = (await lastMoves(page))[game.ply] as string
        expect(game.play(san), `the computer played ${san}`).not.toBeNull()
      }
      if (human === 'Black') await takeReply()
      while (!game.outcome() && game.ply < 400) {
        const move = choose(game, seed)
        await playByHand(page, move)
        game.play(move)
        if (game.outcome()) break
        await takeReply()
      }
      if (game.outcome()) await expect(result).toBeVisible()
      info.annotations.push({ type: 'game', description: `${game.ply} half-moves, ${game.outcome()?.reason ?? 'stopped'}` })
      console.log(`level ${level}: ${game.ply} half-moves, ${JSON.stringify(game.outcome())}`)
      expect(problems).toEqual([])
    })
  }
})

test('undoing while the computer thinks never brings back an old reply', async ({ page }) => {
  await start(page, 8)
  for (const [from, to] of [
    ['e2', 'e4'],
    ['d2', 'd4'],
    ['g1', 'f3'],
    ['c2', 'c4'],
  ] as const) {
    await tapMove(page, from, to)
    await expectPiece(page, to, 'white (pawn|knight)')
    await page.waitForTimeout(150)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expectPiece(page, from, 'white (pawn|knight)')
  }
  // Longer than the engine's time cap, so any stale answer would have arrived by now.
  await page.waitForTimeout(1600)
  expect(await moveCount(page)).toBe(0)
  // The next move still gets exactly one reply.
  await tapMove(page, 'e2', 'e4')
  await expect.poll(() => moveCount(page)).toBe(2)
  await page.waitForTimeout(1000)
  expect(await moveCount(page)).toBe(2)
})

// Measures time, so another test on the same processor can spoil it. It gets a second and a third try.
test.describe('smoothness', () => {
  test.describe.configure({ retries: 2 })
  test('the screen stays smooth while the computer thinks at full strength', async ({ page }, info) => {
    await start(page, 8)
    await page.evaluate(() => {
      const frames: number[] = []
      let last = performance.now()
      const tick = (now: number) => {
        frames.push(now - last)
        last = now
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      Object.assign(window, { frames })
    })
    await tapMove(page, 'e2', 'e4')
    await page.getByRole('button', { name: 'Flip' }).click()
    await expect(square(page, 'e4')).toBeVisible()
    await expect.poll(() => moveCount(page)).toBe(2)
    const frames = await page.evaluate(() => (window as unknown as { frames: number[] }).frames)
    const slow = frames.slice(2).filter((gap) => gap > 100).length
    info.annotations.push({ type: 'frames', description: `${frames.length} frames, longest ${Math.max(...frames.slice(2)).toFixed(0)} ms` })
    expect(slow).toBeLessThanOrEqual(1)
  })
})

test('replies within the time cap at Instant pace', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'Timing is the same engine on both layouts')
  for (const [level, cap] of [
    [1, 100],
    [5, 300],
    [8, 700],
  ] as const) {
    await start(page, level)
    await page.evaluate(() => {
      const times: number[] = []
      let count = document.querySelectorAll('button.move').length
      new MutationObserver(() => {
        const now = document.querySelectorAll('button.move').length
        if (now > count) times.push(performance.now())
        count = now
      }).observe(document.querySelector('.game-moves') as Element, { childList: true, subtree: true })
      Object.assign(window, { times })
    })
    const gaps: number[] = []
    for (const [index, [from, to]] of ([['e2', 'e4'], ['g1', 'f3'], ['b1', 'c3']] as const).entries()) {
      await tapMove(page, from, to)
      await expect.poll(() => moveCount(page)).toBe(index * 2 + 2)
      const times = await page.evaluate(() => (window as unknown as { times: number[] }).times)
      gaps.push((times[index * 2 + 1] as number) - (times[index * 2] as number))
    }
    console.log(`level ${level}: replies in ${gaps.map((gap) => gap.toFixed(0)).join(', ')} ms (cap ${cap})`)
    expect(Math.min(...gaps)).toBeLessThanOrEqual(cap + 50)
    expect(Math.max(...gaps)).toBeLessThanOrEqual(cap + 120)
  }
})

test('Natural pace holds the reply for about half a second', async ({ page }) => {
  await start(page, 1, 'White', 'Natural')
  await tapMove(page, 'e2', 'e4')
  await page.waitForTimeout(250)
  expect(await moveCount(page)).toBe(1)
  await expect.poll(() => moveCount(page), { timeout: 2000 }).toBe(2)
})

test('hints show the piece first and the square second', async ({ page }) => {
  await start(page, 4)
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(page.locator('.sq[data-state~="hint"]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Show where' }).click()
  await expect(page.locator('.sq[data-state~="hint"]')).toHaveCount(2)
  await expect(page.locator('.board-shapes path')).toHaveCount(1)
  const [from, to] = await page.locator('.sq[data-state~="hint"]').evaluateAll((squares) => {
    const names = squares.map((entry) => (entry as HTMLElement).dataset['sq'] as string)
    const occupied = squares.map((entry) => !entry.getAttribute('aria-label')?.includes('empty'))
    return occupied[0] ? names : names.reverse()
  })
  await tap(page, from as string)
  await tap(page, to as string)
  await expect(page.locator('.sq[data-state~="hint"]')).toHaveCount(0)
  await expect.poll(() => moveCount(page)).toBe(2)
})

test('playing Black: the computer opens, and a refresh in the middle carries on', async ({ page }) => {
  await start(page, 2, 'Black')
  await expect.poll(() => moveCount(page)).toBe(1)
  await expect(square(page, 'h1')).toBeVisible()
  const reply = (await expectReply(page)) as PlayedMove
  await playByHand(page, reply)
  await expect.poll(() => moveCount(page)).toBe(3)
  await page.reload()
  await expect.poll(() => moveCount(page)).toBe(3)
  // Black still sits at the bottom.
  const [black, white] = [await square(page, 'e8').boundingBox(), await square(page, 'e1').boundingBox()]
  expect((black?.y ?? 0) > (white?.y ?? 0)).toBe(true)
})

const expectReply = async (page: Page) => {
  const game = new Game()
  for (const san of await lastMoves(page)) game.play(san)
  return choose(game, { value: 5 })
}

test('resigning asks twice, names the winner and counts the result', async ({ page }) => {
  await start(page, 3)
  await tapMove(page, 'e2', 'e4')
  await expect.poll(() => moveCount(page)).toBe(2)
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Resign' }).click()
  await page.getByRole('button', { name: /Tap again/ }).click()
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('The computer wins')
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('White resigned')
})

test('the evaluation bar fills in and flips with the board', async ({ page }) => {
  await start(page, 1)
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Show the evaluation bar' }).click()
  await expect(page.getByRole('meter', { name: 'Evaluation' })).toHaveAttribute('aria-valuetext', /even|ahead/)
  await page.getByRole('button', { name: 'Flip' }).click()
  await expect(page.locator('.eval')).toHaveAttribute('data-orientation', 'b')
})
