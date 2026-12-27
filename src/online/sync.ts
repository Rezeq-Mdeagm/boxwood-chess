import type { SupabaseClient } from '@supabase/supabase-js'
import type { GameRow } from '../core/index.ts'
import { cleanLearn, mergeLearn, setLearn, useLearn } from '../learn/learn-store.ts'
import { mergeDays, setDays, useDays } from '../progress/today.ts'
import { mergeTrophies, useTrophies } from '../progress/trophy-store.ts'
import { KEEP_MISTAKES, cleanPuzzleStats, setPuzzleStats, usePuzzles } from '../puzzles/puzzle-store.ts'
import type { PuzzleStats } from '../puzzles/puzzle-store.ts'
import { addFixed, useFixed } from '../review/own-mistakes.ts'
import { cleanDeleted, onArchiveChange, readArchive, readCurrent, readDeleted, readFromArchive, saveToArchive, writeDeleted } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { discardGame, refreshGame } from '../state/game-store.ts'
import { cleanSettings, settingsSnapshot, useSettings } from '../state/settings.ts'
import { setStats, useStats } from '../state/stats.ts'
import type { LevelRecord, Stats } from '../state/stats.ts'
import { readJson, removeKey, writeJson } from '../state/storage.ts'
import { loadThemes, useTheme } from '../state/theme-store.ts'
import { endAccount, useSaved } from './account-state.ts'
import { OnlineError, currentPlayer, supabase } from './client.ts'
import { toSavedOnline } from './saved-online.ts'

// Keeps an account's settings, look, progress and saved games the same on every device.
// Everything is stored on the device first. This only copies what changed, in both directions. Three rules keep it safe:
// 1. Nothing is sent before the account's newest copy has been read and joined with what is here.
// 2. A game only goes away because the player deleted it, never because a list came back short.
// 3. What the player just did on this device is never undone by an older copy.

const KEY = 'boxwood.sync'
const PUSH_DELAY = 2500
const [FIRST_RETRY, LAST_RETRY] = [10_000, 300_000]
const BATCH = 40
/** The account keeps the newest games. Older ones stay on the devices that have them. */
export const MOST_GAMES = 300
/** The server takes up to 200 KB for one entry. A longer game goes without its review. */
const MOST_LETTERS = 110_000

const MAIN = ['deleted', 'settings', 'theme', 'puzzles', 'stats', 'progress'] as const
type Main = (typeof MAIN)[number]
type Pieces = Record<string, unknown>

interface SyncRecord {
  player: string
  /** When the server last changed each entry, as far as this device knows. */
  known: Record<string, string>
  /** Entries changed here and not sent yet, with the time of the change. */
  dirty: Record<string, number>
  /** A fingerprint of each entry as it was last sent or received, to spot changes made while this wasn't running. */
  prints: Record<string, string>
  /** Settings and look as they were last sent or received. What differs from this was changed here. */
  base: Partial<Record<Main, Pieces>>
  /** Finished online games up to this moment are on this device. */
  online: string | null
}

let record: SyncRecord | null = null
/** Entries being filled in from the account right now, so that isn't taken for something the player did. */
const arriving = new Set<string>()
/** When the player last changed an entry in this session, on a clock that nobody can set wrong. */
const touched = new Map<string, number>()
let timer = 0
let wait = FIRST_RETRY
let stops: (() => void)[] = []
let readAt = 0
let starts = 0

const isGame = (key: string) => key.startsWith('game:')
const idOf = (key: string) => key.slice(5)

