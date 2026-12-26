import { expect, test } from '@playwright/test'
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
