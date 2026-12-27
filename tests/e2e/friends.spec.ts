// Friends on a running Supabase: two or three real browsers that find, challenge and compare each other.
// Build the app with its address (see the README), then set ONLINE=1 to include these tests.
import { execFileSync } from 'node:child_process'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { square, tapMove, watchConsole } from './helpers.ts'

test.skip(!process.env['ONLINE'], 'needs a running Supabase')
test.describe.configure({ mode: 'default' })

const DB = process.env['DB_URL'] ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (query: string): string => execFileSync('psql', [DB, '-qtAc', query], { encoding: 'utf8' }).trim()

interface Person {
  page: Page
  name: string
  problems: string[]
}

let names = 0
const newName = (start: string) => `${start}_${test.info().project.name.slice(0, 2)}${Date.now().toString(36).slice(-6)}${(names += 1)}`
const contexts: BrowserContext[] = []
const device = async (browser: Browser): Promise<Page> => {
  const context = await browser.newContext(test.info().project.use)
  contexts.push(context)
  return context.newPage()
}
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close()
})

const fillAccount = async (page: Page, name: string) => {
  await page.waitForTimeout(250)
  await page.locator('dialog[open]').getByLabel('User name').fill(name)
  await page.locator('dialog[open]').getByLabel('Password', { exact: true }).fill('correct horse battery')
  await page.locator('dialog[open]').getByRole('button', { name: 'Create account' }).click()
}

/** Someone with an account, on a device of their own. */
const person = async (browser: Browser, start: string): Promise<Person> => {
  const page = await device(browser)
  const problems = watchConsole(page)
  const name = newName(start)
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await fillAccount(page, name)
  await expect(page.locator('#account-title')).toHaveText(name, { timeout: 15_000 })
  return { page, name, problems }
}

const id = (who: Person) => sql(`select id from public.players where username = '${who.name}'`)

/** Straight in the database, for the tests that are about something else. */
const befriend = (one: Person, two: Person) =>
  sql(`insert into private.friends (low, high, asked_by, since) select least(a.id, b.id), greatest(a.id, b.id), a.id, now() from public.players a, public.players b where a.username = '${one.name}' and b.username = '${two.name}'`)

const row = (who: Person, name: string) => who.page.locator('.person', { hasText: name })
const clean = (...people: Person[]) => {
  for (const { name, problems } of people) expect(problems, name).toEqual([])
}

const play = async (white: Page, black: Page, moves: string) => {
  let side = white
  for (const move of moves.split(' ')) {
    const other = side === white ? black : white
    await tapMove(side, move.slice(0, 2), move.slice(2, 4))
    await expect(square(other, move.slice(2, 4))).toHaveAttribute('data-state', /last/)
    side = other
  }
}

test('two players find each other, become friends, and one removes the other', async ({ browser }) => {
  test.setTimeout(120_000)
  const [ada, bob] = [await person(browser, 'ada'), await person(browser, 'bob')]
  // What was there before the first look is only counted. A message is for what happens after it.
  const looked = bob.page.waitForResponse((response) => response.url().endsWith('/rpc/social'))
  await bob.page.goto('/')
  await looked
  await ada.page.goto('/')
  await ada.page.getByRole('link', { name: /^Friends/ }).click()
  await ada.page.getByRole('button', { name: 'Find friends' }).click()
  await ada.page.getByLabel('User name').fill(bob.name.toUpperCase().slice(0, 9))
  await row(ada, bob.name).getByRole('button', { name: /^Add/ }).click()
  await expect(row(ada, bob.name).getByRole('button', { name: /^Take back/ })).toBeVisible()

  // Bob hears about it at once, wherever he is, and the menu shows a seal.
  await expect(bob.page.locator('.toast')).toContainText(`${ada.name} would like to be your friend`, { timeout: 10_000 })
  await expect(bob.page.locator('.news-pin')).toHaveText(/1/)
  await bob.page.getByRole('link', { name: /^Friends/ }).click()
  await row(bob, ada.name).getByRole('button', { name: /^Accept/ }).click()
  await expect(ada.page.locator('.toast')).toContainText(`${bob.name} is your friend now`, { timeout: 10_000 })
  await expect(row(ada, bob.name)).toContainText('Friends')

  // Both see that the other one is here.
  await ada.page.getByRole('tab', { name: 'Friends' }).click()
  for (const [me, them] of [[ada, bob], [bob, ada]] as const) await expect(row(me, them.name)).toContainText('Here now', { timeout: 10_000 })

  await row(ada, bob.name).getByRole('link').click()
  await expect(ada.page.locator('.player-who h2')).toHaveText(bob.name)
  await ada.page.getByRole('button', { name: /^More about/ }).click()
  await ada.page.waitForTimeout(250)
  await ada.page.getByRole('button', { name: 'Remove from friends' }).click()
  await ada.page.getByRole('button', { name: 'Remove? Tap again' }).click()
  await expect(ada.page.locator('.player-do').getByRole('button', { name: /^Add/ })).toBeVisible()
  await expect(bob.page.getByText('Play with people you know')).toBeVisible({ timeout: 10_000 })
  clean(ada, bob)
})