/** The same text for the same content, in whatever order the database returns it. */
const plain = (value: unknown): string =>
  JSON.stringify(value, (_name, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner,
  ) ?? ''
const same = (a: unknown, b: unknown): boolean => plain(a) === plain(b)

/** A short fingerprint. It only has to notice a change, not keep a secret. */
const print = (value: unknown): string => {
  const text = plain(value)
  let hash = 5381
  for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0
  return `${text.length}.${hash}`
}
const printGame = (game: SavedGame): string => `${game.updatedAt}${game.review ? 'r' : ''}`

const save = () => {
  if (record) writeJson(KEY, record)
}

const later = (delay: number) => {
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    timer = 0
    void pushNow()
  }, delay)
}
/** Tries again after a while, unless something is planned already. The breaks get longer. */
const retry = () => {
  if (timer) return
  later(wait)
  wait = Math.min(wait * 3, LAST_RETRY)
}

const mark = (key: string) => {
  if (!record || arriving.has(key)) return
  record.dirty[key] = Date.now()
  touched.set(key, performance.now())
  save()
  if (useSaved.getState().state === 'saved') useSaved.setState({ state: 'unknown' })
  later(PUSH_DELAY)
}

// ---- Joining two copies ----

const newest = <T extends { at: number }>(a: readonly T[], b: readonly T[], keep: number): T[] => {
  const byTime = new Map([...a, ...b].map((entry) => [entry.at, entry]))
  return [...byTime.values()].sort((x, y) => x.at - y.at).slice(-keep)
}

const joinBy = <T>(a: Readonly<Record<string, T>>, b: Readonly<Record<string, T>>, pick: (x: T, y: T) => T): Record<string, T> => {
  const result: Record<string, T> = { ...a }
  for (const [key, value] of Object.entries(b)) result[key] = key in result ? pick(result[key] as T, value) : value
  return result
}

/** Neither device's puzzles are lost: histories are joined, and bests are kept. */
export const mergePuzzles = (a: PuzzleStats, b: PuzzleStats): PuzzleStats => {
  const [older, newer] = (a.history.at(-1)?.at ?? 0) > (b.history.at(-1)?.at ?? 0) ? [b, a] : [a, b]
  const [behind, ahead] = (a.dailyDay ?? -1) > (b.dailyDay ?? -1) ? [b, a] : [a, b]
  return {
    rating: newer.rating,
    rated: Math.max(a.rated, b.rated),
    solved: Math.max(a.solved, b.solved),
    failed: Math.max(a.failed, b.failed),
    history: newest(a.history, b.history, 400),
    seen: [...new Set([...older.seen, ...newer.seen])].slice(-6000),
    dailyDay: ahead.dailyDay,
    streak: a.dailyDay === b.dailyDay ? Math.max(a.streak, b.streak) : ahead.streak,
    bestStreak: Math.max(ahead.bestStreak, behind.bestStreak),
    rushBest: Math.max(a.rushBest, b.rushBest),
    rushLongBest: Math.max(a.rushLongBest, b.rushLongBest),
    rushRuns: newest(a.rushRuns, b.rushRuns, 50),
    streakBest: Math.max(a.streakBest, b.streakBest),
    categories: joinBy(a.categories, b.categories, (x, y) => (x.tried >= y.tried ? { ...x, best: Math.max(x.best, y.best) } : { ...y, best: Math.max(x.best, y.best) })),
    mistakes: newest(a.mistakes, b.mistakes, KEEP_MISTAKES),
    days: joinBy(a.days, b.days, (x, y) => (x[1] >= y[1] ? x : y)),
    dailyDone: [...new Set([...a.dailyDone, ...b.dailyDone])].sort((x, y) => x - y).slice(-370),
    brilliant: Math.max(a.brilliant, b.brilliant),
    tricky: Math.max(a.tricky, b.tricky),
    push: newer.push,
  }
}

export const mergeLevels = (a: Record<string, LevelRecord>, b: Record<string, LevelRecord>): Record<string, LevelRecord> => {
  const result: Record<string, LevelRecord> = {}
  for (const level of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const [x, y] = [a[level], b[level]]
    result[level] = {
      win: Math.max(x?.win ?? 0, y?.win ?? 0),
      draw: Math.max(x?.draw ?? 0, y?.draw ?? 0),
      loss: Math.max(x?.loss ?? 0, y?.loss ?? 0),
    }
  }
  return result
}

