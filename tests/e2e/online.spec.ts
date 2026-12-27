// Two real browsers playing each other through a running Supabase.
// Build the app with its address (see the README), then set ONLINE=1 to include these tests.
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { center, dragMove, expectPiece, square, tap, tapMove, watchConsole } from './helpers.ts'

test.skip(!process.env['ONLINE'], 'needs a running Supabase')
test.describe.configure({ mode: 'default' })

const DB = process.env['DB_URL'] ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (query: string): string => execFileSync('psql', [DB, '-qtAc', query], { encoding: 'utf8' }).trim()

interface Seat {
  context: BrowserContext
  page: Page
  problems: string[]
}

const seats: Seat[] = []
const sit = async (browser: Browser, page?: Page): Promise<Seat> => {
  if (page) return { context: page.context(), page, problems: watchConsole(page) }
  const context = await browser.newContext(test.info().project.use)
  const fresh = await context.newPage()
  const seat = { context, page: fresh, problems: watchConsole(fresh) }
  seats.push(seat)
  return seat
}
test.afterEach(async () => {
  for (const { context } of seats.splice(0)) await context.close()
})

const idOf = (page: Page) => sql(`select id from public.games where code = '${new URL(page.url()).pathname.split('/')[2]}'`)

const invite = async (host: Page, clock = '5+0', side = 'White'): Promise<string> => {
  await host.goto('/people')
  await host.getByRole('button', { name: 'Invite with a link' }).click()
  const terms = host.locator('dialog[open]')
  await host.waitForTimeout(250)
  await terms.getByText(clock, { exact: true }).click()
  await terms.getByText(side, { exact: true }).click()
  // One tap makes the game, its link and its QR code.
  await terms.getByRole('button', { name: 'Create the link' }).click()
  await expect(host.getByRole('img', { name: /QR code/ })).toBeVisible()
  return await host.getByRole('textbox', { name: 'Game link' }).inputValue()
}

const pair = async (browser: Browser, page: Page, clock = '5+0') => {
  const white = await sit(browser, page)
  const black = await sit(browser)
  const link = await invite(white.page, clock)
  await black.page.goto(link)
  await black.page.getByRole('button', { name: 'Play', exact: true }).click()
  for (const { page: board } of [white, black]) await expect(board.locator('.board-grid')).toBeVisible()
  return { white, black, link }
}

/** Plays moves in turn, each on its own player's screen, and waits for the other screen to show them. */
const play = async (white: Page, black: Page, moves: string, first: 'w' | 'b' = 'w') => {
  let side = first
  for (const move of moves.split(' ')) {
    const [mover, other] = side === 'w' ? [white, black] : [black, white]
    const [from, to] = [move.slice(0, 2), move.slice(2, 4)]
    await tapMove(mover, from, to)
    await expect(square(other, to)).toHaveAttribute('data-state', /last/)
    await expect(square(other, from)).toHaveAttribute('aria-label', /empty/)
    side = side === 'w' ? 'b' : 'w'
  }
}

const seconds = async (page: Page, which: 'top' | 'bottom') => {
  const text = await page.locator(`.game-${which} .clock-digits`).innerText()
  const [minutes, rest] = text.replace(/\s/g, '').split(':')
  return Number(minutes) * 60 + Number(rest)
}

