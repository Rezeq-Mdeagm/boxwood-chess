// @vitest-environment jsdom
// Several devices with one account, and a server that can be slow, unreachable or changed by someone else.
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SavedGame } from '../../src/state/archive.ts'

type Row = { key: string; data: unknown; updated_at: string }

/** Stands in for the account's tables. It stamps every change with its own clock, like the real one. */
class Server {
  rows = new Map<string, Row>()
  games: Record<string, unknown>[] = []
  /** Who the devices are signed in as. "offline" when the session can't be checked. */
  session: string | null = 'player-1'
  reachable = true
  writes: string[][] = []
  /** Runs while an answer is on its way, which is when people keep tapping. */
  meanwhile: ((what: string) => void | Promise<void>) | null = null
  private clock = Date.parse('2026-12-27T00:00:00Z')

  put(key: string, data: unknown) {
    this.clock += 1000
    // The database returns fields in its own order.
    const shuffled = JSON.parse(JSON.stringify(data), (_name, value: unknown) =>
      value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).reverse()) : value,
    ) as unknown
    const row = { key, data: shuffled, updated_at: new Date(this.clock).toISOString() }
    this.rows.set(key, row)
    return row
  }

  async answer(what: string, make: () => unknown) {
    await new Promise((resolve) => setImmediate(resolve))
    if (!this.reachable) return { data: null, error: { code: '', message: 'Failed to fetch' } }
    const data = make()
    await this.meanwhile?.(what)
    return this.reachable ? { data, error: null } : { data: null, error: { code: '', message: 'Failed to fetch' } }
  }

  from(table: string) {
    const server = this
    let [columns, keys, after, act] = ['', null as readonly string[] | null, '', 'read']
    let rows: { key: string; data: unknown }[] = []
    const run = () => {
      if (table === 'games') return server.answer('games', () => server.games.filter((game) => (game['finished_at'] as string) > after))
      if (act === 'delete')
        return server.answer('delete', () => {
          for (const key of keys ?? []) server.rows.delete(key)
          return null
        })
      if (act === 'upsert')
        return server.answer('write', () => {
          server.writes.push(rows.map((row) => row.key))
          return rows.map((row) => server.put(row.key, row.data)).map(({ key, updated_at }) => ({ key, updated_at }))
        })
      return server.answer(columns.includes('data') ? 'entries' : 'list', () => [...server.rows.values()].filter((row) => !keys || keys.includes(row.key)).map((row) => structuredClone(row)))
    }
    const query = {
      select: (what: string) => ((columns = what), query),
      upsert: (list: typeof rows) => ((act = 'upsert'), (rows = JSON.parse(JSON.stringify(list)) as typeof rows), query),
      delete: () => ((act = 'delete'), query),
      eq: () => query,
      in: (_column: string, list: readonly string[]) => ((keys = list), query),
      gt: (_column: string, value: string) => ((after = value), query),
      order: () => query,
      limit: () => query,
      then: (done: (value: unknown) => unknown, failed: (error: unknown) => unknown) => run().then(done, failed),
    }
    return query
  }
}

const world = vi.hoisted(() => ({ server: null as unknown }))
const server = () => world.server as Server
vi.mock('../../src/online/client.ts', async (load) => {
  const actual = await load<typeof import('../../src/online/client.ts')>()
  return {
    ...actual,
    supabase: async () => server(),
    currentPlayer: async () => {
      const { session, reachable } = server()
      if (session === 'offline' || !reachable) throw new actual.OnlineError('offline')
      return session ? { id: session, token: 'token' } : null
    },
  }
})

const storage = (): Storage => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, String(value)),
    removeItem: (key) => void map.delete(key),
    clear: () => map.clear(),
    key: (index) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
}

const load = async () => ({
  sync: await import('../../src/online/sync.ts'),
  account: await import('../../src/online/account-state.ts'),
  settings: (await import('../../src/state/settings.ts')).useSettings,
  look: await import('../../src/state/theme-store.ts'),
  puzzles: await import('../../src/puzzles/puzzle-store.ts'),
  learn: await import('../../src/learn/learn-store.ts'),
  archive: await import('../../src/state/archive.ts'),
  board: await import('../../src/state/game-store.ts'),
})
type App = Awaited<ReturnType<typeof load>>

const opened: { run: <T>(what: (app: App) => T) => T }[] = []