/**
 * Joins settings or a look piece by piece. `base` is what both sides started from, so a piece that differs from it
 * was changed here. Changes to different pieces are both kept, and `mineIsNewer` settles the rest.
 */
export const joinPieces = (base: Pieces | undefined, mine: Pieces, theirs: Pieces, mineIsNewer: boolean): Pieces => {
  const joined: Pieces = { ...mine, ...theirs }
  if (!base) return joined
  for (const [name, value] of Object.entries(mine)) {
    if (!(name in base) || same(value, base[name])) continue
    const changedThere = name in theirs && !same(theirs[name], base[name])
    if (!changedThere || mineIsNewer) joined[name] = value
  }
  return joined
}

/** Joins two lists of things with ids. What was added, changed or deleted here since `base` stays that way. */
export const joinList = <T extends { id: string }>(base: readonly T[], mine: readonly T[], theirs: readonly T[]): T[] => {
  const [before, here, there] = [base, mine, theirs].map((list) => new Map(list.map((entry) => [entry.id, entry]))) as [Map<string, T>, Map<string, T>, Map<string, T>]
  const changedHere = (entry: T) => !before.has(entry.id) || !same(entry, before.get(entry.id))
  return [
    ...theirs.filter(({ id }) => here.has(id) || !before.has(id)).map((entry) => {
      const own = here.get(entry.id)
      return own && changedHere(own) ? own : entry
    }),
    ...mine.filter((entry) => !there.has(entry.id) && changedHere(entry)),
  ]
}

/** The newer copy of a game wins. A review made on either device is kept, as long as it is about the same moves. */
export const joinGames = (mine: SavedGame, theirs: SavedGame): SavedGame => {
  const [newer, older] = mine.updatedAt >= theirs.updatedAt ? [mine, theirs] : [theirs, mine]
  if (newer.pgn !== older.pgn) return newer
  return {
    ...newer,
    ...(!newer.review && older.review ? { review: older.review } : {}),
    ...(older.summary && (!newer.summary || (older.summary.labels && !newer.summary.labels)) ? { summary: older.summary } : {}),
    ...(!newer.digest && older.digest ? { digest: older.digest } : {}),
  }
}

// ---- This device's copy of each entry ----

const readMain = (key: Main): Pieces => {
  if (key === 'deleted') return readDeleted()
  if (key === 'settings') return { ...settingsSnapshot() }
  if (key === 'theme') {
    const { theme, saved } = useTheme.getState()
    return { theme, saved }
  }
  if (key === 'puzzles') return { ...usePuzzles.getState() }
  if (key === 'stats') {
    const { levels, run } = useStats.getState()
    return { levels, run }
  }
  return { learn: useLearn.getState(), trophies: useTrophies.getState().won, days: useDays.getState().days, fixed: useFixed.getState().fixed }
}

/** Fills in what came from the account, without taking it for something the player did. */
const arrive = <T>(key: string, fill: () => T): T => {
  arriving.add(key)
  const done = () => arriving.delete(key)
  const result = fill()
  if (result instanceof Promise) void result.then(done, done)
  else done()
  return result
}

/** The looks someone has saved, with their names. */
const looks = (theme: Pieces | undefined): { id: string }[] =>
  Array.isArray(theme?.['saved']) ? (theme['saved'] as unknown[]).filter((look): look is { id: string } => typeof (look as { id?: unknown } | null)?.id === 'string') : []

