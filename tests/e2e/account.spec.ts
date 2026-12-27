// Accounts on a running Supabase: several devices, bad connections and shared computers.
// Build the app with its address (see the README), then set ONLINE=1 to include these tests.
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { tapMove } from './helpers.ts'

test.skip(!process.env['ONLINE'], 'needs a running Supabase')
test.describe.configure({ mode: 'default' })

const DB = process.env['DB_URL'] ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (query: string): string => execFileSync('psql', [DB, '-qtAc', query], { encoding: 'utf8' }).trim()

const PASSWORD = 'correct horse battery'
const newName = (start: string) => `${start}_${test.info().project.name.slice(0, 2)}_${Date.now().toString(36)}`
const players = () => Number(sql('select count(*) from public.players'))
const stored = (name: string, key: string, field: string) =>
  sql(`select d.data #>> '{${field}}' from public.player_data d join public.players p on p.id = d.player where p.username = '${name}' and d.key = '${key}'`)

const devices: BrowserContext[] = []
const newDevice = async (browser: Browser): Promise<Page> => {
  const context = await browser.newContext(test.info().project.use)
  devices.push(context)
  return await context.newPage()
}
test.afterEach(async () => {
  for (const context of devices.splice(0)) await context.close()
})

const fill = async (page: Page, name: string, password: string) => {
  await page.locator('dialog').getByLabel('User name').fill(name)
  await page.locator('dialog').getByLabel('Password', { exact: true }).fill(password)
}
const isIn = async (page: Page, name: string) => {
  await expect(page.locator('dialog')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.locator('#account-title')).toHaveText(name)
}
const create = async (page: Page, name: string) => {
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await fill(page, name, PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await isIn(page, name)
}
const signIn = async (page: Page, name: string, password = PASSWORD) => {
  await page.goto('/profile')
  await page.getByRole('button', { name: /^Sign in/ }).click()
  await fill(page, name, password)
  await page.locator('dialog').getByRole('button', { name: 'Sign in' }).click()
}
const manage = async (page: Page, what: string) => {
  await page.getByRole('button', { name: 'Manage account' }).click()
  await page.waitForTimeout(300)
  await page.locator('dialog').getByRole('button', { name: what }).click()
}
/** The page starts again after signing out, and says so once it is back. */
const signOut = async (page: Page) => {
  await manage(page, 'Sign out')
  await page.locator('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('.toast')).toContainText('safe in your account', { timeout: 15_000 })
  await expect(page.locator('#account-title')).toHaveText('Playing as a guest')
}
const isSaved = (page: Page) => expect(page.locator('.account')).toContainText('Everything on this device is saved in your account', { timeout: 15_000 })
const darkSquares = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue('--sq-dark'))

const playMate = async (page: Page) => {
  await page.goto('/face-to-face')
  await page.getByRole('button', { name: 'Start game' }).click()
  for (const move of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) await tapMove(page, move.slice(0, 2), move.slice(2))
  await expect(page.locator('.game-result')).toBeVisible()
}

test('a look picked while the account is still loading stays', async ({ browser }) => {
  const [first, second, name] = [await newDevice(browser), await newDevice(browser), newName('look')]
  await create(first, name)
  await isSaved(first)
  await signIn(second, name)
  await isIn(second, name)
  await second.goto('/board')
  await second.getByRole('button', { name: 'Greenhouse' }).click()
  await expect.poll(() => stored(name, 'theme', 'theme,dark'), { timeout: 15_000 }).toBe((await darkSquares(second)).toUpperCase())
  // The first device opens again on a slow connection, and its player is quicker.
  await first.route('**/rest/v1/player_data*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    await route.continue().catch(() => {})
  })
  // The list has arrived, and the look itself is on its way.
  const reading = first.waitForRequest((request) => request.url().includes('player_data') && decodeURIComponent(request.url()).includes('select=key,data'))
  await first.goto('/board')
  await reading
  await first.getByRole('button', { name: 'Late arcade' }).click()
  await expect.poll(() => stored(name, 'theme', 'theme,dark'), { timeout: 20_000 }).toBe('#36415C')
  expect(await darkSquares(first)).toBe('#36415C')
})

test('losing the connection for a while never turns an account into a guest', async ({ browser }) => {
  test.setTimeout(120_000)
  const [page, name] = [await newDevice(browser), newName('trip')]
  await create(page, name)
  await isSaved(page)
  const before = players()
  // The session needs renewing, and exactly that fails.
  await page.route('**/auth/v1/token*', (route) => route.abort())
  await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('boxwood.session') as string) as { expires_at: number }
    localStorage.setItem('boxwood.session', JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }))
  })
  await page.goto('/profile')
  await expect(page.locator('.account')).toContainText("aren't in your account yet", { timeout: 60_000 })
  await expect(page.locator('#account-title')).toHaveText(name)
  expect(players()).toBe(before)
  await page.unroute('**/auth/v1/token*')
  await page.reload()
  await isSaved(page)
  await expect(page.locator('#account-title')).toHaveText(name)
  expect(players()).toBe(before)
})

