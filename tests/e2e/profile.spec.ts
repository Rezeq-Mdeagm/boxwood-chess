import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { expectPiece, playAll, startLocal, tapMove, watchConsole } from './helpers.ts'

const PGN = `[Event "Test"]
[White "Ada"]
[Black "Bo"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O 1-0

[Event "Second"]
[White "Cy"]
[Black "Di"]
[Result "1/2-1/2"]

1. d4 d5 2. c4 1/2-1/2`

test('imports a game, a file of games and a position', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/import')
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.getByRole('alert')).toHaveText('Paste a game or a position first.')
  await page.getByLabel(/Paste a game/).fill('1. e4 e5 2. Ke3')
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.getByRole('alert')).toContainText("isn't legal")

  await page.getByLabel(/Paste a game/).fill(PGN.split('\n\n[Event "Second"]')[0] as string)
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.locator('.game-title h1')).toHaveText('Ada vs Bo')

  await page.goto('/import')
  await page.getByLabel('Or choose a file').setInputFiles({ name: 'games.pgn', mimeType: 'text/plain', buffer: Buffer.from(PGN) })
  await expect(page.getByLabel(/Paste a game/)).toHaveValue(/Second/)
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.locator('.toast')).toHaveText('2 games imported')
  await expect(page.locator('.games li')).toHaveCount(3)
  await expect(page.locator('.games')).toContainText('White won')
  await expect(page.locator('.games')).toContainText('Draw')

  await page.goto('/import')
  await page.getByLabel(/Paste a game/).fill('8/P7/8/8/8/8/8/k1K5 w - - 0 1')
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page).toHaveURL(/\/explore/)
  await expectPiece(page, 'a7', 'white pawn')
  expect(problems).toEqual([])
})

test('copied and saved games can be read back', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await startLocal(page)
  await playAll(page, 'e2e4 c7c5 g1f3')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Copy game (PGN)' }).click()
  const pgn = await page.evaluate(() => navigator.clipboard.readText())
  expect(pgn).toContain('1. e4 c5 2. Nf3')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Copy position (FEN)' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2')
  await page.getByRole('button', { name: 'More' }).click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save game to a file' }).click()])
  expect(download.suggestedFilename()).toMatch(/\.pgn$/)
  expect(readFileSync(await download.path(), 'utf8')).toBe(pgn)
  await page.goto('/import')
  await page.getByLabel(/Paste a game/).fill(pgn)
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.locator('.moves-list')).toContainText('Nf3')
})

