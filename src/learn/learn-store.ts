import { create } from 'zustand'
import { readJson, writeJson } from '../state/storage.ts'
import { noticeProgress } from '../progress/notice.ts'

export type Stars = 0 | 1 | 2 | 3

export interface LearnStats {
  /** Stars for each finished lesson, by its id. */
  lessons: Record<string, number>
  /** Stars for each opening line, as "opening/line". */
  lines: Record<string, number>
  endings: Record<string, { won: number; tried: number; best: number }>
  /** The most squares found in half a minute, from each side of the board. */
  squares: { w: number; b: number }
}

const KEY = 'boxwood.learn'
export const EMPTY_LEARN: LearnStats = { lessons: {}, lines: {}, endings: {}, squares: { w: 0, b: 0 } }

const count = (value: unknown, most = 1e6): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(most, Math.round(value))) : 0)
const eachOf = <T>(value: unknown, read: (entry: unknown) => T): Record<string, T> =>
  value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, read(entry)])) : {}

/** Old or damaged saves can't break the app. */
export const cleanLearn = (saved: unknown): LearnStats => {
  const from = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof LearnStats, unknown>>
  const squares = (from.squares && typeof from.squares === 'object' ? from.squares : {}) as { w?: unknown; b?: unknown }
  return {
    lessons: eachOf(from.lessons, (stars) => count(stars, 3)),
    lines: eachOf(from.lines, (stars) => count(stars, 3)),
    endings: eachOf(from.endings, (entry) => {
      const { won, tried, best } = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
      return { won: count(won), tried: count(tried), best: count(best) }
    }),
    squares: { w: count(squares.w), b: count(squares.b) },
  }
}

export const useLearn = create<LearnStats>(() => cleanLearn(readJson(KEY)))

const change = (update: (stats: LearnStats) => Partial<LearnStats>) => {
  useLearn.setState((stats) => update(stats))
  writeJson(KEY, useLearn.getState())
}

/** Replaces everything, after merging with what an account has. */
export const setLearn = (stats: LearnStats): void => change(() => stats)

/** Two devices of one account: the better result wins everywhere. */
export const mergeLearn = (a: LearnStats, b: LearnStats): LearnStats => {
  const better = (x: Record<string, number>, y: Record<string, number>) =>
    Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((key) => [key, Math.max(x[key] ?? 0, y[key] ?? 0)]))
  const endings: LearnStats['endings'] = { ...a.endings }
  for (const [id, theirs] of Object.entries(b.endings)) {
    const mine = endings[id]
    endings[id] = mine
      ? { won: Math.max(mine.won, theirs.won), tried: Math.max(mine.tried, theirs.tried), best: Math.min(mine.best || Infinity, theirs.best || Infinity) === Infinity ? 0 : Math.min(mine.best || Infinity, theirs.best || Infinity) }
      : theirs
  }
  return {
    lessons: better(a.lessons, b.lessons),
    lines: better(a.lines, b.lines),
    endings,
    squares: { w: Math.max(a.squares.w, b.squares.w), b: Math.max(a.squares.b, b.squares.b) },
  }
}

/** 3 for no slips, 2 for one or two, 1 for getting there. */
export const starsFor = (slips: number): Stars => (slips === 0 ? 3 : slips <= 2 ? 2 : 1)

export const finishLesson = (id: string, stars: number): void => {
  change(({ lessons }) => ({ lessons: { ...lessons, [id]: Math.max(lessons[id] ?? 0, stars) } }))
  noticeProgress('learn', 'lessons', 1500)
}

export const finishLine = (opening: string, line: string, stars: number): void => {
  change(({ lines }) => ({ lines: { ...lines, [`${opening}/${line}`]: Math.max(lines[`${opening}/${line}`] ?? 0, stars) } }))
  noticeProgress('learn', 'lessons', 1500)
}

export const recordEnding = (id: string, won: boolean, moves: number): void => {
  change(({ endings }) => {
    const before = endings[id] ?? { won: 0, tried: 0, best: 0 }
    const best = won ? (before.best ? Math.min(before.best, moves) : moves) : before.best
    return { endings: { ...endings, [id]: { won: before.won + (won ? 1 : 0), tried: before.tried + 1, best } } }
  })
  if (won) noticeProgress('learn', 'lessons', 2600)
}

/** Returns true for a new best. */
export const recordSquares = (side: 'w' | 'b', score: number): boolean => {
  if (score <= useLearn.getState().squares[side]) return false
  change(({ squares }) => ({ squares: { ...squares, [side]: score } }))
  noticeProgress('learn', null, 1500)
  return true
}