/** A phone or computer with its own storage. `reopen` closes the app and starts it again. */
const newDevice = async () => {
  const [local, database] = [storage(), new IDBFactory()]
  const pick = () => {
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('indexedDB', database)
  }
  let app: App
  const reopen = async () => {
    pick()
    vi.resetModules()
    app = await load()
  }
  await reopen()
  const device = {
    local,
    reopen,
    /** Everything the app does here uses this device's storage. */
    run: <T>(what: (app: App) => T): T => {
      pick()
      return what(app)
    },
    signIn: () => device.run((it) => it.sync.startSync('player-1')),
    start: () => device.run((it) => it.sync.startSync()),
    sync: () => device.run((it) => it.sync.syncNow()),
    ids: async () => ((await device.run((it) => it.archive.readArchive())) ?? []).map((game) => game.id).sort(),
  }
  opened.push(device)
  return device
}

const game = (id: string, updatedAt: number, more: Partial<SavedGame> = {}): SavedGame => ({
  id,
  mode: 'computer',
  createdAt: updatedAt,
  updatedAt,
  pgn: '1. e4 e5 *',
  ply: 2,
  players: { w: 'You', b: 'Level 3' },
  control: null,
  clock: null,
  clockHistory: [],
  outcome: null,
  level: 3,
  human: 'w',
  ...more,
})

beforeEach(() => {
  world.server = new Server()
})
afterEach(() => {
  for (const device of opened.splice(0)) device.run((it) => it.sync.stopSync())
  vi.unstubAllGlobals()
})

describe('signing in on a second device', () => {
  it('brings settings, look, puzzles, lessons and games along, and joins what was there', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    await phone.run(async (it) => {
      it.settings.getState().set({ level: 6 })
      it.puzzles.setPuzzleStats({ solved: 40, seen: ['aaaaa'] })
      it.learn.finishLesson('rook', 3)
      await it.archive.saveToArchive(game('on-the-phone', 100))
    })
    await phone.signIn()
    await laptop.run(async (it) => {
      it.settings.getState().set({ level: 2 })
      it.puzzles.setPuzzleStats({ solved: 3, seen: ['bbbbb'] })
      await it.archive.saveToArchive(game('on-the-laptop', 200))
    })
    await laptop.signIn()
    laptop.run((it) => {
      expect(it.settings.getState().level).toBe(6)
      expect(it.puzzles.usePuzzles.getState()).toMatchObject({ solved: 40 })
      expect([...it.puzzles.usePuzzles.getState().seen].sort()).toEqual(['aaaaa', 'bbbbb'])
      expect(it.learn.useLearn.getState().lessons).toEqual({ rook: 3 })
      expect(it.account.useSaved.getState().state).toBe('saved')
    })
    expect(await laptop.ids()).toEqual(['on-the-laptop', 'on-the-phone'])
    await phone.sync()
    expect(await phone.ids()).toEqual(['on-the-laptop', 'on-the-phone'])
  })

  it('joins the looks saved on both, and a look deleted on one goes from the other', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    const names = (device: typeof phone) => device.run((it) => it.look.useTheme.getState().saved.map((look) => look.name).sort())
    phone.run((it) => it.look.saveTheme('Beach'))
    laptop.run((it) => it.look.saveTheme('Forest'))
    await phone.signIn()
    await laptop.signIn()
    await phone.sync()
    for (const device of [phone, laptop]) expect(names(device)).toEqual(['Beach', 'Forest'])
    phone.run((it) => it.look.deleteTheme(it.look.useTheme.getState().saved.find((look) => look.name === 'Forest')?.id as string))
    laptop.run((it) => it.look.saveTheme('Desert'))
    for (const device of [phone, laptop, phone]) await device.sync()
    for (const device of [phone, laptop]) expect(names(device)).toEqual(['Beach', 'Desert'])
  })

  it('settles down: once both have everything, nothing more is sent', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    await phone.run((it) => it.archive.saveToArchive(game('a', 100)))
    phone.run((it) => it.puzzles.setPuzzleStats({ solved: 2, seen: ['x', 'y'], history: [{ at: 5, rating: 1500 }] as never }))
    laptop.run((it) => it.puzzles.setPuzzleStats({ solved: 2, seen: ['z', 'x'], history: [{ at: 5, rating: 1500 }] as never }))
    await phone.signIn()
    await laptop.signIn()
    for (const device of [phone, laptop, phone, laptop]) await device.sync()
    server().writes = []
    for (const device of [phone, laptop, phone, laptop]) await device.sync()
    expect(server().writes).toEqual([])
  })
})

