import { create } from 'zustand'
import { PUZZLE_START_RATING, nextRating } from '../core/index.ts'
import type { Puzzle } from '../core/index.ts'
import { noticeProgress } from '../progress/notice.ts'
import { readJson, writeJson } from '../state/storage.ts'
import { findCategory, medalOnce, progressOf } from './categories.ts'
import type { Tier } from './categories.ts'
import { dayNumber, kindTotals } from './library.ts'

/** How one category is going. Only the first try at a new puzzle counts. */
export interface CategoryRecord {
  won: number
  tried: number
  /** Solved in a row, now and at best. */
  run: number
  best: number
  /** The best medal so far, from 0 for none to 4. */
  medal: number
}

/** A puzzle that went wrong, kept whole so it can come back without a download. */
export type SavedMistake = Puzzle & { at: number }

export type Push = 'easier' | 'level' | 'harder'
/** How far from the player's own rating the puzzles are. */
export const PUSH: Record<Push, number> = { easier: -250, level: 0, harder: 250 }

export interface PuzzleStats {
  rating: number
  /** Rated puzzles tried, which sets how fast the rating moves. */
  rated: number
  solved: number
  failed: number
  history: { at: number; rating: number }[]
  seen: string[]
  /** The last day the daily puzzle was solved, as a day number. */
  dailyDay: number | null
  streak: number
  bestStreak: number
  rushBest: number
  /** The best five-minute run. */
  rushLongBest: number
  rushRuns: { at: number; score: number }[]
  /** The most puzzles solved without a mistake in the streak mode. */
  streakBest: number
  categories: Record<string, CategoryRecord>
  mistakes: SavedMistake[]
  /** Solved and tried on each day, by day number. */
  days: Record<string, [won: number, tried: number]>
  /** Days whose daily puzzle has been solved, on the day or later. */
  dailyDone: number[]
  /** Brilliant and tricky moves found so far. */
  brilliant: number
  tricky: number
  push: Push
}

const KEY = 'boxwood.puzzles'
const KEEP_SEEN = 6000
const KEEP_HISTORY = 400
export const KEEP_MISTAKES = 120
const KEEP_DAYS = 370

const EMPTY: PuzzleStats = {
  rating: PUZZLE_START_RATING,
  rated: 0,
  solved: 0,
  failed: 0,
  history: [],
  seen: [],
  dailyDay: null,
  streak: 0,
  bestStreak: 0,
  rushBest: 0,
  rushLongBest: 0,
  rushRuns: [],
  streakBest: 0,
  categories: {},
  mistakes: [],
  days: {},
  dailyDone: [],
  brilliant: 0,
  tricky: 0,
  push: 'level',
}

const isMistake = (value: unknown): value is SavedMistake => {
  const { id, fen, moves, rating, themes, at } = (value ?? {}) as Partial<Record<keyof SavedMistake, unknown>>
  return typeof id === 'string' && typeof fen === 'string' && Array.isArray(moves) && typeof rating === 'number' && Array.isArray(themes) && typeof at === 'number'
}

const cleanCategories = (value: unknown): Record<string, CategoryRecord> => {
  const clean: Record<string, CategoryRecord> = {}
  for (const [id, record] of Object.entries((value ?? {}) as Record<string, Partial<CategoryRecord> | null>)) {
    const { won, tried, run, best, medal } = record ?? {}
    if (!findCategory(id) || ![won, tried, run, best].every((count) => typeof count === 'number' && count >= 0)) continue
    // Versions before this one worked the medal out each time.
    clean[id] = { won, tried, run, best, medal: typeof medal === 'number' ? Math.min(4, Math.max(0, Math.round(medal))) : medalOnce(id, won as number) } as CategoryRecord
  }
  return clean
}

const cleanDays = (value: unknown): PuzzleStats['days'] =>
  Object.fromEntries(
    Object.entries((value ?? {}) as Record<string, unknown>)
      .filter((entry): entry is [string, [number, number]] => Array.isArray(entry[1]) && entry[1].length === 2 && entry[1].every((count) => typeof count === 'number'))
      .slice(-KEEP_DAYS),
  )

export const cleanPuzzleStats = (value: unknown): PuzzleStats => {
  const saved = (value ?? {}) as Partial<Record<keyof PuzzleStats, unknown>>
  const number = (key: keyof PuzzleStats, fallback: number) =>
    typeof saved[key] === 'number' && Number.isFinite(saved[key]) ? (saved[key] as number) : fallback
  const list = <T>(key: keyof PuzzleStats): T[] => (Array.isArray(saved[key]) ? (saved[key] as T[]) : [])
  return {
    rating: number('rating', EMPTY.rating),
    rated: number('rated', 0),
    solved: number('solved', 0),
    failed: number('failed', 0),
    history: list('history'),
    seen: list('seen'),
    dailyDay: typeof saved.dailyDay === 'number' ? saved.dailyDay : null,
    streak: number('streak', 0),
    bestStreak: number('bestStreak', 0),
    rushBest: number('rushBest', 0),
    rushLongBest: number('rushLongBest', 0),
    rushRuns: list('rushRuns'),
    streakBest: number('streakBest', 0),
    categories: cleanCategories(saved.categories),
    mistakes: list<unknown>('mistakes').filter(isMistake).slice(-KEEP_MISTAKES),
    days: cleanDays(saved.days),
    // Versions before this list knew only the last day.
    dailyDone: list<unknown>('dailyDone').filter((day): day is number => typeof day === 'number').slice(-KEEP_DAYS),
    brilliant: number('brilliant', 0),
    tricky: number('tricky', 0),
    push: saved.push === 'easier' || saved.push === 'harder' ? saved.push : 'level',
  }
}

export const usePuzzles = create<PuzzleStats>(() => cleanPuzzleStats(typeof localStorage === 'undefined' ? null : readJson(KEY)))