/** Joins the account's copy of an entry with this device's. Returns true if the account should get the result. */
const bringMain = async (state: SyncRecord, key: Main, data: unknown, changedThere: number): Promise<boolean> => {
  const theirs = (data && typeof data === 'object' ? data : {}) as Pieces
  if (key === 'deleted') {
    const [before, there] = [readDeleted(), cleanDeleted(theirs)]
    const joined = cleanDeleted({ ...before, ...there })
    writeDeleted(joined)
    await arrive(key, () => Promise.all(Object.keys(joined).filter((id) => !(id in before)).map((id) => discardGame(id, false))))
    return !same(joined, there)
  }
  if (key === 'settings' || key === 'theme') {
    const mine = readMain(key)
    const justNow = performance.now() - (touched.get(key) ?? -Infinity) < 60_000
    const base = state.base[key]
    const joined = joinPieces(base, mine, theirs, justNow || (state.dirty[key] ?? 0) > changedThere)
    if (key === 'theme') joined['saved'] = joinList(looks(base), looks(mine), looks(theirs))
    state.base[key] = theirs
    if (!same(joined, mine))
      arrive(key, () => (key === 'settings' ? useSettings.getState().set(cleanSettings(joined)) : loadThemes(joined['theme'], joined['saved'])))
    return !same(joined, theirs)
  }
  if (key === 'puzzles') {
    const there = cleanPuzzleStats(theirs)
    const joined = mergePuzzles(cleanPuzzleStats(usePuzzles.getState()), there)
    arrive(key, () => setPuzzleStats(joined))
    const sorted = (stats: PuzzleStats) => ({ ...stats, seen: [...stats.seen].sort() })
    return !same(sorted(joined), sorted(there))
  }
  if (key === 'stats') {
    const levels = mergeLevels(useStats.getState().levels, (theirs as Partial<Stats>).levels ?? {})
    arrive(key, () => setStats({ levels }))
    return !same(levels, theirs['levels'] ?? {})
  }
  arrive(key, () => {
    setLearn(mergeLearn(useLearn.getState(), cleanLearn(theirs['learn'])))
    mergeTrophies(theirs['trophies'])
    setDays(mergeDays(useDays.getState().days, theirs['days']))
    addFixed(theirs['fixed'])
  })
  const sorted = (progress: Pieces) => ({ ...progress, fixed: [...((progress['fixed'] as string[] | undefined) ?? [])].sort() })
  return !same(sorted(readMain(key)), sorted(theirs))
}

const bringGame = async (key: string, data: unknown): Promise<boolean> => {
  const theirs = data as SavedGame | null
  if (!theirs || typeof theirs.pgn !== 'string' || theirs.id !== idOf(key) || idOf(key) in readDeleted()) return false
  const mine = await readFromArchive(theirs.id)
  const joined = mine ? joinGames(mine, theirs) : theirs
  if (!mine || !same(joined, mine)) {
    await arrive(key, () => saveToArchive(joined))
    refreshGame(joined)
  }
  return !same(joined, theirs)
}

/** Finds what changed while this wasn't running: in the first moments after opening the app, or before signing in. */
const findMissed = async (state: SyncRecord): Promise<void> => {
  for (const key of MAIN) if (state.prints[key] !== print(readMain(key))) state.dirty[key] ??= Date.now()
  const games = await readArchive()
  if (!games) return
  for (const game of games) if (canGo(game) && state.prints[`game:${game.id}`] !== printGame(game)) state.dirty[`game:${game.id}`] ??= Date.now()
  // Browsers sometimes clear their storage. What the account knows about then comes back.
  const [here, deleted] = [new Set(games.map((game) => game.id)), readDeleted()]
  for (const key of Object.keys(state.known)) if (isGame(key) && !here.has(idOf(key)) && !(idOf(key) in deleted)) delete state.known[key]
  if (!games.length) state.online = null
}

// ---- From the account to this device ----

/** Online games are on the server already, and a board nobody has touched isn't worth keeping. */
const canGo = (game: SavedGame): boolean => game.mode !== 'online' && game.ply > 0

const connect = async (state: SyncRecord): Promise<SupabaseClient> => {
  const me = await currentPlayer()
  if (me?.id !== state.player) throw new OnlineError('signed-out')
  return supabase()
}