test('a full game from a friend link, with a refresh in the middle', async ({ browser, page }) => {
  const { white, black, link } = await pair(browser, page)
  expect(link).toMatch(/\/play\/[A-Z0-9]{10}$/)
  await play(white.page, black.page, 'e2e4 e7e5 g1f3 b8c6 f1c4')
  // Black thinks for ten seconds, by the server's clock.
  sql(`update public.games set turn_started_at = turn_started_at - interval '10 seconds' where id = '${idOf(page)}'`)

  await white.page.reload()
  await black.page.reload()
  for (const { page: board } of [white, black]) {
    await expect(board.locator('.moves-list')).toContainText('Bc4')
    await expectPiece(board, 'c4', 'white bishop')
    await expectPiece(board, 'c6', 'black knight')
  }
  // White's clock is stopped at what it was. Black's kept running while both pages were away.
  const clocks = [
    await seconds(white.page, 'bottom'),
    await seconds(white.page, 'top'),
    await seconds(black.page, 'top'),
    await seconds(black.page, 'bottom'),
  ]
  expect(Math.abs((clocks[0] as number) - (clocks[2] as number))).toBeLessThanOrEqual(1)
  expect(Math.abs((clocks[1] as number) - (clocks[3] as number))).toBeLessThanOrEqual(1)
  expect(clocks[0]).toBeGreaterThan(290)
  expect(clocks[1]).toBeLessThan(290)
  expect(clocks[1]).toBeGreaterThan(275)

  // The game goes on to checkmate.
  await play(white.page, black.page, 'g8f6 f3g5 f6e4 c4f7 e8e7 g5e4 e7f7 d1f3 f7g8 e4g5 d8g5 f3d5', 'b')
  await expect(white.page.locator('.game-result')).toContainText('You win')
  for (const { page: board } of [white, black]) await expect(board.locator('.game-result')).toContainText('Checkmate')
  expect([...white.problems, ...black.problems]).toEqual([])
})

test("the opponent's move shows up in under half a second", async ({ browser, page }) => {
  const { white, black } = await pair(browser, page)
  await play(white.page, black.page, 'e2e4 e7e5')
  const times: number[] = []
  const moves = ['g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6']
  for (const [index, move] of moves.entries()) {
    const [mover, other] = index % 2 ? [black.page, white.page] : [white.page, black.page]
    const to = move.slice(2)
    await tap(mover, move.slice(0, 2))
    const seen = other.evaluate(
      (name) =>
        new Promise<number>((resolve) => {
          const cell = document.querySelector(`.board-grid [data-sq="${name}"]`) as HTMLElement
          const check = () => /last/.test(cell.dataset['state'] ?? '') && resolve(Date.now())
          new MutationObserver(check).observe(cell, { attributes: true })
          check()
        }),
      to,
    )
    const start = Date.now()
    await tap(mover, to)
    times.push((await seen) - start)
  }
  console.log(`opponent's move after ${times.map((time) => `${time} ms`).join(', ')}`)
  for (const time of times) expect(time).toBeLessThan(500)
})