export const setPuzzleStats = (changes: Partial<PuzzleStats>): void => {
  usePuzzles.setState(changes)
  writeJson(KEY, usePuzzles.getState())
}

export const markSeen = (puzzle: Puzzle): void => {
  const { seen } = usePuzzles.getState()
  if (seen.at(-1) === puzzle.id) return
  setPuzzleStats({ seen: [...seen.filter((id) => id !== puzzle.id), puzzle.id].slice(-KEEP_SEEN) })
}

/** Moves the puzzle rating. Called once per puzzle, for the first try only. Returns the change. */
export const rateFirstTry = (puzzle: Puzzle, solved: boolean): number => {
  const { rating, rated, history } = usePuzzles.getState()
  const next = nextRating(rating, puzzle.rating, solved ? 1 : 0, rated)
  setPuzzleStats({
    rating: next,
    rated: rated + 1,
    history: [...history, { at: Date.now(), rating: next }].slice(-KEEP_HISTORY),
  })
  return next - rating
}

/**
 * Remembers how a puzzle went. Called once per puzzle, when the first try is over.
 * A puzzle that comes back later can clear its mistake, but it doesn't count again.
 * Returns the medals this puzzle has won.
 */
export const recordPuzzle = (puzzle: Puzzle, clean: boolean, { again = false, today = dayNumber() } = {}): { category: string; tier: Tier }[] => {
  const totals = kindTotals()
  const medals: { category: string; tier: Tier }[] = []
  const state = usePuzzles.getState()
  const mistakes = state.mistakes.filter((entry) => entry.id !== puzzle.id)
  if (!clean) mistakes.push({ id: puzzle.id, fen: puzzle.fen, moves: [...puzzle.moves], rating: puzzle.rating, themes: [...puzzle.themes], at: Date.now() })
  const changes: Partial<PuzzleStats> = { mistakes: mistakes.slice(-KEEP_MISTAKES) }
  if (!again) {
    const categories = { ...state.categories }
    for (const id of puzzle.themes) {
      if (!findCategory(id)) continue
      const { won, tried, run, best, medal } = categories[id] ?? { won: 0, tried: 0, run: 0, best: 0, medal: 0 }
      const next = clean ? run + 1 : 0
      const total = totals?.[id]
      const now = clean && total ? progressOf(won + 1, total, medal) : null
      categories[id] = { won: won + (clean ? 1 : 0), tried: tried + 1, run: next, best: Math.max(best, next), medal: now?.medal ?? medal }
      if (now && total && now.medal > progressOf(won, total, medal).medal) medals.push({ category: id, tier: now.tier })
    }
    const [won, tried] = state.days[today] ?? [0, 0]
    const days = Object.entries({ ...state.days, [today]: [won + (clean ? 1 : 0), tried + 1] as [number, number] }).slice(-KEEP_DAYS)
    Object.assign(changes, { categories, days: Object.fromEntries(days) })
    Object.assign(changes, clean ? { solved: state.solved + 1 } : { failed: state.failed + 1 })
  }
  setPuzzleStats(changes)
  if (clean && !again) noticeProgress('puzzles', null, medals.length ? 3400 : 1200)
  return medals
}

/** Counts a special move found without help. */
export const countSpecial = (kind: 'brilliant' | 'tricky'): void => setPuzzleStats({ [kind]: usePuzzles.getState()[kind] + 1 })

/** The share solved at the first try, or null before the first one. */
export const successRate = ({ won, tried }: Pick<CategoryRecord, 'won' | 'tried'>): number | null => (tried ? won / tried : null)

/** The category that would gain most from practice: tried a few times and going worst. */
export const weakestCategory = (stats: Pick<PuzzleStats, 'categories'>): string | null => {
  const known = Object.entries(stats.categories).filter(([, record]) => record.tried >= 5 && record.won / record.tried < 0.75)
  known.sort(([, a], [, b]) => a.won / a.tried - b.won / b.tried || b.tried - a.tried)
  return known[0]?.[0] ?? null
}

/** The streak as it stands today: it is lost once a whole day goes by without a solve. */
export const currentStreak = ({ dailyDay, streak }: Pick<PuzzleStats, 'dailyDay' | 'streak'>, today = dayNumber()): number =>
  dailyDay !== null && today - dailyDay <= 1 ? streak : 0

/** Solving a day's puzzle later fills in the calendar, but only today's keeps the streak going. */
export const solveDaily = (day = dayNumber(), today = dayNumber()): void => {
  const state = usePuzzles.getState()
  if (!state.dailyDone.includes(day)) setPuzzleStats({ dailyDone: [...state.dailyDone, day].sort((a, b) => a - b).slice(-KEEP_DAYS) })
  if (day !== today || state.dailyDay === today) return
  const streak = currentStreak(state, today) + 1
  setPuzzleStats({ dailyDay: today, streak, bestStreak: Math.max(streak, state.bestStreak) })
}

export type RushLength = 3 | 5

export const finishRush = (score: number, minutes: RushLength = 3): boolean => {
  const { rushBest, rushLongBest, rushRuns } = usePuzzles.getState()
  const best = minutes === 5 ? rushLongBest : rushBest
  setPuzzleStats({
    [minutes === 5 ? 'rushLongBest' : 'rushBest']: Math.max(best, score),
    rushRuns: [...rushRuns, { at: Date.now(), score }].slice(-50),
  })
  noticeProgress('puzzles', null, 1800)
  return score > best
}

export const finishStreak = (score: number): boolean => {
  const { streakBest } = usePuzzles.getState()
  if (score > streakBest) {
    setPuzzleStats({ streakBest: score })
    noticeProgress('puzzles', null, 1800)
  }
  return score > streakBest
}