describe('what the player just did', () => {
  it('is kept when they change something while the account is still loading', async () => {
    const phone = await newDevice()
    await phone.signIn()
    // Another device picks a look and a level. Then the phone opens again, and the player is quicker than the connection.
    const theirs = phone.run((it) => ({ ...it.look.useTheme.getState().theme, board: 'marble' }))
    server().put('theme', { theme: theirs, saved: [] })
    server().put('settings', { ...(server().rows.get('settings')?.data as object), level: 8 })
    await phone.reopen()
    server().meanwhile = (what) => {
      if (what !== 'entries') return
      server().meanwhile = null
      phone.run((it) => it.look.applyTheme({ ...it.look.useTheme.getState().theme, board: 'plum' } as never))
    }
    await phone.start()
    phone.run((it) => {
      expect(it.look.useTheme.getState().theme.board).toBe('plum')
      expect(it.settings.getState().level).toBe(8)
    })
    await phone.sync()
    expect(server().rows.get('theme')?.data).toMatchObject({ theme: { board: 'plum' } })
  })

  it('is kept when the very first save was cut off halfway', async () => {
    const phone = await newDevice()
    // Everything arrives, but the answer never does, because the page was closed.
    server().meanwhile = (what) => {
      if (what === 'write') server().reachable = false
    }
    await phone.signIn()
    server().meanwhile = null
    server().reachable = true
    await phone.reopen()
    phone.run((it) => it.look.applyTheme({ ...it.look.useTheme.getState().theme, board: 'marble' } as never))
    await phone.start()
    expect(phone.run((it) => it.look.useTheme.getState().theme.board)).toBe('marble')
    expect(server().rows.get('theme')?.data).toMatchObject({ theme: { board: 'marble' } })
  })

  it('changes to different settings on two devices are both kept', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    await phone.signIn()
    await laptop.signIn()
    phone.run((it) => it.settings.getState().set({ level: 7 }))
    laptop.run((it) => it.settings.getState().set({ volume: 0.25 }))
    await phone.sync()
    await laptop.sync()
    await phone.sync()
    for (const device of [phone, laptop]) expect(device.run((it) => it.settings.getState())).toMatchObject({ level: 7, volume: 0.25 })
  })
})

describe('a bad connection', () => {
  it('sends nothing before the account has been read, so its progress is never overwritten', async () => {
    server().put('puzzles', { solved: 900, rated: 800, rating: 2100, seen: ['old'], history: [{ at: 9, rating: 2100 }] })
    const phone = await newDevice()
    server().meanwhile = () => {
      server().reachable = false
    }
    await phone.signIn()
    expect(phone.run((it) => it.account.useSaved.getState().state)).toBe('waiting')
    server().meanwhile = null
    server().reachable = true
    phone.run((it) => it.puzzles.setPuzzleStats({ solved: 1 }))
    await phone.run((it) => it.sync.pushNow())
    expect(server().rows.get('puzzles')?.data).toMatchObject({ solved: 900, rating: 2100 })
    expect(phone.run((it) => it.puzzles.usePuzzles.getState())).toMatchObject({ solved: 900, rating: 2100 })
  })

  it('looks at what another device saved before sending', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    await phone.signIn()
    await laptop.signIn()
    phone.run((it) => it.puzzles.setPuzzleStats({ solved: 5, seen: ['one'] }))
    await phone.run((it) => it.sync.pushNow())
    laptop.run((it) => it.puzzles.setPuzzleStats({ solved: 1, seen: ['two'] }))
    await laptop.run((it) => it.sync.pushNow())
    const stored = server().rows.get('puzzles')?.data as { solved: number; seen: string[] }
    expect(stored.solved).toBe(5)
    expect([...stored.seen].sort()).toEqual(['one', 'two'])
  })
})