const batches = <T>(list: readonly T[]): T[][] => Array.from({ length: Math.ceil(list.length / BATCH) }, (_, index) => list.slice(index * BATCH, (index + 1) * BATCH))

const refused = (): OnlineError => new OnlineError('offline')

/** Reads the entries that changed on the server since this device last saw them. With `only`, just those. */
const bring = async (api: SupabaseClient, state: SyncRecord, only?: readonly string[]): Promise<ReadonlySet<string>> => {
  const all = api.from('player_data').select('key, updated_at').eq('player', state.player)
  const { data: list, error } = await (only ? all.in('key', only) : all)
  if (error || !list) throw refused()
  const changed = (list as { key: string; updated_at: string }[]).filter((row) => state.known[row.key] !== row.updated_at).map((row) => row.key)
  // Deletions first, so a deleted game doesn't show up for a moment.
  const order = (key: string) => (key === 'deleted' ? 0 : isGame(key) ? 2 : 1)
  changed.sort((a, b) => order(a) - order(b))
  for (const batch of batches(changed)) {
    const { data: rows, error: failed } = await api.from('player_data').select('key, data, updated_at').eq('player', state.player).in('key', batch)
    if (failed || !rows) throw refused()
    for (const row of (rows as { key: string; data: unknown; updated_at: string }[]).sort((a, b) => order(a.key) - order(b.key))) {
      const { key } = row
      const main = MAIN.find((name) => name === key)
      const before = state.dirty[key]
      const more = main ? await bringMain(state, main, row.data, Date.parse(row.updated_at)) : isGame(key) && (await bringGame(key, row.data))
      state.known[key] = row.updated_at
      if (more) state.dirty[key] ??= Date.now()
      // Still the same change as before, so the account has it by now.
      else if (state.dirty[key] === before) {
        delete state.dirty[key]
        const game = main ? null : await readFromArchive(idOf(key))
        if (main) state.prints[key] = print(readMain(main))
        else if (game) state.prints[key] = printGame(game)
      }
    }
    save()
  }
  return new Set((list as { key: string }[]).map((row) => row.key))
}

/** Finished online games come straight from the game table, each of them once. */
const bringOnlineGames = async (api: SupabaseClient, state: SyncRecord): Promise<void> => {
  const games = await readArchive()
  if (!games) return
  const [here, deleted] = [new Set(games.map((game) => game.id)), readDeleted()]
  const page = 100
  for (;;) {
    const { data, error } = await api
      .from('games')
      .select('*')
      .eq('status', 'finished')
      .gt('finished_at', state.online ?? '2000-01-01')
      .order('finished_at')
      .limit(page)
    if (error || !data) throw refused()
    for (const row of data as GameRow[]) {
      state.online = row.finished_at
      if (here.has(row.id) || row.id in deleted) continue
      const game = toSavedOnline(row, row.white === state.player ? 'w' : 'b')
      if (game) await arrive(`game:${row.id}`, () => saveToArchive(game))
    }
    if (data.length < page) return
  }
}

const pull = async (state: SyncRecord): Promise<void> => {
  const api = await connect(state)
  const there = await bring(api, state)
  for (const key of Object.keys(state.known)) {
    if (there.has(key)) continue
    // An older game made room for newer ones. It stays on this device.
    delete state.known[key]
    if (!isGame(key)) state.dirty[key] ??= Date.now()
  }
  await bringOnlineGames(api, state)
  readAt = Date.now()
}

// ---- From this device to the account ----

/** Postgres says an entry is too large, or the account is full. */
const TOO_MUCH = ['23514', 'P0001']