test('a move the server refuses slides back', async ({ browser, page }) => {
  const { white, black } = await pair(browser, page)
  // Stand in for a server that disagrees with this screen.
  await white.page.route('**/functions/v1/play', async (route) => {
    const body = route.request().postDataJSON() as { action: string }
    if (body.action !== 'move') return route.fallback()
    return route.fulfill({ status: 409, json: { refusal: 'illegal' }, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await tapMove(white.page, 'e2', 'e4')
  await expect(white.page.locator('.toast')).toHaveText("That move isn't legal.")
  await expectPiece(white.page, 'e2', 'white pawn')
  await expectPiece(white.page, 'e4', 'empty')
  await white.page.unroute('**/functions/v1/play')
  await play(white.page, black.page, 'd2d4 d7d5')
})

test('a move made while offline arrives once the connection is back', async ({ browser, page }) => {
  const { white, black } = await pair(browser, page)
  await play(white.page, black.page, 'e2e4 e7e5')
  await white.context.setOffline(true)
  await tapMove(white.page, 'g1', 'f3')
  await expect(white.page.locator('.game-title')).toContainText("Can't reach the server")
  await expectPiece(white.page, 'f3', 'white knight')
  await white.context.setOffline(false)
  await expectPiece(black.page, 'f3', 'white knight')
  await expect(white.page.locator('.game-title')).not.toContainText("Can't reach the server")

  // And moves missed while away appear by themselves.
  await black.context.setOffline(true)
  await black.page.waitForTimeout(300)
  await black.context.setOffline(false)
  await play(white.page, black.page, 'b8c6 f1b5', 'b')
})

test('premoves play the moment it is your turn', async ({ browser, page }) => {
  const { white, black } = await pair(browser, page)
  await tapMove(black.page, 'e7', 'e5')
  await expect(square(black.page, 'e5')).toHaveAttribute('data-state', /premove/)
  await expectPiece(black.page, 'e7', 'black pawn')
  await tapMove(white.page, 'e2', 'e4')
  await expectPiece(white.page, 'e5', 'black pawn')
  await expect(square(black.page, 'e5')).not.toHaveAttribute('data-state', /premove/)

  // Tapping elsewhere cancels one, and one that became illegal does nothing.
  await dragMove(black.page, 'b8', 'c6')
  await expect(square(black.page, 'c6')).toHaveAttribute('data-state', /premove/)
  await tap(black.page, 'h5')
  await expect(square(black.page, 'c6')).not.toHaveAttribute('data-state', /premove/)
  await tapMove(black.page, 'f8', 'b4')
  await tapMove(white.page, 'c2', 'c3')
  await expectPiece(white.page, 'b4', 'black bishop')
  await tapMove(black.page, 'b4', 'd2')
  await expectPiece(white.page, 'b4', 'black bishop')
  await tapMove(white.page, 'c3', 'b4')
  await expectPiece(black.page, 'b4', 'white pawn')
  await expect(black.page.locator('.game-title')).toContainText('Your move')
})

test('draw offers, messages, resigning and a rematch with colors swapped', async ({ browser, page }) => {
  const { white, black, link } = await pair(browser, page)
  await expect(white.page.getByRole('button', { name: 'Draw' })).toBeDisabled()
  await play(white.page, black.page, 'e2e4 e7e5')

  await black.page.getByRole('button', { name: 'Say' }).click()
  // A window ignores presses right after it opens, so a double tap can't hit what is under the finger. People take longer.
  await black.page.waitForTimeout(300)
  await black.page.getByRole('button', { name: 'Good luck!' }).click()
  await expect(white.page.locator('.game-top .said')).toHaveText('Good luck!')

  await white.page.getByRole('button', { name: 'Draw' }).click()
  await expect(black.page.locator('.game-top')).toContainText('offers a draw')
  await black.page.getByRole('button', { name: 'Decline' }).click()
  await expect(black.page.getByRole('button', { name: 'Decline' })).toBeHidden()

  await black.page.getByRole('button', { name: 'Resign' }).click()
  await expect(black.page.locator('.game-result')).toHaveCount(0)
  await black.page.getByRole('button', { name: 'Tap to resign' }).click()
  await expect(white.page.locator('.game-result')).toContainText('You win')
  await expect(black.page.locator('.game-result')).toContainText('wins')

  await white.page.getByRole('button', { name: 'Rematch' }).click()
  await expect(white.page.getByRole('button', { name: 'Rematch offered' })).toBeDisabled()
  await black.page.getByRole('button', { name: 'Accept rematch' }).click()
  await expect(white.page).not.toHaveURL(link)
  await expect.poll(() => black.page.url()).toBe(white.page.url())
  await expect(white.page.getByRole('grid')).toHaveAttribute('aria-label', /you play black/)
  await expect(black.page.getByRole('grid')).toHaveAttribute('aria-label', /you play white/)
  await play(black.page, white.page, 'd2d4 d7d5')

  // The agreed draw.
  await black.page.getByRole('button', { name: 'Draw' }).click()
  await white.page.getByRole('button', { name: 'Accept draw' }).click()
  for (const { page: board } of [white, black]) await expect(board.locator('.game-result')).toContainText('Draw')
})

test('shows when the opponent has dropped, and lets the other player claim after a minute', async ({ browser, page }) => {
  const { white, black } = await pair(browser, page)
  await play(white.page, black.page, 'e2e4 e7e5')
  await black.context.close()
  await expect(white.page.locator('.game-top')).toContainText('Away', { timeout: 15_000 })
  await expect(white.page.getByRole('button', { name: 'Claim the win' })).toHaveCount(0)
  // Skip ahead: the server last heard from Black 65 seconds ago.
  sql(`update private.presence set seen_at = now() - interval '65 seconds'
       where game = '${idOf(page)}' and player = (select black from public.games where id = '${idOf(page)}')`)
  await white.page.getByRole('button', { name: 'Claim the win' }).click({ timeout: 25_000 })
  await expect(white.page.locator('.game-result')).toContainText('You win')
})

test('a flag falls on both screens at the same moment', async ({ browser, page }) => {
  const { white, black } = await pair(browser, page, '1+0')
  await play(white.page, black.page, 'e2e4 e7e5')
  sql(`update public.games set turn_started_at = turn_started_at - interval '57 seconds' where id = '${idOf(page)}'`)
  await expect(black.page.locator('.game-result')).toContainText('You win', { timeout: 12_000 })
  await expect(white.page.locator('.game-result')).toContainText('wins')
  await expect(white.page.locator('.game-result')).toContainText(/time/i)
  await expect(white.page.locator('.game-bottom .clock-digits')).toHaveText(/^0[.:]0/)
})

test('"Play people" starts with the quick match, then come friends', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /^Play people/ }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Quick match', 'Invite friends'])
  // A quick match is rated, so it always has a clock. An invitation can do without.
  await expect(page.getByText('No clock', { exact: true })).toHaveCount(0)
  await page.getByText('3+2', { exact: true }).click()
  await page.getByRole('button', { name: 'Find an opponent' }).click()
  await expect(page).toHaveURL(/\/match\?clock=3%2B2$/)
  await expect(page.getByText('Looking for an opponent')).toBeVisible()
  await page.getByRole('button', { name: 'Stop looking' }).click()
  // The window opens in view, however far down the page the button is.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.getByRole('button', { name: 'Invite with a link' }).click()
  const terms = page.locator('dialog[open]')
  await expect(terms.getByText('No clock', { exact: true })).toBeVisible()
  await page.waitForTimeout(400)
  const [box, height] = [await terms.boundingBox(), page.viewportSize()?.height ?? 0]
  expect(box?.y).toBeGreaterThanOrEqual(0)
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(height)
})

test('without the game server, the page says so and offers a game face to face', async ({ page }) => {
  let away = true
  await page.route('**/functions/v1/play', (route) => (away ? route.abort() : route.continue()))
  await page.goto('/people')
  await expect(page.getByRole('heading', { name: "The game server isn't answering" })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Find an opponent' })).toHaveCount(0)
  away = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: 'Find an opponent' })).toBeVisible()
  away = true
  await page.reload()
  await page.getByRole('button', { name: 'Play face to face' }).click()
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page.locator('.board-grid')).toBeVisible()
})