test('on a shared computer, nothing of one account ends up in the next', async ({ browser }) => {
  const [page, ada, bob] = [await newDevice(browser), newName('ada'), newName('bob')]
  await playMate(page)
  await create(page, ada)
  await page.getByRole('button', { name: 'Change your picture' }).click()
  await page.waitForTimeout(250)
  await page.getByRole('radio', { name: 'Astronaut' }).check()
  await page.getByRole('button', { name: 'Done' }).click()
  await isSaved(page)
  await signOut(page)
  await expect(page.locator('.picture-button img')).toHaveAttribute('src', '/faces/pawn.webp')
  await page.goto('/profile/games')
  await expect(page.locator('.games li')).toHaveCount(0)
  await create(page, bob)
  await isSaved(page)
  expect(sql(`select count(*) from public.player_data d join public.players p on p.id = d.player where p.username = '${bob}' and d.key like 'game:%'`)).toBe('0')
  // And everything is back for the first one.
  await signOut(page)
  await signIn(page, ada)
  await isIn(page, ada)
  await expect(page.locator('.picture-button img')).toHaveAttribute('src', '/faces/astronaut.webp')
  await page.goto('/profile/games')
  await expect(page.locator('.games li')).toHaveCount(1)
})

test('signing out without a connection asks first, and can keep everything here', async ({ browser }) => {
  const [page, name] = [await newDevice(browser), newName('off')]
  await playMate(page)
  await create(page, name)
  await isSaved(page)
  await page.route('**/rest/v1/**', (route) => route.abort())
  await manage(page, 'Sign out')
  await page.locator('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('dialog')).toContainText("can't be reached", { timeout: 20_000 })
  await page.getByRole('button', { name: 'Sign out and keep everything here' }).click()
  await expect(page.locator('#account-title')).toHaveText('Playing as a guest')
  await page.goto('/profile/games')
  await expect(page.locator('.games li')).toHaveCount(1)
})

test('a new password shuts out the old one, and other devices hear about it', async ({ browser }) => {
  const [first, second, name] = [await newDevice(browser), await newDevice(browser), newName('key')]
  await create(first, name)
  await signIn(second, name)
  await isIn(second, name)
  await isSaved(second)
  await manage(first, 'Change password')
  await first.getByLabel('New password', { exact: true }).fill('short')
  await first.getByRole('button', { name: 'Save the new password' }).click()
  await expect(first.getByRole('alert')).toContainText('at least 8')
  await first.getByLabel('New password', { exact: true }).fill('a much better password')
  await first.getByRole('button', { name: 'Save the new password' }).click()
  await isIn(first, name)
  await isSaved(first)
  // The other device's session is over once it needs renewing.
  await second.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('boxwood.session') as string) as { expires_at: number }
    localStorage.setItem('boxwood.session', JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }))
  })
  await second.goto('/profile')
  await expect(second.locator('#account-title')).toHaveText("You've been signed out", { timeout: 15_000 })
  await second.getByRole('button', { name: 'Sign in again' }).click()
  await expect(second.locator('dialog').getByLabel('User name')).toHaveValue(name)
  await second.locator('dialog').getByLabel('Password', { exact: true }).fill(PASSWORD)
  await second.locator('dialog').getByRole('button', { name: 'Sign in' }).click()
  await expect(second.getByRole('alert')).toContainText("don't match")
  await second.locator('dialog').getByLabel('Password', { exact: true }).fill('a much better password')
  await second.locator('dialog').getByRole('button', { name: 'Sign in' }).click()
  await isIn(second, name)
  await isSaved(second)
})

test('trying again after a lost answer signs in, instead of calling the name taken', async ({ browser }) => {
  const [page, stranger, name] = [await newDevice(browser), await newDevice(browser), newName('echo')]
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Create an account' }).click()
  // Spaces and capitals are turned into something that works while typing.
  await fill(page, name.replace('_', ' ').toUpperCase(), PASSWORD)
  await expect(page.locator('dialog').getByLabel('User name')).toHaveValue(name)
  await page.route('**/functions/v1/account', async (route) => {
    if (!route.request().postData()?.includes('register')) return route.continue()
    await route.fetch()
    await route.abort()
  })
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toContainText("Can't reach the server")
  await page.unroute('**/functions/v1/account')
  await page.getByRole('button', { name: 'Create account' }).click()
  await isIn(page, name)
  await expect(page.locator('.toast')).toContainText(`Signed in as ${name}`)
  // Somebody else with another password still hears that the name is taken.
  await stranger.goto('/profile')
  await stranger.getByRole('button', { name: 'Create an account' }).click()
  await fill(stranger, name, 'something else entirely')
  await stranger.getByRole('button', { name: 'Create account' }).click()
  await expect(stranger.getByRole('alert')).toContainText('That name is taken')
})