describe('games', () => {
  it('a deleted game goes from every device and never comes back', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    await phone.run((it) => it.archive.saveToArchive(game('mine', 100)))
    await phone.signIn()
    await laptop.signIn()
    expect(await laptop.ids()).toEqual(['mine'])
    await laptop.run((it) => it.archive.deleteFromArchive('mine'))
    await laptop.sync()
    expect(server().rows.has('game:mine')).toBe(false)
    // The phone was offline and still has something new to say about it.
    await phone.run((it) => it.archive.saveToArchive(game('mine', 300)))
    await phone.sync()
    await laptop.sync()
    expect(await phone.ids()).toEqual([])
    expect(await laptop.ids()).toEqual([])
    expect(server().rows.has('game:mine')).toBe(false)
  })

  it('are not deleted from the account when the browser loses or locks its storage', async () => {
    const phone = await newDevice()
    await phone.run((it) => it.archive.saveToArchive(game('a', 100)))
    await phone.run((it) => it.archive.saveToArchive(game('b', 200)))
    await phone.signIn()
    const works = globalThis.indexedDB
    await phone.reopen()
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('Storage is busy') } })
    const { sync } = await load()
    await sync.startSync()
    expect([...server().rows.keys()].filter((key) => key.startsWith('game:'))).toHaveLength(2)
    sync.stopSync()
    vi.stubGlobal('indexedDB', works)
    // Cleared completely, while the rest of the storage survived.
    const laptop = await newDevice()
    await laptop.signIn()
    await laptop.run(async (it) => {
      for (const id of await laptop.ids()) await it.archive.dropFromArchive(id)
    })
    await laptop.reopen()
    await laptop.start()
    expect(await laptop.ids()).toEqual(['a', 'b'])
    expect([...server().rows.keys()].filter((key) => key.startsWith('game:'))).toHaveLength(2)
  })

  it('stay on the device when the account suddenly looks empty', async () => {
    const phone = await newDevice()
    await phone.run((it) => it.archive.saveToArchive(game('a', 100)))
    await phone.signIn()
    server().rows.clear()
    await phone.sync()
    expect(await phone.ids()).toEqual(['a'])
  })

  it('only the newest 300 are kept in the account, and none is lost', async () => {
    const phone = await newDevice()
    await phone.run(async (it) => {
      for (let index = 0; index < 310; index += 1) await it.archive.saveToArchive(game(`g${index}`, 1000 + index))
    })
    await phone.signIn()
    const kept = () => [...server().rows.keys()].filter((key) => key.startsWith('game:'))
    expect(kept()).toHaveLength(300)
    expect(server().rows.has('game:g9')).toBe(false)
    await phone.run((it) => it.archive.saveToArchive(game('newest', 9999)))
    await phone.sync()
    expect(kept()).toHaveLength(300)
    expect(server().rows.has('game:newest')).toBe(true)
    expect(server().rows.has('game:g10')).toBe(false)
    expect(await phone.ids()).toHaveLength(311)
  })

  it('a review made on one device joins a game that hasn’t changed', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    await phone.run((it) => it.archive.saveToArchive(game('a', 100)))
    await phone.signIn()
    await laptop.signIn()
    const review = [{ score: { cp: 20 }, best: 'e2e4' }] as unknown as NonNullable<SavedGame['review']>
    await laptop.run((it) => it.archive.saveToArchive(game('a', 100, { review })))
    await laptop.sync()
    await phone.sync()
    expect((await phone.run((it) => it.archive.readFromArchive('a')))?.review).toHaveLength(1)
  })

  it('an unfinished game can be continued on the other device, and the first one follows', async () => {
    const [phone, laptop] = [await newDevice(), await newDevice()]
    phone.run((it) => {
      it.board.startGame({ mode: 'local', players: { w: 'A', b: 'B' }, control: null })
      it.board.playMove('e4')
    })
    await phone.signIn()
    await laptop.signIn()
    const [saved] = (await laptop.run((it) => it.archive.readArchive())) ?? []
    await new Promise((resolve) => setTimeout(resolve, 5))
    laptop.run((it) => {
      expect(it.board.resumeGame(saved as SavedGame)).toBe(true)
      it.board.playMove('e5')
    })
    await new Promise((resolve) => setTimeout(resolve, 5))
    await laptop.sync()
    await phone.sync()
    expect(phone.run((it) => it.board.useGame.getState().live?.game.ply)).toBe(2)
  })
})

describe('the end of a session', () => {
  it('is told to the player, and nothing on the device is lost', async () => {
    const phone = await newDevice()
    await phone.run((it) => it.archive.saveToArchive(game('a', 100)))
    phone.run((it) => it.account.rememberAccount('ada'))
    await phone.signIn()
    server().session = null
    await phone.sync()
    expect(phone.run((it) => it.account.useAccount.getState())).toEqual({ username: 'ada', ended: true })
    expect(await phone.ids()).toEqual(['a'])
    // Signing in again carries on, with what changed in between.
    server().session = 'player-1'
    phone.run((it) => it.settings.getState().set({ level: 4 }))
    await phone.signIn()
    expect(server().rows.get('settings')?.data).toMatchObject({ level: 4 })
  })

  it('is not assumed when only the connection is gone', async () => {
    const phone = await newDevice()
    phone.run((it) => it.account.rememberAccount('ada'))
    await phone.signIn()
    server().session = 'offline'
    await phone.sync()
    phone.run((it) => {
      expect(it.account.useAccount.getState()).toEqual({ username: 'ada', ended: false })
      expect(it.account.useSaved.getState().state).toBe('waiting')
    })
  })
})