test('quick match pairs two players and moves both ratings', async ({ browser, page }) => {
  const [a, b] = [await sit(browser, page), await sit(browser)]
  const clock = test.info().project.name === 'phone' ? '17+3' : '18+3'
  await a.page.goto(`/match?clock=${encodeURIComponent(clock)}`)
  await expect(a.page.getByText(/Matching ratings from/)).toBeVisible()
  await b.page.goto(`/match?clock=${encodeURIComponent(clock)}`)
  for (const { page: board } of [a, b]) await expect(board.locator('.board-grid')).toBeVisible({ timeout: 10_000 })
  const aIsWhite = /you play white/.test((await a.page.getByRole('grid').getAttribute('aria-label')) ?? '')
  const [white, black] = aIsWhite ? [a, b] : [b, a]
  await expect(white.page.locator('.game-top')).toContainText('(1200)')
  await play(white.page, black.page, 'f2f3 e7e5 g2g4 d8h4')
  await expect(black.page.locator('.game-result')).toContainText('You win')
  await expect(black.page.locator('.game-bottom')).toContainText('(1220)')
  await expect(black.page.locator('.game-bottom')).toContainText('+20')
  await expect(white.page.locator('.game-bottom')).toContainText('(1180)')
  await expect(white.page.getByRole('button', { name: 'New rival' })).toBeVisible()
})

