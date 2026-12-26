import type { ClockState, Color, Judged, MoveLabel, Outcome, TimeControl } from '../core/index.ts'
import type { Digest } from '../progress/digest.ts'
import { readJson, writeJson } from './storage.ts'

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
  summary?: { accuracy: Record<Color, number | null>; brilliant: Record<Color, number> }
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

export const listArchive = async (): Promise<SavedGame[]> => {
  try {
    const games = await run('readonly', (store) => store.getAll() as IDBRequest<SavedGame[]>)
    return games.sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    const current = readCurrent()
    return current ? [current] : []
  }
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

export const deleteFromArchive = async (id: string): Promise<void> => {
  try {
    await run('readwrite', (store) => store.delete(id))
    changed.forEach((listener) => listener(id))
  } catch {
    // Nothing was stored.
  }
}
