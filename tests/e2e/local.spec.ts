import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { Game } from '../../src/core/index.ts'
import { center, dragMove, expectPiece, playAll, square, startLocal, tap, tapMove, watchConsole } from './helpers.ts'

test.describe('two players on one device', () => {
  test('moves by tapping and by dragging, and refuses illegal moves', async ({ page }) => {
    const problems = watchConsole(page)
    await startLocal(page)
    await tapMove(page, 'e2', 'e4')
    await expectPiece(page, 'e4', 'white pawn')
    await dragMove(page, 'e7', 'e5')
    await expectPiece(page, 'e5', 'black pawn')

    // An illegal drop slides the piece back and changes nothing.
    await dragMove(page, 'g1', 'g5')
    await expectPiece(page, 'g1', 'white knight')
    await expectPiece(page, 'g5', 'empty')
    const piece = page.locator('.pc[data-p="wn"]').last()
    await expect
      .poll(async () => {
        const box = await piece.boundingBox()
        const home = await center(page, 'g1')
        return box ? Math.round(Math.abs(box.x + box.width / 2 - home.x) + Math.abs(box.y + box.height / 2 - home.y)) : 99
      })
      .toBeLessThan(2)

    // Out of turn: Black's pieces don't pick up on White's move.
    await tapMove(page, 'g8', 'f6')
    await expectPiece(page, 'g8', 'black knight')
    await dragMove(page, 'g1', 'f3')
    await expectPiece(page, 'f3', 'white knight')
    await expect(page.locator('.moves-list')).toContainText('Nf3')
    expect(problems).toEqual([])
  })

  test('shows dots on legal squares and rings on captures', async ({ page }) => {
    await startLocal(page)
    await playAll(page, 'e2e4 d7d5')
    await tap(page, 'e4')
    await expect(square(page, 'e5')).toHaveAttribute('data-state', /target/)
    await expect(square(page, 'd5')).toHaveAttribute('data-state', /capture/)
    await expect(square(page, 'f5')).not.toHaveAttribute('data-state', /target|capture/)
    await tap(page, 'e4')
    await expect(square(page, 'e5')).not.toHaveAttribute('data-state', /target/)
  })

  test('castling moves both pieces, and promotion offers all four', async ({ page }) => {
    await startLocal(page)
    await playAll(page, 'e2e4 e7e5 g1f3 g8f6 f1c4 f8c5')
    await tapMove(page, 'e1', 'g1')
    await expectPiece(page, 'g1', 'white king')
    await expectPiece(page, 'f1', 'white rook')

    await startLocal(page)
    await playAll(page, 'h2h4 g7g5 h4g5 h7h6 g5h6 g8f6 h6h7 f6e4')
    await tapMove(page, 'h7', 'g8')
    await expectPiece(page, 'h7', 'white pawn')
    // g8 is empty now, so the pawn can only take on nothing there: promote on h8 by capturing the rook's file.
    await playAll(page, 'a2a3 h8g8')
    await dragMove(page, 'h7', 'g8')
    const picker = page.getByRole('dialog', { name: /Promote/ })
    await expect(picker.getByRole('button')).toHaveText(['', '', '', ''])
    for (const name of ['queen', 'rook', 'bishop', 'knight']) await expect(picker.getByRole('button', { name })).toBeVisible()
    await picker.getByRole('button', { name: 'knight' }).click()
    await expectPiece(page, 'g8', 'white knight')
    await expect(page.locator('.moves-list')).toContainText('hxg8=N')
  })

  test('canceling a promotion puts the pawn back', async ({ page }) => {
    await startLocal(page)
    await playAll(page, 'h2h4 g7g5 h4g5 h7h6 g5h6 g8f6 h6h7 h8g8')
    await tapMove(page, 'h7', 'h8')
    await expect(page.getByRole('dialog', { name: /Promote/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: /Promote/ })).toBeHidden()
    await expectPiece(page, 'h7', 'white pawn')
    await expectPiece(page, 'h8', 'empty')
  })

  test('says who won and why, and keeps the final position in view', async ({ page }) => {
    await startLocal(page)
    await playAll(page, 'f2f3 e7e5 g2g4 d8h4')
    const result = page.getByRole('region', { name: 'Result' })
    await expect(result).toContainText('Black wins')
    await expect(result).toContainText('Checkmate')
    await expect(square(page, 'e1')).toHaveAttribute('data-state', /check/)
    const [board, panel] = [await page.locator('.board').boundingBox(), await result.boundingBox()]
    const overlaps = board && panel && panel.y < board.y + board.height && panel.x < board.x + board.width
    expect(overlaps).toBeFalsy()
    await tapMove(page, 'e2', 'e3')
    await expectPiece(page, 'e2', 'white pawn')
  })

  test('a refresh restores the game, the clocks and the repetition count', async ({ page }) => {
    await startLocal(page, '10+0')
    await playAll(page, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1')
    await page.reload()
    await expect(page.locator('.moves-list button')).toHaveCount(7)
    await expect(page.locator('.clock-digits').first()).toHaveText(/10:00|9:5\d/)
    await tapMove(page, 'f6', 'g8')
    await expect(page.getByRole('region', { name: 'Result' })).toContainText('three times')
  })

  test('undo, stepping through moves and returning to the game', async ({ page }) => {
    await startLocal(page)
    await playAll(page, 'e2e4 e7e5 g1f3')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expectPiece(page, 'g1', 'white knight')
    await page.locator('.moves-list button', { hasText: 'e4' }).click()
    await expectPiece(page, 'e7', 'black pawn')
    // Looking back doesn't let anyone change the past.
    await tapMove(page, 'd7', 'd5')
    await expectPiece(page, 'd7', 'black pawn')
    await page.getByRole('button', { name: 'Return to game' }).click()
    await expectPiece(page, 'e5', 'black pawn')
    await page.locator('h1').focus()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expectPiece(page, 'e2', 'white pawn')
    await page.keyboard.press('ArrowRight')
    await expectPiece(page, 'e4', 'white pawn')
  })

  test('a whole game can be played with the keyboard alone', async ({ page }, info) => {
    await startLocal(page)
    // The board itself: arrows move, Enter picks up and puts down.
    await square(page, 'e2').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await expectPiece(page, 'e4', 'white pawn')
    if (info.project.name === 'computer') {
      for (const move of ['e5', 'Qh5', 'nc6', 'Bc4', 'Nf6']) {
        await page.keyboard.press('Tab')
        await page.getByLabel('Type a move').focus()
        await page.keyboard.type(move)
        await page.keyboard.press('Enter')
      }
      await page.keyboard.type('Qxf8')
      await page.keyboard.press('Enter')
      await expect(page.getByRole('alert')).toContainText("isn't a legal move")
      await page.getByLabel('Type a move').fill('Qxf7')
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'Result' })).toContainText('White wins')
    }
  })

  test('running out of time ends the game without a tap', async ({ page }) => {
    await page.clock.install()
    await startLocal(page, '1+0')
    await playAll(page, 'e2e4 e7e5')
    await page.clock.runFor(61_000)
    await expect(page.getByRole('region', { name: 'Result' })).toContainText('White ran out of time')
  })
})