test('after 30 seconds without an opponent, the computer is offered', async ({ page }) => {
  await page.clock.install()
  await page.goto('/match?clock=19%2B7')
  await expect(page.getByText('Looking for an opponent')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play the computer' })).toHaveCount(0)
  await page.clock.runFor(31_000)
  await page.getByRole('button', { name: 'Play the computer' }).click()
  await expect(page.locator('.board-grid')).toBeVisible()
  await expect(page.locator('.clock').first()).toBeVisible()
})

test('a third person and a wrong link get a clear answer', async ({ browser, page }) => {
  const { link } = await pair(browser, page)
  const third = await sit(browser)
  await third.page.goto(link)
  await expect(third.page.getByRole('heading', { name: 'This game is taken' })).toBeVisible()
  await third.page.goto('/play/NOSUCHGAME')
  await expect(third.page.getByText(/doesn't exist/)).toBeVisible()
})

test('everything fits on the screen, and nothing covers the board', async ({ browser, page }) => {
  const { white, black } = await pair(browser, page)
  const clear = async (view: Page) => {
    const board = await view.locator('.board').boundingBox()
    const size = view.viewportSize()
    if (!board || !size) throw new Error('No board')
    const result = await view.evaluate(() => ({
      wide: document.documentElement.scrollWidth - innerWidth,
      tall: document.documentElement.scrollHeight - innerHeight,
      cut: [...document.querySelectorAll<HTMLElement>('.game-deck button, .game-title h1, .game-title p')]
        // The words themselves count. The light around a plank reaches past its edge.
        .filter((item) => {
          const range = document.createRange()
          range.selectNodeContents(item)
          const [words, box] = [range.getBoundingClientRect(), item.getBoundingClientRect()]
          return words.width > 0 && (words.left < box.left - 1 || words.right > box.right + 1)
        })
        .map((item) => item.innerText),
    }))
    expect(result).toEqual({ wide: 0, tall: 0, cut: [] })
    for (const name of ['a1', 'a8', 'h1', 'h8', 'd4', 'e5']) {
      const { x, y } = await center(view, name)
      const top = await view.evaluate(([px, py]) => Boolean(document.elementFromPoint(px as number, py as number)?.closest('.board')), [x, y])
      expect(top, name).toBe(true)
    }
  }
  const sizes = test.info().project.name === 'phone' ? [[360, 740], [360, 640], [320, 568], [740, 360]] : [[1280, 800], [1024, 640]]
  await play(white.page, black.page, 'e2e4 e7e5')
  for (const [width, height] of sizes) {
    await white.page.setViewportSize({ width: width as number, height: height as number })
    await clear(white.page)
  }
  await white.page.getByRole('button', { name: 'Draw' }).click()
  await expect(white.page.getByRole('button', { name: 'Offered' })).toBeVisible()
  await expect(white.page.locator('.game-bottom')).toContainText('offers a draw')
  await clear(white.page)
  await black.page.getByRole('button', { name: 'Decline' }).click()
  await black.page.getByRole('button', { name: 'Resign' }).click()
  for (const [width, height] of sizes) {
    await black.page.setViewportSize({ width: width as number, height: height as number })
    await clear(black.page)
  }
  await black.page.getByRole('button', { name: 'Tap to resign' }).click()
  await black.page.getByRole('button', { name: 'Rematch' }).click()
  await expect(black.page.getByRole('button', { name: 'Rematch offered' })).toBeVisible()
  for (const [width, height] of sizes) {
    await black.page.setViewportSize({ width: width as number, height: height as number })
    await clear(black.page)
  }
})

test('an account carries games, puzzles and looks to another device', async ({ browser, page }) => {
  const [first, second] = [await sit(browser, page), await sit(browser)]
  const name = `eve_${test.info().project.name}_${Date.now().toString(36)}`.slice(0, 20)
  // Some history on the first device, before there is an account.
  await first.page.goto('/face-to-face')
  await first.page.getByRole('button', { name: 'Start game' }).click()
  for (const move of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) await tapMove(first.page, move.slice(0, 2), move.slice(2))
  await expect(first.page.locator('.game-result')).toBeVisible()
  await first.page.evaluate(() => {
    localStorage.setItem('boxwood.stats', JSON.stringify({ levels: { 3: { win: 2, draw: 0, loss: 1 } }, run: 0, counted: null }))
  })
  await first.page.goto('/profile')
  await first.page.getByRole('button', { name: 'Create an account' }).click()
  await first.page.getByLabel('User name').fill('no')
  await first.page.getByLabel('Password').fill('correct horse battery')
  await first.page.getByRole('button', { name: 'Create account' }).click()
  await expect(first.page.getByRole('alert')).toContainText('3 to 20')
  await first.page.getByLabel('User name').fill(name)
  await first.page.getByRole('button', { name: 'Create account' }).click()
  await expect(first.page.locator('#account-title')).toHaveText(name)
  await first.page.goto('/board')
  await first.page.getByRole('button', { name: 'Late arcade' }).click()
  const chosen = Date.now()
  const stored = `select count(*) from public.player_data d join public.players p on p.id = d.player where p.username = '${name}' and d.key = 'theme' and d.data::text ilike '%36415C%'`
  await expect.poll(() => sql(stored), { timeout: 20_000 }).toBe('1')
  test.info().annotations.push({ type: 'sync', description: `the new look reached the server after ${Date.now() - chosen} ms` })
  console.log(`the new look reached the server after ${Date.now() - chosen} ms`)

  await second.page.goto('/profile')
  await second.page.getByRole('button', { name: 'Sign in' }).click()
  await second.page.getByLabel('User name').fill(name)
  await second.page.getByLabel('Password').fill('wrong password')
  await second.page.locator('dialog').getByRole('button', { name: 'Sign in' }).click()
  await expect(second.page.getByRole('alert')).toContainText("don't match")
  await second.page.getByLabel('Password').fill('correct horse battery')
  await second.page.locator('dialog').getByRole('button', { name: 'Sign in' }).click()
  await expect(second.page.locator('#account-title')).toHaveText(name)
  await second.page.getByRole('tab', { name: 'Games' }).click()
  await expect(second.page.locator('.games li')).toHaveCount(1)
  await expect(second.page.locator('.games')).toContainText('Black won by checkmate')
  await second.page.getByRole('tab', { name: 'Statistics' }).click()
  await expect(second.page.locator('.results tr', { hasText: 'Casual' })).toContainText('201')
  await expect.poll(() => second.page.evaluate(() => document.documentElement.style.getPropertyValue('--sq-dark'))).toBe('#36415C')

  // A game deleted on one device goes from the other as well.
  await second.page.getByRole('tab', { name: 'Games' }).click()
  await second.page.getByRole('button', { name: /Delete the game/ }).click()
  await second.page.getByRole('button', { name: 'Delete?' }).click()
  await second.page.waitForTimeout(3500)
  await first.page.goto('/profile/games')
  await expect(first.page.locator('.games li')).toHaveCount(0)
  await first.page.goto('/profile')

  await first.page.getByRole('button', { name: 'Manage account' }).click()
  await first.page.waitForTimeout(300)
  await first.page.getByRole('button', { name: 'Delete account' }).click()
  await first.page.getByRole('button', { name: /Tap again/ }).click()
  await expect(first.page.locator('#account-title')).toHaveText('Playing as a guest')
  expect(sql(`select count(*) from public.players where username = '${name}'`)).toBe('0')
})

test('an account works where anonymous sign-in is switched off', async ({ browser }) => {
  // The hosted project works like this: the server function makes the guest.
  const { page, problems } = await sit(browser)
  await page.route('**/auth/v1/settings', (route) => route.fulfill({ json: { external: { anonymous_users: false } } }))
  const name = `guest_${Date.now().toString(36)}`
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('User name').fill(name)
  await page.getByLabel('Password').fill('correct horse battery')
  // What was typed can be checked before it is sent.
  await page.getByRole('button', { name: 'Show what I typed' }).click()
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.locator('#account-title')).toHaveText(name, { timeout: 15_000 })
  expect(sql(`select count(*) from public.players where username = '${name}'`)).toBe('1')

  // Lessons follow the account to a new device.
  await page.goto('/learn/lesson/stalemate')
  await tapMove(page, 'g2', 'g7')
  await page.getByRole('button', { name: 'Next' }).click()
  await tapMove(page, 'd7', 'd8')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByRole('heading', { name: 'Lesson done' })).toBeVisible()
  await page.waitForTimeout(3500)
  const other = await sit(browser)
  await other.page.route('**/auth/v1/settings', (route) => route.fulfill({ json: { external: { anonymous_users: false } } }))
  await other.page.goto('/profile')
  await other.page.getByRole('button', { name: 'Sign in' }).click()
  await other.page.getByLabel('User name').fill(name)
  await other.page.getByLabel('Password').fill('correct horse battery')
  await other.page.locator('dialog').getByRole('button', { name: 'Sign in' }).click()
  await expect(other.page.locator('#account-title')).toHaveText(name, { timeout: 15_000 })
  await other.page.goto('/learn')
  await expect(other.page.locator('.learn-count')).toContainText('1 of 19 done')
  expect(problems).toEqual([])
  expect(other.problems).toEqual([])
})