const send = async (api: SupabaseClient, state: SyncRecord, entries: readonly (readonly [string, unknown, string])[]): Promise<void> => {
  if (!entries.length) return
  const sent = new Map(entries.map(([key, data, mark]) => [key, { data, mark, change: state.dirty[key] }]))
  const { data, error } = await api
    .from('player_data')
    .upsert(entries.map(([key, value]) => ({ player: state.player, key, data: value })), { onConflict: 'player,key' })
    .select('key, updated_at')
  if (error && TOO_MUCH.includes(error.code)) {
    // One entry the server can't take doesn't hold up the others. It is left alone until it changes again.
    if (entries.length > 1) for (const entry of entries) await send(api, state, [entry])
    else for (const [key, , mark] of entries) {
      state.prints[key] = mark
      delete state.dirty[key]
    }
    return
  }
  if (error || !data) throw refused()
  for (const row of data as { key: string; updated_at: string }[]) {
    const was = sent.get(row.key)
    if (!was) continue
    state.known[row.key] = row.updated_at
    state.prints[row.key] = was.mark
    if (row.key === 'settings' || row.key === 'theme') state.base[row.key] = was.data as Pieces
    // Unless the player changed it again in the meantime.
    if (state.dirty[row.key] === was.change) delete state.dirty[row.key]
  }
  save()
}

const remove = async (api: SupabaseClient, state: SyncRecord, keys: readonly string[]): Promise<void> => {
  for (const batch of batches(keys)) {
    const { error } = await api.from('player_data').delete().eq('player', state.player).in('key', batch)
    if (error) throw refused()
    for (const key of batch) for (const list of [state.known, state.dirty, state.prints]) delete list[key]
  }
}

const lighten = (game: SavedGame): SavedGame => {
  if (JSON.stringify(game).length < MOST_LETTERS) return game
  const { review: _review, coach: _coach, ...rest } = game
  return rest
}

const push = async (state: SyncRecord): Promise<void> => {
  // Something may have been set to what it was already.
  for (const key of MAIN) if (key in state.dirty && state.known[key] && state.prints[key] === print(readMain(key))) delete state.dirty[key]
  if (!Object.keys(state.dirty).length && !Object.keys(state.known).some((key) => isGame(key) && idOf(key) in readDeleted())) return
  const api = await connect(state)
  const main = MAIN.filter((key) => key in state.dirty).map((key): readonly [string, Pieces] => [key, readMain(key)])
  await send(api, state, main.map(([key, data]) => [key, data, print(data)] as const))

  const deleted = readDeleted()
  const known = Object.keys(state.known).filter(isGame)
  for (const key of Object.keys(state.dirty)) if (isGame(key) && idOf(key) in deleted) delete state.dirty[key]
  await remove(api, state, known.filter((key) => idOf(key) in deleted))

  const waiting = Object.keys(state.dirty).filter(isGame)
  if (!waiting.length && known.length <= MOST_GAMES) return
  const games = await readArchive()
  // The storage doesn't answer right now. The games wait for the next time.
  if (!games) return
  const current = readCurrent()
  const byId = new Map([...games, ...(current ? [current] : [])].map((game) => [game.id, game]))
  const keep = new Set(games.filter(canGo).slice(0, MOST_GAMES).map((game) => game.id))
  await remove(api, state, known.filter((key) => key in state.known && byId.has(idOf(key)) && !keep.has(idOf(key))))
  for (const batch of batches(waiting)) {
    const entries: (readonly [string, unknown, string])[] = []
    for (const key of batch) {
      const game = byId.get(idOf(key))
      if (game && keep.has(game.id)) entries.push([key, lighten(game), printGame(game)])
      else delete state.dirty[key]
    }
    await send(api, state, entries)
  }
}

// ---- One thing at a time ----

let line: Promise<unknown> = Promise.resolve()

/** Runs a job after the ones before it, and tries again later if the connection fails. Resolves with whether it worked. */
const work = (job: (state: SyncRecord) => Promise<void>): Promise<boolean> => {
  const next = line.then(async () => {
    const state = record
    if (!state) return false
    clearTimeout(timer)
    timer = 0
    try {
      await job(state)
      if (record !== state) return false
      const done = !Object.keys(state.dirty).length
      useSaved.setState({ state: done ? 'saved' : 'unknown' })
      if (done) wait = FIRST_RETRY
      else retry()
      return done
    } catch (error) {
      if (record !== state) return false
      if (error instanceof OnlineError && error.refusal === 'signed-out') {
        // The list of what was sent stays, so signing in again carries on from here.
        halt()
        endAccount()
        return false
      }
      useSaved.setState({ state: 'waiting' })
      retry()
      return false
    } finally {
      if (record === state) save()
    }
  })
  line = next.catch(() => {})
  return next
}