test.describe('how two players sit', () => {
  /** Upside down or not, from the picture's own transform. */
  const turned = (page: Page, piece: string) => page.locator(`.pc[data-p="${piece}"]`).first().evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a < 0)
  const standsOn = async (page: Page, piece: string, name: string) => {
    const home = await center(page, name)
    await expect
      .poll(async () =>
        Math.min(
          ...(await page.locator(`.pc[data-p="${piece}"]`).evaluateAll((all, { x, y }) => all.map((element) => {
            const box = element.getBoundingClientRect()
            return Math.round(Math.abs(box.x + box.width / 2 - x) + Math.abs(box.y + box.height / 2 - y))
          }), home)),
        ),
      )
      .toBeLessThan(2)
  }
  const start = async (page: Page, seat: string) => {
    await page.goto('/face-to-face')
    await page.getByText(seat, { exact: true }).click()
    await page.getByRole('button', { name: 'Start game' }).click()
    await expect(page.locator('.board-grid')).toBeVisible()
  }

  test('across the table, the far side sees its pieces and its clock the right way up', async ({ page }) => {
    const problems = watchConsole(page)
    await start(page, 'Across the table')
    expect(await turned(page, 'bn')).toBe(true)
    expect(await turned(page, 'wn')).toBe(false)
    await expect(page.locator('.game-top > .player')).toHaveCSS('transform', /^matrix\(-1, 0, 0, -1/)
    // Turned pieces are tapped, dragged and put back like any others.
    await tapMove(page, 'h2', 'h4')
    await tapMove(page, 'g8', 'f6')
    await standsOn(page, 'bn', 'f6')
    await tapMove(page, 'h4', 'h5')
    await dragMove(page, 'f6', 'f3')
    await expectPiece(page, 'f6', 'black knight')
    await standsOn(page, 'bn', 'f6')
    await dragMove(page, 'f6', 'd5')
    await standsOn(page, 'bn', 'd5')
    expect(await turned(page, 'bn')).toBe(true)
    // So is a new queen.
    await playAll(page, 'h5h6 a7a5 h6g7 a5a4 a2a3 b7b5 b2b4')
    await playAll(page, 'a4b3 c2c4')
    await playAll(page, 'b3b2 g7f8')
    await page.getByRole('dialog', { name: /Promote/ }).getByRole('button', { name: 'queen' }).click()
    await playAll(page, 'e8f8 d2d4')
    await tapMove(page, 'b2', 'a1')
    const picker = page.getByRole('dialog', { name: /Promote/ })
    await expect(picker.locator('.pc-still').first()).toHaveCSS('transform', /^matrix\(-1, 0, 0, -1/)
    await picker.getByRole('button', { name: 'queen' }).click()
    await expectPiece(page, 'a1', 'black queen')
    // Whoever is on the far side is turned, so after a flip it is White.
    await page.getByRole('button', { name: 'Flip' }).click()
    await expect.poll(() => turned(page, 'wn')).toBe(true)
    expect(await turned(page, 'bn')).toBe(false)
    expect(problems).toEqual([])
  })

  test('passed on, the board turns to whoever is next', async ({ page }) => {
    await start(page, 'Pass it on')
    const board = page.getByRole('grid')
    await tapMove(page, 'e2', 'e4')
    await expect(board).toHaveAccessibleName(/black at the bottom/)
    await tapMove(page, 'e7', 'e5')
    await expect(board).toHaveAccessibleName(/white at the bottom/)
    await tapMove(page, 'd2', 'd4')
    await expect(board).toHaveAccessibleName(/black at the bottom/)
    // It can be changed during a game, and the board follows at once.
    await page.getByRole('button', { name: 'More' }).click()
    await page.waitForTimeout(250)
    await page.getByRole('dialog', { name: 'Game' }).getByText('Side by side').click()
    await expect(board).toHaveAccessibleName(/white at the bottom/)
    await page.getByRole('button', { name: 'Close' }).click()
    await tapMove(page, 'd7', 'd5')
    await page.waitForTimeout(500)
    await expect(board).toHaveAccessibleName(/white at the bottom/)
    // The choice is there the next time.
    await page.goto('/face-to-face')
    await expect(page.getByRole('radio', { name: 'Side by side' })).toBeChecked()
  })
})

test('the main menu has friends beside the leaders, and one device in its own place', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.mode strong')).toHaveText(['Play the computer', 'Play people', 'Face to face', 'Puzzles', 'Learn'])
  const shelf = page.getByRole('navigation')
  await expect(shelf.getByRole('link')).toHaveText(['Board', 'Friends', 'Leaders', 'Profile', 'Settings'])
  await shelf.getByRole('link', { name: 'Friends' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Friends')
  await page.getByRole('button', { name: 'Back' }).click()
  await shelf.getByRole('link', { name: 'Leaders' }).click()
  await expect(page).toHaveURL(/\/leaders$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Leaderboard')
  // The address it had before.
  await page.goto('/friends/leaders')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Leaderboard')
  await page.goto('/')
  await page.getByRole('link', { name: /^Face to face/ }).click()
  await page.getByRole('button', { name: 'Start game' }).click()
  await tapMove(page, 'e2', 'e4')
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Continue your game/ })).toContainText('Face to face, move 1')
})

