import { create } from 'zustand'
import { PUZZLE_START_RATING, nextRating } from '../core/index.ts'
import type { Puzzle } from '../core/index.ts'
import { readJson, writeJson } from '../state/storage.ts'
import { dayNumber } from './library.ts'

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
  rushRuns: { at: number; score: number }[]
}

const KEY = 'boxwood.puzzles'
const KEEP_SEEN = 6000
const KEEP_HISTORY = 400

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
  rushRuns: [],
}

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
    rushRuns: list('rushRuns'),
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

export const countResult = (solved: boolean): void => {
  const state = usePuzzles.getState()
  setPuzzleStats(solved ? { solved: state.solved + 1 } : { failed: state.failed + 1 })
}

/** The streak as it stands today: it is lost once a whole day goes by without a solve. */
export const currentStreak = ({ dailyDay, streak }: Pick<PuzzleStats, 'dailyDay' | 'streak'>, today = dayNumber()): number =>
  dailyDay !== null && today - dailyDay <= 1 ? streak : 0

export const solveDaily = (today = dayNumber()): void => {
  const state = usePuzzles.getState()
  if (state.dailyDay === today) return
  const streak = currentStreak(state, today) + 1
  setPuzzleStats({ dailyDay: today, streak, bestStreak: Math.max(streak, state.bestStreak) })
}

export const finishRush = (score: number): boolean => {
  const { rushBest, rushRuns } = usePuzzles.getState()
  setPuzzleStats({
    rushBest: Math.max(rushBest, score),
    rushRuns: [...rushRuns, { at: Date.now(), score }].slice(-50),
  })
  return score > rushBest
}