test('the profile keeps every game, and an unfinished one can go on', async ({ page }) => {
  await startLocal(page)
  await playAll(page, 'f2f3 e7e5 g2g4 d8h4')
  await startLocal(page)
  await playAll(page, 'e2e4 e7e5')
  await startLocal(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.getByRole('tab', { name: 'Games' }).click()
  await expect(page.locator('.games li')).toHaveCount(2)
  await expect(page.locator('.games')).toContainText('Black won by checkmate')
  await page.locator('.game-row', { hasText: 'Not finished' }).click()
  await expect(page).toHaveURL(/\/game$/)
  await expectPiece(page, 'e5', 'black pawn')
  await playAll(page, 'g1f3')

  await page.goto('/profile/games')
  await page.locator('.games li', { hasText: 'checkmate' }).getByRole('button', { name: /Delete the game/ }).click()
  await page.getByRole('button', { name: 'Delete?' }).click()
  await expect(page.locator('.games li')).toHaveCount(1)
})

test('settings are kept, and take effect at once', async ({ page }) => {
  await page.goto('/settings')
  await page.getByText('Dark', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-look', 'dark')
  await page.getByLabel('Your name').fill('  Ada   Lovelace ')
  await page.getByRole('switch', { name: 'Sounds' }).uncheck()
  await expect(page.getByLabel('Volume')).toBeDisabled()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-look', 'dark')
  await expect(page.getByLabel('Your name')).toHaveValue('Ada Lovelace')
  await expect(page.getByRole('switch', { name: 'Sounds' })).not.toBeChecked()

  // Everything can be erased again.
  await page.getByRole('button', { name: 'Erase everything on this device' }).click()
  await page.getByRole('button', { name: /Tap again/ }).click()
  await expect(page).toHaveURL(/\/$/)
  expect(await page.evaluate(() => localStorage.getItem('boxwood.settings'))).toBeNull()
})

test('credits name Stockfish, its license and its source', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Credits and licenses' }).click()
  await expect(page.getByRole('heading', { name: /Stockfish/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'this browser build' })).toHaveAttribute('href', 'https://github.com/nmrugg/stockfish.js')
  const license = await page.request.get(await page.getByRole('link', { name: 'the full license' }).evaluate((link: HTMLAnchorElement) => link.href))
  expect(await license.text()).toContain('GNU GENERAL PUBLIC LICENSE')
})

test('a finished game shows up in the statistics, the trophies and the goals of the day', async ({ page }) => {
  const problems = watchConsole(page)
  // One move before the scholar's mate, against the first level.
  await page.addInitScript(() => {
    if (localStorage.getItem('boxwood.current')) return
    const now = Date.now()
    const game = {
      id: 'scholar', mode: 'computer', createdAt: now, updatedAt: now, pgn: '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 *', ply: 6, level: 1, human: 'w', helped: false,
      players: { w: 'You', b: 'Level 1, First steps' }, control: null, clock: null, clockHistory: [], outcome: null,
    }
    localStorage.setItem('boxwood.current', JSON.stringify(game))
  })
  await page.goto('/profile/stats')
  await expect(page.getByText('Finish a game against the computer or online')).toBeVisible()
  await page.goto('/game')
  await tapMove(page, 'h5', 'f7')
  await expect(page.getByRole('heading', { name: 'You win' })).toBeVisible()
  // Winner, crown collector and short work, all at once.
  await expect(page.locator('.toast')).toContainText('new trophies', { timeout: 10_000 })

  await page.goto('/')
  await expect(page.getByRole('link', { name: /^Today: 1 of 3 goals done/ })).toBeVisible()
  await page.getByRole('link', { name: /^Today/ }).click()
  await expect(page.locator('.goals li[data-done]')).toHaveCount(1)
  await expect(page.locator('.trophies')).toContainText('Short work')

  await page.getByRole('tab', { name: 'Statistics' }).click()
  await expect(page.locator('.stats')).toContainText('1 won, 0 drawn, 0 lost')
  await expect(page.locator('.openings-table')).toContainText("Bishop's Opening")
  await expect(page.locator('.stats')).toContainText('Checkmate')
  await expect(page.locator('.results tr', { hasText: 'First steps' })).toContainText('100')

  await page.getByRole('tab', { name: 'Trophies' }).click()
  await expect(page.locator('.trophy[data-won]')).toHaveCount(3)
  // Deleting the game empties the statistics, but a trophy stays won.
  await page.getByRole('tab', { name: 'Games' }).click()
  await page.getByRole('button', { name: /Delete the game/ }).click()
  await page.getByRole('button', { name: 'Delete?' }).click()
  await expect(page.locator('.games li')).toHaveCount(0)
  await page.getByRole('tab', { name: 'Trophies' }).click()
  await expect(page.locator('.trophy[data-won]')).toHaveCount(3)
  expect(problems).toEqual([])
})

test('every kind of move is counted, by itself after a game and on request for older ones', async ({ page }) => {
  test.setTimeout(90_000)
  const problems = watchConsole(page)
  await page.goto('/')
  await page.evaluate(() => {
    const moves = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6']
    const pgn = `1. ${moves[0]} ${moves[1]} 2. ${moves[2]} ${moves[3]} 3. ${moves[4]} ${moves[5]} *`
    localStorage.setItem('boxwood.current', JSON.stringify({ id: 'mate-in-one', mode: 'computer', createdAt: Date.now(), updatedAt: Date.now(), pgn, ply: 6, players: { w: 'You', b: 'Level 1' }, control: null, clock: null, clockHistory: [], outcome: null, level: 1, human: 'w' }))
  })
  await page.goto('/game')
  await tapMove(page, 'h5', 'f7')
  await expect(page.getByRole('heading', { name: 'You win' })).toBeVisible()
  await page.goto('/profile/stats/moves')
  // The four moves with White: the review of the last game started by itself, or starts here.
  await page.getByRole('button', { name: 'Review it' }).click({ timeout: 2500 }).catch(() => {})
  await expect(page.locator('.stats')).toContainText('4 moves of yours, from one reviewed game', { timeout: 60_000 })
  await expect(page.locator('.move-kinds li')).toHaveCount(9)
  const counted = await page.locator('.move-kind-count strong').allInnerTexts()
  expect(counted.reduce((sum, count) => sum + Number(count), 0)).toBe(4)
  await expect(page.getByText("been reviewed")).toHaveCount(0)
  await page.getByRole('tab', { name: 'Rating' }).click()
  await expect(page).toHaveURL(/stats\/rating$/)
  await expect(page.locator('.stats')).toContainText('Your first saved game is from')
  expect(problems).toEqual([])
})

test('a picture or a photo can be chosen, and stays', async ({ page }) => {
  const problems = watchConsole(page)
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Change your picture' }).click()
  await expect(page.getByRole('radio')).toHaveCount(24)
  await page.waitForTimeout(250)
  await page.getByRole('radio', { name: 'Astronaut' }).check()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.reload()
  await expect(page.locator('.picture-button img')).toHaveAttribute('src', '/faces/astronaut.webp')
  await page.getByRole('button', { name: 'Change your picture' }).click()
  const file = page.locator('input[type=file]')
  await file.setInputFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') })
  await expect(page.getByRole('alert')).toContainText("isn't a picture")
  await file.setInputFiles('public/menu/level-6.webp')
  await page.getByRole('slider', { name: 'Zoom' }).fill('200')
  await page.getByRole('button', { name: 'Use this photo' }).click()
  await page.reload()
  await expect(page.locator('.picture-button img')).toHaveAttribute('src', /^data:image\/jpeg/)
  await page.getByRole('button', { name: 'Change your picture' }).click()
  await page.waitForTimeout(250)
  await page.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.picture-button img')).toHaveAttribute('src', '/faces/astronaut.webp')
  expect(problems).toEqual([])
})