test.describe('fits the screen', () => {
  for (const [width, height] of [
    [360, 740],
    [360, 600],
    [320, 568],
    [740, 360],
    [1280, 720],
  ] as const) {
    test(`${width} x ${height}: no scrolling, nothing cut off, nothing over the board`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await startLocal(page, '10+0')
      // An opening with a long name, so the title has to make itself fit.
      await playAll(page, 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 g1f3 c7c5')
      await expect(page.locator('.game-title h1')).toContainText("Queen's Gambit Declined")
      const report = await page.evaluate(() => {
        const root = document.scrollingElement as HTMLElement
        const board = (document.querySelector('.board') as HTMLElement).getBoundingClientRect()
        const outside: string[] = []
        const covering: string[] = []
        const head = (document.querySelector('.game-head') as HTMLElement).getBoundingClientRect()
        const cut = [...document.querySelectorAll<HTMLElement>('.game-title h1, .game-title p, .player-name, .deck-btn')]
          .filter((item) => item.offsetParent)
          .filter((item) => item.scrollWidth > item.clientWidth + 1 || (item.closest('.game-head') && item.getBoundingClientRect().bottom > head.bottom + 1))
          .map((item) => item.innerText)
        for (const element of document.querySelectorAll<HTMLElement>('.game button, .game .clock, .game .player-name, .board')) {
          if (!element.offsetParent || element.closest('.moves-list, .type-move')) continue
          const box = element.getBoundingClientRect()
          const name = element.textContent?.trim() || element.className
          if (box.left < -0.5 || box.top < -0.5 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5) outside.push(name)
          if (element.closest('.board')) continue
          const overlap = box.left < board.right - 1 && box.right > board.left + 1 && box.top < board.bottom - 1 && box.bottom > board.top + 1
          if (overlap) covering.push(name)
        }
        return { scrolls: root.scrollHeight > innerHeight || root.scrollWidth > innerWidth, outside, covering, cut, board: Math.round(board.width) }
      })
      expect(report).toMatchObject({ scrolls: false, outside: [], covering: [], cut: [] })
      if (width === 360) expect(report.board).toBeGreaterThanOrEqual(height > 700 ? 360 : 320)
    })
  }
})