/** Reads what the account has, and sends what it doesn't. */
export const syncNow = (): Promise<boolean> =>
  work(async (state) => {
    await pull(state)
    await push(state)
  })

/** Sends what changed here, after a look at what another device may have saved in the meantime. */
export const pushNow = (): Promise<boolean> =>
  work(async (state) => {
    const keys = Object.keys(state.dirty)
    if (!readAt || keys.length > BATCH) await pull(state)
    else if (keys.length) await bring(await connect(state), state, keys)
    await push(state)
  })

const onVisible = () => {
  if (document.visibilityState === 'hidden') {
    // The app may be closed next, so don't wait.
    if (record && Object.keys(record.dirty).length) void pushNow()
  } else if (Date.now() - readAt > 60_000) void syncNow()
}
const onOnline = () => void syncNow()

const halt = () => {
  clearTimeout(timer)
  timer = 0
  for (const stop of stops) stop()
  stops = []
  record = null
}

/** Starts keeping this device and the account the same. Right after signing in, `signedIn` says as whom. */
export const startSync = async (signedIn?: string): Promise<void> => {
  halt()
  starts += 1
  const turn = starts
  const saved = readJson<SyncRecord>(KEY)
  const player = signedIn ?? saved?.player ?? (await currentPlayer())?.id
  if (!player || turn !== starts) return
  if (saved?.player === player) record = { ...saved, base: saved.base ?? {}, online: saved.online ?? null }
  else {
    // Everything on this device is offered. What the account already has wins for settings, and is joined for the rest.
    const base = { settings: readMain('settings'), theme: { ...readMain('theme'), saved: [] } }
    record = { player, known: {}, dirty: {}, prints: {}, base, online: null }
    for (const key of MAIN) Object.assign(record, { dirty: { ...record.dirty, [key]: 1 }, prints: { ...record.prints, [key]: print(readMain(key)) } })
  }
  readAt = 0
  wait = FIRST_RETRY
  useSaved.setState({ state: 'unknown' })
  const state = record
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onOnline)
  stops = [
    useSettings.subscribe(() => mark('settings')),
    useTheme.subscribe((next, before) => {
      if (next.theme !== before.theme || next.saved !== before.saved) mark('theme')
    }),
    usePuzzles.subscribe(() => mark('puzzles')),
    useStats.subscribe(() => mark('stats')),
    useLearn.subscribe(() => mark('progress')),
    useTrophies.subscribe(() => mark('progress')),
    useDays.subscribe(() => mark('progress')),
    useFixed.subscribe(() => mark('progress')),
    onArchiveChange((id) => mark(id in readDeleted() ? 'deleted' : `game:${id}`)),
    () => document.removeEventListener('visibilitychange', onVisible),
    () => window.removeEventListener('online', onOnline),
  ]
  await findMissed(state)
  if (record !== state) return
  save()
  await syncNow()
}

/** Stops for good, after signing out. */
export const stopSync = (): void => {
  starts += 1
  halt()
  removeKey(KEY)
}

/** Brings the account up to date. Resolves with the games it has now, or null if that doesn't work out while someone waits. */
export const saveEverything = async (patience = 12_000): Promise<ReadonlySet<string> | null> => {
  if (!navigator.onLine) return null
  const done = await Promise.race([syncNow(), new Promise<false>((resolve) => setTimeout(resolve, patience, false))])
  return done && record ? new Set(Object.keys(record.known).filter(isGame).map(idOf)) : null
}