test('a challenge leads both to the board, and the result counts between them', async ({ browser }) => {
  test.setTimeout(150_000)
  const [ada, bob] = [await person(browser, 'ada'), await person(browser, 'bob')]
  befriend(ada, bob)
  await bob.page.goto('/settings')
  await ada.page.goto('/friends')
  await row(ada, bob.name).getByRole('button', { name: `Challenge ${bob.name}` }).click()
  const sheet = ada.page.locator('dialog[open]')
  await ada.page.waitForTimeout(250)
  await sheet.getByText('5+0', { exact: true }).click()
  await sheet.getByText('White', { exact: true }).click()
  await sheet.getByText('Rated', { exact: true }).click()
  await sheet.getByRole('button', { name: 'Send the challenge' }).click()
  await expect(sheet).toContainText(`Waiting for ${bob.name}`)
  await expect(sheet).toContainText('5+0, rated. You play White.')

  const bar = bob.page.locator('.social-bar')
  await expect(bar).toContainText('challenges you: 5+0, rated', { timeout: 10_000 })
  await bar.getByRole('button', { name: 'Play' }).click()
  for (const { page } of [ada, bob]) await expect(page.locator('.board-grid')).toBeVisible({ timeout: 10_000 })
  await expect(ada.page.locator('.game-bottom')).toContainText(ada.name)
  await expect(ada.page.locator('.game-top')).toContainText(bob.name)

  await play(ada.page, bob.page, 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7')
  await expect(ada.page.getByRole('heading', { name: 'You win' })).toBeVisible()
  await expect(ada.page.locator('.after-game')).toContainText('Your score: 1 to 0', { timeout: 10_000 })
  await expect(bob.page.locator('.after-game')).toContainText('Your score: 0 to 1', { timeout: 10_000 })

  // The page of the other one: score, kinds of moves, and the game itself.
  await bob.page.goto(`/player/${ada.name}`)
  await expect(bob.page.locator('.score')).toHaveAttribute('aria-label', `You 0, ${ada.name} 1`)
  await bob.page.getByRole('button', { name: 'Review one game' }).click({ timeout: 4000 }).catch(() => {})
  await expect(bob.page.locator('.kinds')).toContainText('Accuracy', { timeout: 60_000 })
  await bob.page.locator('.game-row', { hasText: 'by checkmate' }).click()
  await expect(bob.page).toHaveURL(/\/review\//)
  await expect(bob.page.locator('.board-grid')).toBeVisible()

  // And the leaderboards.
  await ada.page.goto('/friends/leaders')
  await expect(ada.page.locator('.standings')).toContainText(ada.name)
  await ada.page.getByText('Friends', { exact: true }).last().click()
  await ada.page.getByText('Wins', { exact: true }).click()
  await expect(ada.page.locator('.podium li[data-step="1"]')).toContainText(ada.name)
  await expect(ada.page.locator('.podium li[data-step="1"]')).toContainText('1 won')
  await ada.page.getByText('Rating', { exact: true }).click()
  await expect(ada.page.locator('.podium li[data-step="2"]')).toContainText(bob.name)
  clean(ada, bob)
})

test('friends can be challenged from "Play people" too', async ({ browser }) => {
  const names = ['ada', 'bob', 'cleo', 'dan', 'eli', 'fay'] as const
  const [ada, ...others] = await Promise.all(names.map((name) => person(browser, name)))
  for (const other of others) befriend(ada as Person, other)
  const { page, problems } = ada as Person
  await page.goto('/people')
  // The first four, and a way to all of them.
  await expect(page.locator('.person')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'All 5 friends' })).toBeVisible()
  await page.getByRole('button', { name: /^Challenge / }).first().click()
  await page.waitForTimeout(250)
  await page.locator('dialog[open]').getByRole('button', { name: 'Send the challenge' }).click()
  await expect(page.locator('dialog[open]')).toContainText('Waiting for')
  await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'All 5 friends' }).click()
  await expect(page.locator('.person')).toHaveCount(6)
  // From there it is one tap to see who is ahead.
  await page.getByRole('button', { name: 'See who is ahead' }).click()
  await expect(page.getByRole('radio', { name: 'Friends' })).toBeChecked()
  expect(problems).toEqual([])
})