test('the menu opens beside the board on a wide screen, and a double tap never presses an item', async ({ page }) => {
  await startLocal(page)
  await page.getByRole('button', { name: 'More' }).dblclick({ delay: 20 })
  const menu = page.getByRole('dialog', { name: 'Game' })
  await expect(menu).toBeVisible()
  await expect(page).toHaveURL(/\/game$/)
  await page.waitForTimeout(300)
  const box = await menu.boundingBox()
  const board = await page.locator('.board').first().boundingBox()
  if (!box || !board) throw new Error('No menu or no board')
  if ((page.viewportSize()?.width ?? 0) > 900) expect(box.x).toBeGreaterThan(board.x + board.width)
  // After that moment, the items work as usual.
  await menu.getByRole('button', { name: 'Type moves' }).click()
  await expect(menu).toBeHidden()
  await expect(page.getByPlaceholder('Type a move, such as Nf3')).toBeVisible()
})

test('messages never cover the board, a clock or a button', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await startLocal(page, '10+0')
  const sizes = info.project.name === 'phone' ? [[360, 740], [360, 600], [740, 360]] : [[1280, 800], [1024, 640], [1920, 1080]]
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width: width as number, height: height as number })
    await page.getByRole('button', { name: 'More' }).click()
    await page.getByRole('button', { name: 'Copy game (PGN)' }).click()
    await expect(page.locator('.toast')).toHaveText('Game copied')
    await page.locator('.toast').evaluate((toast) => Promise.all(toast.getAnimations().map((animation) => animation.finished)))
    const covered = await page.evaluate(() => {
      const toast = (document.querySelector('.toast') as HTMLElement).getBoundingClientRect()
      return [...document.querySelectorAll<HTMLElement>('.board, .clock, .game-deck button, .game-head button, .player-name')]
        .filter((item) => item.offsetParent)
        .map((item) => ({ item, box: item.getBoundingClientRect() }))
        .filter(({ box }) => box.left < toast.right - 1 && box.right > toast.left + 1 && box.top < toast.bottom - 1 && box.bottom > toast.top + 1)
        .map(({ item }) => item.className)
        .concat(toast.left < 0 || toast.right > innerWidth ? ['outside the screen'] : [])
    })
    expect(covered, `${width} x ${height}`).toEqual([])
  }
})

// Measures time, so another test on the same processor can spoil it. It gets a second and a third try.
test.describe('speed', () => {
  test.describe.configure({ retries: 2 })
  test('taps are answered at once, even 80 moves into a game', async ({ page }, info) => {
    // A long game of random moves, the same every time.
    let seed = 7
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const game = new Game()
    while (game.ply < 160 && !game.outcome()) {
      const moves = game.legalMoves()
      game.play(moves[Math.floor(random() * moves.length)] as (typeof moves)[number])
    }
    expect(game.ply).toBe(160)
    const saved = {
      id: 'long-game', mode: 'local', createdAt: 1, updatedAt: 1, pgn: game.toPgn(), ply: game.ply, players: { w: 'White', b: 'Black' },
      control: null, clock: null, clockHistory: Array.from({ length: game.ply }, () => null), outcome: null, helped: false,
    }
    await page.addInitScript((text) => localStorage.setItem('boxwood.current', text), JSON.stringify(saved))
    await page.goto('/game')
    await expect(page.locator('.move')).toHaveCount(160)
    await page.evaluate(() => {
      const taps: { shown: number; work: number }[] = []
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as PerformanceEventTiming[]) {
          if (entry.name === 'pointerdown') taps.push({ shown: entry.duration, work: entry.processingEnd - entry.processingStart })
        }
      }).observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit)
      Object.assign(window, { taps })
    })
    for (let index = 1; index <= 6; index += 1) {
      const move = game.legalMoves().find((entry) => !entry.promotion && !entry.check)
      if (!move) break
      game.play(move)
      // People take a moment between taps.
      await tap(page, move.from)
      await page.waitForTimeout(150)
      await tap(page, move.to)
      await expect(page.locator('.move')).toHaveCount(160 + index)
      await page.waitForTimeout(250)
    }
    const taps = await page.evaluate(() => (window as unknown as { taps: { shown: number; work: number }[] }).taps)
    const shown = taps.map((tap) => tap.shown).sort((a, b) => a - b)
    info.annotations.push({ type: 'taps', description: `half of the taps shown within ${shown[shown.length >> 1]} ms, all within ${shown.at(-1)} ms` })
    console.log(`taps shown after ${shown.join(', ')} ms`)
    expect(shown[shown.length >> 1]).toBeLessThanOrEqual(50)
    for (const { work } of taps) expect(work).toBeLessThan(50)
  })
})

