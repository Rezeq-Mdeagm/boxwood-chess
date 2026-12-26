import type { GameRow } from '../core/index.ts'
import { cleanLearn, mergeLearn, setLearn, useLearn } from '../learn/learn-store.ts'
import { mergeDays, setDays, useDays } from '../progress/today.ts'
import { mergeTrophies, useTrophies } from '../progress/trophy-store.ts'
import { KEEP_MISTAKES, cleanPuzzleStats, setPuzzleStats, usePuzzles } from '../puzzles/puzzle-store.ts'
import type { PuzzleStats } from '../puzzles/puzzle-store.ts'
import { deleteFromArchive, listArchive, onArchiveChange, readFromArchive, saveToArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { cleanSettings, settingsSnapshot, useSettings } from '../state/settings.ts'
import { setStats, useStats } from '../state/stats.ts'
import type { LevelRecord, Stats } from '../state/stats.ts'
import { readJson, removeKey, writeJson } from '../state/storage.ts'
import { loadThemes, useTheme } from '../state/theme-store.ts'
import { supabase } from './client.ts'
import { loadIdentity, useIdentity } from './identity.ts'
import { toSavedOnline } from './saved-online.ts'

// Keeps an account's settings, look, puzzle progress, results and saved games the same on every device.
// Everything is stored on the device first. This only copies what changed, in both directions.

const KEY = 'boxwood.sync'
const PUSH_DELAY = 2500
const MOST_GAMES = 300

interface SyncRecord {
  player: string
  /** When the server last changed each entry, as far as this device knows. */
  known: Record<string, string>
  /** Entries changed here and not sent yet, with the time of the change. */
  dirty: Record<string, number>
  /** A fingerprint of each entry as it was last sent or received, to spot changes made while this wasn't running. */
  prints: Record<string, string>
}

const MAIN = ['settings', 'theme', 'puzzles', 'stats', 'progress'] as const

/** A short fingerprint. It only has to notice a change, not keep a secret. */
const print = (value: unknown): string => {
  const text = JSON.stringify(value)
  let hash = 5381
  for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0
  return `${text.length}.${hash}`
}

let record: SyncRecord | null = null
let applying = false
let timer = 0
let stops: (() => void)[] = []
let pulledAt = 0

const save = () => {
  if (record) writeJson(KEY, record)
}

const mark = (key: string) => {
  if (applying || !record) return
  record.dirty[key] = Date.now()
  save()
  clearTimeout(timer)
  timer = window.setTimeout(() => void pushNow().catch(() => {}), PUSH_DELAY)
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

// ---- This device's copy of each entry ----

const readLocal = async (key: string): Promise<unknown> => {
  if (key === 'settings') return settingsSnapshot()
  if (key === 'theme') {
    const { theme, saved } = useTheme.getState()
    return { theme, saved }
  }
  if (key === 'puzzles') return usePuzzles.getState()
  if (key === 'stats') {
    const { levels, run } = useStats.getState()
    return { levels, run }
  }
  if (key === 'progress') return { learn: useLearn.getState(), trophies: useTrophies.getState().won, days: useDays.getState().days }
  const game = await readFromArchive(key.slice(5))
  // Online games are on the server already.
  return game && game.mode !== 'online' && game.ply > 0 ? game : null
}

/** Uses the server's copy. Returns true if this device knows something it doesn't, so the result goes back. */
const applyRemote = async (key: string, data: unknown, changedHere: number | undefined, changedThere: number): Promise<boolean> => {
  if (key === 'settings' || key === 'theme') {
    if (changedHere && changedHere > changedThere) return true
    if (key === 'settings') useSettings.getState().set(cleanSettings(data))
    else {
      const { theme, saved } = (data ?? {}) as { theme?: unknown; saved?: unknown }
      loadThemes(theme, saved)
    }
    return false
  }
  if (key === 'puzzles') {
    const theirs = cleanPuzzleStats(data)
    const merged = mergePuzzles(cleanPuzzleStats(usePuzzles.getState()), theirs)
    setPuzzleStats(merged)
    return JSON.stringify(merged) !== JSON.stringify(theirs)
  }
  if (key === 'stats') {
    const theirs = (data ?? {}) as Partial<Stats>
    const levels = mergeLevels(useStats.getState().levels, theirs.levels ?? {})
    setStats({ levels })
    return JSON.stringify(levels) !== JSON.stringify(theirs.levels ?? {})
  }
  if (key === 'progress') {
    const theirs = (data ?? {}) as { learn?: unknown; trophies?: unknown; days?: unknown }
    setLearn(mergeLearn(useLearn.getState(), cleanLearn(theirs.learn)))
    mergeTrophies(theirs.trophies)
    setDays(mergeDays(useDays.getState().days, theirs.days))
    return print(await readLocal(key)) !== print(data)
  }
  const game = data as SavedGame | null
  if (!game || typeof game.id !== 'string' || typeof game.pgn !== 'string' || `game:${game.id}` !== key) return false
  const mine = await readFromArchive(game.id)
  if (mine && mine.updatedAt > game.updatedAt) return true
  await saveToArchive(game)
  return false
}

/** Finds what changed in the first moments after opening the app, or in another tab. */
const findMissed = async (state: SyncRecord): Promise<void> => {
  for (const key of MAIN) if (state.prints[key] !== print(await readLocal(key))) state.dirty[key] ??= Date.now()
  const here = new Set<string>()
  for (const game of await listArchive()) {
    if (game.mode === 'online' || !game.ply) continue
    const key = `game:${game.id}`
    here.add(key)
    if (state.prints[key] !== String(game.updatedAt)) state.dirty[key] ??= Date.now()
  }
  for (const key of Object.keys(state.known)) if (key.startsWith('game:') && !here.has(key)) state.dirty[key] ??= Date.now()
}

const remember = async (state: SyncRecord, key: string): Promise<void> => {
  const value = await readLocal(key)
  if (value) state.prints[key] = key.startsWith('game:') ? String((value as SavedGame).updatedAt) : print(value)
  else delete state.prints[key]
}

// ---- Both directions ----

const pull = async (): Promise<void> => {
  const state = record
  if (!state) return
  const api = await supabase()
  const { data: list, error } = await api.from('player_data').select('key, updated_at').eq('player', state.player)
  if (error || !list) throw new Error('Could not read the account')
  const there = new Map(list.map((row) => [row.key as string, row.updated_at as string]))
  const changed = [...there].filter(([key, at]) => state.known[key] !== at).map(([key]) => key)
  applying = true
  try {
    for (let start = 0; start < changed.length; start += 40) {
      const { data: rows } = await api
        .from('player_data')
        .select('key, data, updated_at')
        .eq('player', state.player)
        .in('key', changed.slice(start, start + 40))
      for (const row of rows ?? []) {
        const key = row.key as string
        const at = row.updated_at as string
        const moreHere = await applyRemote(key, row.data, state.dirty[key], Date.parse(at))
        state.known[key] = at
        if (moreHere) state.dirty[key] ??= Date.now()
        else {
          delete state.dirty[key]
          await remember(state, key)
        }
      }
    }
    // A game that used to be on the server and isn't any more was deleted on another device.
    for (const key of Object.keys(state.known)) {
      if (there.has(key)) continue
      delete state.known[key]
      if (key.startsWith('game:') && !state.dirty[key]) await deleteFromArchive(key.slice(5))
    }
    await pullOnlineGames(state.player)
  } finally {
    applying = false
    pulledAt = Date.now()
    save()
  }
}

/** Finished online games come straight from the game table. */
const pullOnlineGames = async (player: string): Promise<void> => {
  const api = await supabase()
  const { data } = await api.from('games').select('*').eq('status', 'finished').order('finished_at', { ascending: false }).limit(200)
  const here = new Set((await listArchive()).map((game) => game.id))
  for (const row of (data ?? []) as GameRow[]) {
    if (here.has(row.id)) continue
    const game = toSavedOnline(row, row.white === player ? 'w' : 'b')
    if (game) await saveToArchive(game, true)
  }
}

export const pushNow = async (): Promise<void> => {
  const state = record
  if (!state) return
  clearTimeout(timer)
  const keys = Object.keys(state.dirty)
  if (!keys.length) return
  const api = await supabase()
  const rows: { player: string; key: string; data: unknown }[] = []
  const gone: string[] = []
  for (const key of keys) {
    const data = await readLocal(key)
    if (data) rows.push({ player: state.player, key, data })
    else gone.push(key)
  }
  const sent = Date.now()
  for (let start = 0; start < rows.length; start += 40) {
    const { data, error } = await api
      .from('player_data')
      .upsert(rows.slice(start, start + 40), { onConflict: 'player,key' })
      .select('key, updated_at')
    if (error) throw new Error('Could not save to the account')
    for (const row of data ?? []) {
      state.known[row.key as string] = row.updated_at as string
      if ((state.dirty[row.key as string] ?? 0) <= sent) {
        delete state.dirty[row.key as string]
        await remember(state, row.key as string)
      }
    }
  }
  const remove = gone.filter((key) => state.known[key])
  if (remove.length) await api.from('player_data').delete().eq('player', state.player).in('key', remove)
  for (const key of gone) {
    delete state.known[key]
    delete state.dirty[key]
    delete state.prints[key]
  }
  save()
}

export const syncNow = async (): Promise<void> => {
  await pull()
  await pushNow()
}

const onVisible = () => {
  if (document.visibilityState === 'visible' && Date.now() - pulledAt > 60_000) void syncNow().catch(() => {})
}

/** Starts keeping this device and the account the same. `first` is true right after signing in. */
export const startSync = async (first = false): Promise<void> => {
  stopSync()
  const me = useIdentity.getState().me ?? (await loadIdentity())
  if (!me.username) return
  const saved = readJson<SyncRecord>(KEY)
  record = saved?.player === me.id && !first ? { ...saved, prints: saved.prints ?? {} } : { player: me.id, known: {}, dirty: {}, prints: {} }
  if (saved?.player === me.id && !first) await findMissed(record)
  else {
    // Offer everything on this device. What the account already has wins for settings, and is joined for the rest.
    const games = (await listArchive()).filter((game) => game.mode !== 'online' && game.ply > 0).slice(0, MOST_GAMES)
    for (const key of [...MAIN, ...games.map((game) => `game:${game.id}`)]) record.dirty[key] = 1
  }
  save()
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
    onArchiveChange((id) => mark(`game:${id}`)),
  ]
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onVisible)
  await syncNow()
}

export const stopSync = (): void => {
  clearTimeout(timer)
  for (const stop of stops) stop()
  stops = []
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('online', onVisible)
  if (record) removeKey(KEY)
  record = null
}