test('saying no, taking back, and a game without a clock that waits', async ({ browser }) => {
  test.setTimeout(150_000)
  const [ada, bob] = [await person(browser, 'ada'), await person(browser, 'bob')]
  befriend(ada, bob)
  await bob.page.goto('/')
  await ada.page.goto(`/player/${bob.name}`)
  const sheet = ada.page.locator('dialog[open]')
  const send = async (clock: string) => {
    await ada.page.locator('.player-do').getByRole('button', { name: 'Challenge' }).click()
    await ada.page.waitForTimeout(250)
    await sheet.getByText(clock, { exact: true }).click()
    await sheet.getByRole('button', { name: 'Send the challenge' }).click()
    await expect(sheet).toContainText('Waiting for')
  }
  await send('3+2')
  await bob.page.locator('.social-bar').getByRole('button', { name: 'Not now' }).click({ timeout: 10_000 })
  await expect(sheet).toContainText("can't play that right now", { timeout: 10_000 })
  await sheet.getByRole('button', { name: 'Close' }).click()
  await ada.page.waitForTimeout(2100)

  await send('3+2')
  await expect(bob.page.locator('.social-bar')).toBeVisible({ timeout: 10_000 })
  await sheet.getByRole('button', { name: 'Take it back' }).click()
  await expect(bob.page.locator('.social-bar')).toHaveCount(0, { timeout: 10_000 })
  await ada.page.waitForTimeout(2100)

  // Without a clock nobody has to be there. Ada goes on to something else.
  await ada.page.locator('.player-do').getByRole('button', { name: 'Challenge' }).click()
  await ada.page.waitForTimeout(250)
  await sheet.getByText('No clock', { exact: true }).click()
  await sheet.getByText('White', { exact: true }).click()
  await sheet.getByRole('button', { name: 'Send the challenge' }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await ada.page.goto('/learn')
  await bob.page.goto('/friends')
  await row(bob, ada.name).first().getByRole('button', { name: `Play ${ada.name}` }).click()
  await expect(bob.page.locator('.board-grid')).toBeVisible({ timeout: 10_000 })
  await ada.page.locator('.social-bar', { hasText: 'Your game is ready' }).getByRole('button', { name: 'Play' }).click({ timeout: 10_000 })
  await tapMove(ada.page, 'e2', 'e4')
  await expect(square(bob.page, 'e4')).toHaveAttribute('data-state', /last/)
  // Both leave. Bob finds the game again by what the menu tells him.
  await ada.page.goto('/')
  await bob.page.goto('/')
  await expect(bob.page.locator('.news-pin')).toHaveText(/1/, { timeout: 10_000 })
  await bob.page.goto('/friends')
  await bob.page.locator('.game-row', { hasText: 'Your move' }).click()
  await tapMove(bob.page, 'e7', 'e5')
  await ada.page.goto('/friends')
  await expect(ada.page.locator('.game-row', { hasText: 'Your move' })).toBeVisible({ timeout: 10_000 })
  clean(ada, bob)
})

test('a link brings someone new to a page, and to a friend', async ({ browser }) => {
  test.setTimeout(120_000)
  const ada = await person(browser, 'ada')
  sql(`update public.players set stats = '{"v":1,"moves":{"games":3,"labels":{"brilliant":2,"good":40}}}' where username = '${ada.name}'`)
  await ada.page.goto('/friends/find')
  const link = await ada.page.getByRole('textbox', { name: 'Link to your page' }).inputValue()
  expect(link).toMatch(new RegExp(`/player/${ada.name}$`))

  const page = await device(browser)
  const problems = watchConsole(page)
  await page.goto(link)
  await expect(page.locator('.player-who h2')).toHaveText(ada.name)
  await page.getByRole('tab', { name: 'Moves' }).click()
  await expect(page.locator('.move-kinds')).toContainText('Brilliant')
  await page.getByRole('button', { name: 'Add as a friend' }).click()
  const name = newName('new')
  await fillAccount(page, name)
  await expect(page.locator('.player-do').getByRole('button', { name: /^Take back/ })).toBeVisible({ timeout: 20_000 })
  await expect(ada.page.locator('.toast')).toContainText(`${name} would like to be your friend`, { timeout: 15_000 })
  expect(problems).toEqual([])
  clean(ada)
})

test('privacy: statistics, being here and a photo show up only for those who may see them', async ({ browser }) => {
  test.setTimeout(150_000)
  const [ada, bob, eve] = [await person(browser, 'ada'), await person(browser, 'bob'), await person(browser, 'eve')]
  befriend(ada, bob)
  await ada.page.getByRole('button', { name: 'Change your picture' }).click()
  await ada.page.waitForTimeout(250)
  await ada.page.getByRole('radio', { name: 'Pirate' }).check()
  await ada.page.locator('input[type=file]').setInputFiles('public/menu/level-6.webp')
  await ada.page.getByRole('button', { name: 'Use this photo' }).click()
  await expect.poll(() => sql(`select count(*) from public.photos where player = '${id(ada)}'`), { timeout: 20_000 }).toBe('1')
  await ada.page.goto('/friends/find')
  await ada.page.locator('.choice', { hasText: 'Friends' }).click()
  await expect.poll(() => sql(`select visibility from public.players where username = '${ada.name}'`)).toBe('friends')

  // A friend sees everything, and the photo.
  await bob.page.goto(`/player/${ada.name}`)
  await expect(bob.page.getByRole('tab', { name: 'Moves' })).toBeVisible()
  await expect(bob.page.locator('.player-head > .picture img')).toHaveAttribute('src', /^data:image\/jpeg/, { timeout: 10_000 })
  await expect(bob.page.locator('.player-who')).toContainText('Here now')
  // Someone else finds the page by its whole name only, without any of that.
  await eve.page.goto('/friends/find')
  await eve.page.getByLabel('User name').fill(ada.name.slice(0, -1))
  await expect(eve.page.locator('.find-found')).toContainText("Nobody's name starts with")
  await eve.page.getByLabel('User name').fill(ada.name)
  await row(eve, ada.name).getByRole('link').click()
  await expect(eve.page.getByText("doesn't show statistics to everyone")).toBeVisible()
  await expect(eve.page.getByRole('tab', { name: 'Moves' })).toHaveCount(0)
  await expect(eve.page.locator('.player-head > .picture img')).toHaveAttribute('src', '/faces/pirate.webp')
  await expect(eve.page.locator('.player-who')).not.toContainText('Here')

  // Blocking works both ways, without a word.
  await eve.page.goto(`/player/${bob.name}`)
  await eve.page.locator('.player-do').getByRole('button', { name: /^Add/ }).click()
  await bob.page.goto('/friends')
  await expect(row(bob, eve.name)).toBeVisible({ timeout: 10_000 })
  await bob.page.goto(`/player/${eve.name}`)
  await bob.page.getByRole('button', { name: /^More about/ }).click()
  await bob.page.waitForTimeout(250)
  await bob.page.getByRole('button', { name: `Block ${eve.name}` }).click()
  await bob.page.getByRole('button', { name: 'Block? Tap again' }).click()
  await expect(bob.page.locator('.player-do').getByRole('button', { name: /^Unblock/ })).toBeVisible()
  await eve.page.goto(`/player/${bob.name}`)
  await expect(eve.page.getByText('Nobody is called')).toBeVisible()
  clean(ada, bob, eve)
})

test('a photo follows its owner to another device, and leaves both when it is removed', async ({ browser }) => {
  test.setTimeout(120_000)
  const ada = await person(browser, 'ada')
  await ada.page.getByRole('button', { name: 'Change your picture' }).click()
  await ada.page.waitForTimeout(250)
  await ada.page.locator('input[type=file]').setInputFiles('public/menu/level-3.webp')
  await ada.page.getByRole('button', { name: 'Use this photo' }).click()
  await expect.poll(() => sql(`select count(*) from public.photos where player = '${id(ada)}'`), { timeout: 20_000 }).toBe('1')

  // The other device had a photo of its own from a guest. The account's one wins.
  const page = await device(browser)
  await page.goto('/profile')
  const picture = page.locator('.picture-button img')
  await page.getByRole('button', { name: 'Change your picture' }).click()
  await page.waitForTimeout(250)
  await page.locator('input[type=file]').setInputFiles('public/menu/level-8.webp')
  await page.getByRole('button', { name: 'Use this photo' }).click()
  const guest = await picture.getAttribute('src')
  await page.getByRole('button', { name: /^Sign in/ }).click()
  await page.waitForTimeout(250)
  await page.locator('dialog[open]').getByLabel('User name').fill(ada.name)
  await page.locator('dialog[open]').getByLabel('Password', { exact: true }).fill('correct horse battery')
  await page.locator('dialog[open]').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('#account-title')).toHaveText(ada.name, { timeout: 15_000 })
  const theirs = await ada.page.locator('.picture-button img').getAttribute('src')
  expect(theirs).not.toBe(guest)
  await expect(picture).toHaveAttribute('src', theirs as string, { timeout: 20_000 })

  await page.getByRole('button', { name: 'Change your picture' }).click()
  await page.waitForTimeout(250)
  await page.getByRole('button', { name: 'Remove' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect.poll(() => sql(`select count(*) from public.photos where player = '${id(ada)}'`), { timeout: 20_000 }).toBe('0')
  await ada.page.reload()
  await expect(ada.page.locator('.picture-button img')).toHaveAttribute('src', '/faces/pawn.webp', { timeout: 20_000 })
  clean(ada)
})

test('visitors without an account see the leaderboard, and why friends need one', async ({ browser }) => {
  const page = await device(browser)
  const problems = watchConsole(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'Leaders' }).click()
  await expect(page.locator('.podium')).toBeVisible()
  await expect(page.locator('.standings')).not.toHaveAttribute('aria-busy', 'true', { timeout: 10_000 })
  await page.getByText('Friends', { exact: true }).last().click()
  await expect(page.getByRole('heading', { name: 'Compare yourself with friends' })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('link', { name: 'Friends', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Friends need an account' })).toBeVisible()
  // Looking around doesn't make a guest of anyone.
  expect(await page.evaluate(() => localStorage.getItem('boxwood.session'))).toBeNull()
  expect(problems).toEqual([])
})

for (const look of ['light', 'dark'] as const) {
  test(`the pages about friends pass the accessibility checks in ${look} mode`, async ({ browser }) => {
    test.setTimeout(180_000)
    const [ada, bob, eve] = [await person(browser, 'ada'), await person(browser, 'bob'), await person(browser, 'eve')]
    befriend(ada, bob)
    const stats = JSON.stringify({ v: 1, games: { all: { win: 9, draw: 2, loss: 4 }, white: { win: 5, draw: 1, loss: 1 }, black: { win: 4, draw: 1, loss: 3 }, bestRun: 4 }, moves: { games: 5, labels: { brilliant: 1, great: 4, good: 60, best: 80, blunder: 3 }, accuracy: 81, white: 83, black: 79, lately: [[Date.now() - 9e7, 80], [Date.now(), 84]] }, puzzles: { rating: 1500, rated: 9, best: 1520, solved: 40, failed: 9, rush: 12, streak: 6, history: [[Date.now() - 9e7, 1400], [Date.now(), 1500]] }, openings: { w: [['Italian Game', 3, 0, 1]] }, levels: { 1: { win: 2 } }, trophies: { won: { winner: 2, rush: 1 } } })
    sql(`update public.players set stats = '${stats}', rating = 1300, rated_games = 8 where username = '${bob.name}'`)
    for (const [index, winner] of (['w', 'b', null] as const).entries())
      sql(`insert into public.games (code, status, rated, white, black, white_name, black_name, white_rating, black_rating, white_change, black_change, winner, reason, moves, ply, initial_ms, increment_ms, finished_at) values (private.new_code(), 'finished', true, '${id(ada)}', '${id(bob)}', 'a', 'b', 1200, 1200, 5, -5, ${winner ? `'${winner}'` : 'null'}, '${winner ? 'resignation' : 'agreement'}', 'e2e4 e7e5 g1f3', 3, 300000, 0, now() - interval '${index} hours')`)
    const { page } = ada
    await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' })
    const check = async (name: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
      expect(violations.map(({ id: rule, nodes }) => `${name}: ${rule} on ${nodes.slice(0, 3).map((node) => node.target.join(' ')).join(', ')}`)).toEqual([])
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('button, a, select, input:not([type="radio"]):not([type="checkbox"]), summary')]
          .filter((item) => item.offsetParent && !item.closest('p') && !item.matches('[tabindex="-1"]'))
          .map((item) => ({ item, box: item.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0 && (box.width < 43.5 || box.height < 43.5))
          .map(({ item, box }) => `${item.getAttribute('aria-label') ?? item.textContent?.trim()} ${Math.round(box.width)}x${Math.round(box.height)}`),
      )
      expect(small, name).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} runs over sideways`).toBeLessThanOrEqual(0)
    }
    await eve.page.goto(`/player/${ada.name}`)
    await eve.page.locator('.player-do').getByRole('button', { name: /^Add/ }).click()
    await bob.page.goto(`/player/${ada.name}`)
    await bob.page.locator('.player-do').getByRole('button', { name: 'Challenge' }).click()
    await bob.page.waitForTimeout(250)
    await bob.page.getByRole('button', { name: 'Send the challenge' }).click()
    for (const path of ['/friends', '/friends/find', '/leaders?with=friends', '/people', `/player/${bob.name}`, `/player/${bob.name}/results`, `/player/${bob.name}/moves`, `/player/${bob.name}/rating`, `/player/${bob.name}/puzzles`, `/player/${ada.name}`, '/player/nobody_at_all']) {
      await page.goto(path)
      await page.locator('.box').nth(path.startsWith('/player/nobody') ? 0 : 1).waitFor()
      await page.waitForTimeout(700)
      await check(path)
    }
    await page.goto(`/player/${bob.name}`)
    await page.locator('.player-do').getByRole('button', { name: 'Challenge' }).click()
    await page.waitForTimeout(400)
    await check('the challenge window')
  })
}