test('a dropped piece slides into place, and castling moves both pieces together', async ({ page }) => {
  await startLocal(page)
  await playAll(page, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6')
  await tap(page, 'e1')
  // Both pieces have to set off in the same frame.
  const watching = page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const king = document.querySelector('.pc[data-p="wk"]') as HTMLElement
        const rooks = [...document.querySelectorAll<HTMLElement>('.pc[data-p="wr"]')]
        const before = rooks.map((rook) => rook.style.transform)
        new MutationObserver((_, observer) => {
          observer.disconnect()
          resolve([king.style.transform, ...rooks.map((rook, index) => (rook.style.transform === before[index] ? 'still' : 'moving'))])
        }).observe(king, { attributes: true, attributeFilter: ['style'] })
      }),
  )
  await page.waitForTimeout(50)
  await tap(page, 'g1')
  const [, ...rooks] = await watching
  expect(rooks.sort()).toEqual(['moving', 'still'])
  await expectPiece(page, 'g1', 'white king')
  await expectPiece(page, 'f1', 'white rook')
})

test('taps are never lost, even when they come faster than the screen updates', async ({ page }) => {
  await startLocal(page)
  const client = await page.context().newCDPSession(page)
  const spots = await Promise.all(['e2', 'e4', 'e7', 'e5', 'g1', 'f3', 'b8', 'c6', 'f1', 'c4'].map((name) => center(page, name)))
  // All ten taps are on their way before the first one has been answered.
  await Promise.all(
    spots.flatMap(({ x, y }) =>
      (['mousePressed', 'mouseReleased'] as const).map((type) => client.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })),
    ),
  )
  await expect(page.locator('.move')).toHaveText(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])
  await expectPiece(page, 'c4', 'white bishop')
  await expectPiece(page, 'f1', 'empty')
})

test('beads show where a piece can go, and leave when it is put back', async ({ page }) => {
  await startLocal(page)
  await playAll(page, 'e2e4 d7d5')
  await tap(page, 'e4')
  // One free square ahead, and a target on the pawn.
  await expect(page.locator('.marks:not([data-leaving]) .reach')).toHaveCount(2)
  await expect(page.locator('.reach[data-at="e5"]:not([data-takes])')).toBeVisible()
  await expect(page.locator('.reach[data-at="d5"][data-takes]')).toBeVisible()
  await expect(page.locator('.pc[data-picked]')).toHaveAttribute('data-p', 'wp')
  await tap(page, 'e4')
  await expect(page.locator('.reach')).toHaveCount(0)
  await expect(page.locator('.pc[data-picked]')).toHaveCount(0)
})

test('a checkmated king falls over, and stands up again after an undo', async ({ page }) => {
  await startLocal(page)
  await playAll(page, 'f2f3 e7e5 g2g4 d8h4')
  await expect(page.locator('.pc[data-fallen]')).toHaveAttribute('data-p', 'wk')
  await expect(page.locator('.game-result h2')).toHaveText('Black wins')
  // The buttons beside the result still work, at every shape of screen.
  await page.setViewportSize({ width: 560, height: 900 })
  await page.getByRole('link', { name: 'Board and pieces' }).or(page.getByRole('button', { name: 'Board and pieces' })).first().click({ trial: true })
  await page.getByRole('button', { name: 'Show the 3D board' }).click({ trial: true })
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.pc[data-fallen]')).toHaveCount(0)
})
