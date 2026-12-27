import type { ClockState, Color, Judged, MoveLabel, Outcome, TimeControl } from '../core/index.ts'
import type { Digest } from '../progress/digest.ts'
import { readJson, removeKey, writeJson } from './storage.ts'

export type GameMode = 'computer' | 'local' | 'online' | 'import'

/** A game as it is stored on the device. The moves are PGN, so repetitions survive a reload. */
export interface SavedGame {
  id: string
  mode: GameMode
  createdAt: number
  updatedAt: number
  pgn: string
  ply: number
  players: { w: string; b: string }
  control: TimeControl | null
  clock: ClockState | null
  clockHistory: ({ w: number; b: number } | null)[]
  outcome: Outcome | null
  level?: number
  human?: Color
  /** Hints or undo were used, so the game doesn't move the auto level. */
  helped?: boolean
  /** Started from a set position, so the result says nothing about the level. */
  practice?: boolean
  /** The ending being practiced. */
  ending?: string
  /** The coach is watching. Holds its mark for each move it has looked at. */
  coach?: (MoveLabel | null)[]
  /** Rating change from a rated online game, and the rating after it. */
  ratingChange?: number
  rating?: number
  /** What the engine thought of every position, once the game has been reviewed. */
  review?: Judged[]
  /** What came out of the review, for the statistics. */
  summary?: { accuracy: Record<Color, number | null>; brilliant: Record<Color, number>; labels?: Record<Color, Partial<Record<MoveLabel, number>>> }
  /** What else the statistics need to know, read from the moves once. */
  digest?: Digest
}

const CURRENT = 'boxwood.current'
const DATABASE = 'boxwood'
const STORE = 'games'

/** The unfinished game is also kept in localStorage, which is ready before the first screen is drawn. */
export const readCurrent = (): SavedGame | null => {
  const saved = readJson<SavedGame>(CURRENT)
  return saved && typeof saved.pgn === 'string' && typeof saved.id === 'string' ? saved : null
}

export const writeCurrent = (game: SavedGame): boolean => writeJson(CURRENT, game)

export const clearCurrent = (): void => removeKey(CURRENT)

const DELETED = 'boxwood.deleted'
const KEEP_DELETED = 500

/** Games the player deleted, with the time. An account passes this on, so a game goes from every device and stays gone. */
export const readDeleted = (): Record<string, number> => cleanDeleted(readJson(DELETED))

export const cleanDeleted = (value: unknown): Record<string, number> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value)
          .filter((entry): entry is [string, number] => typeof entry[1] === 'number')
          .sort(([, a], [, b]) => a - b)
          .slice(-KEEP_DELETED),
      )
    : {}

export const writeDeleted = (deleted: Record<string, number>): boolean => writeJson(DELETED, cleanDeleted(deleted))

let database: Promise<IDBDatabase> | null = null

const open = (): Promise<IDBDatabase> => {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: 'id' })
      store.createIndex('updatedAt', 'updatedAt')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Storage is not available'))
    request.onblocked = () => reject(new Error('Storage is busy in another tab'))
  })
  database.catch(() => {
    database = null
  })
  return database
}

const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open()
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Storage failed'))
  })
}

const changed = new Set<(id: string) => void>()

/** Tells the profile page and account sync when a saved game changes. */
export const onArchiveChange = (listener: (id: string) => void): (() => void) => {
  changed.add(listener)
  return () => changed.delete(listener)
}

export const saveToArchive = async (game: SavedGame, quiet = false): Promise<void> => {
  try {
    await run('readwrite', (store) => store.put(game))
    if (!quiet) changed.forEach((listener) => listener(game.id))
  } catch {
    // The current game is still safe in localStorage.
  }
}

let caughtUp: Promise<void> | null = null

/**
 * Closing the app right after a move can cut off the last save here. The game that was on the board is also in
 * localStorage, which never misses one, so the list is completed from there once after every start.
 */
const catchUp = (): Promise<void> => {
  caughtUp ??= (async () => {
    const current = readCurrent()
    if (!current || !(current.ply > 0)) return
    const stored = await run('readonly', (store) => store.get(current.id) as IDBRequest<SavedGame | undefined>)
    if (!stored || stored.updatedAt < current.updatedAt) await run('readwrite', (store) => store.put(current))
  })().catch(() => {
    caughtUp = null
  })
  return caughtUp
}

/** All saved games, newest first. Null when the storage doesn't answer, which must never be mistaken for "no games". */
export const readArchive = async (): Promise<SavedGame[] | null> => {
  await catchUp()
  try {
    const games = await run('readonly', (store) => store.getAll() as IDBRequest<SavedGame[]>)
    return games.sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    return null
  }
}

export const listArchive = async (): Promise<SavedGame[]> => {
  const current = readCurrent()
  return (await readArchive()) ?? (current ? [current] : [])
}

export const readFromArchive = async (id: string): Promise<SavedGame | null> => {
  const current = readCurrent()
  if (current?.id === id) return current
  try {
    return (await run('readonly', (store) => store.get(id) as IDBRequest<SavedGame | undefined>)) ?? null
  } catch {
    return null
  }
}

/** Takes a game off this device only. */
export const dropFromArchive = async (id: string): Promise<void> => {
  if (readCurrent()?.id === id) clearCurrent()
  try {
    await run('readwrite', (store) => store.delete(id))
  } catch {
    // Nothing was stored.
  }
  changed.forEach((listener) => listener(id))
}

/** The player deletes a game, here and on every device with the same account. */
export const deleteFromArchive = async (id: string): Promise<void> => {
  writeDeleted({ ...readDeleted(), [id]: Date.now() })
  await dropFromArchive(id)
}
