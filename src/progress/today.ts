import { create } from 'zustand'
import { dayNumber } from '../puzzles/library.ts'
import type { PuzzleStats } from '../puzzles/puzzle-store.ts'
import { readJson, writeJson } from '../state/storage.ts'

/** What was done on each day, by day number. Puzzles keep their own count. */
export interface DayLog {
  games: number
  lessons: number
}

const KEY = 'boxwood.days'
const KEEP = 370

const clean = (saved: unknown): Record<string, DayLog> =>
  saved && typeof saved === 'object'
    ? Object.fromEntries(
        Object.entries(saved as Record<string, Partial<DayLog> | null>)
          .filter(([day]) => /^\d+$/.test(day))
          .map(([day, entry]): [string, DayLog] => [day, { games: Number(entry?.games) || 0, lessons: Number(entry?.lessons) || 0 }])
          .slice(-KEEP),
      )
    : {}

export const useDays = create<{ days: Record<string, DayLog> }>(() => ({ days: clean(readJson(KEY)) }))

export const logDay = (what: keyof DayLog, today = dayNumber()): void => {
  const { days } = useDays.getState()
  const { games, lessons } = days[today] ?? { games: 0, lessons: 0 }
  setDays({ ...days, [today]: what === 'games' ? { games: games + 1, lessons } : { games, lessons: lessons + 1 } })
}

export const setDays = (days: Record<string, DayLog>): void => {
  const next = Object.fromEntries(Object.entries(days).slice(-KEEP))
  useDays.setState({ days: next })
  writeJson(KEY, next)
}

/** Two devices of one account: the fuller day wins. */
export const mergeDays = (a: Record<string, DayLog>, b: unknown): Record<string, DayLog> => {
  const joined = { ...a }
  for (const [day, entry] of Object.entries(clean(b))) {
    const mine = joined[day]
    joined[day] = mine ? { games: Math.max(mine.games, entry.games), lessons: Math.max(mine.lessons, entry.lessons) } : entry
  }
  return joined
}

export interface DayGoal {
  id: 'daily' | 'game' | 'practice'
  name: string
  done: boolean
  /** How far along it is, when it takes more than one step. */
  count?: string
  to: string
}

const PRACTICE = 5

export const goalsFor = (puzzles: Pick<PuzzleStats, 'days' | 'dailyDone'>, days: Record<string, DayLog>, today = dayNumber()): DayGoal[] => {
  const log = days[today]
  const solved = puzzles.days[today]?.[0] ?? 0
  const learned = Boolean(log?.lessons)
  return [
    { id: 'daily', name: "Solve today's puzzle", done: puzzles.dailyDone.includes(today), to: '/puzzles/daily' },
    { id: 'game', name: 'Finish a game', done: Boolean(log?.games), to: '/computer' },
    {
      id: 'practice',
      name: `Solve ${PRACTICE} puzzles or learn something new`,
      done: learned || solved >= PRACTICE,
      ...(learned || solved >= PRACTICE || !solved ? {} : { count: `${solved} of ${PRACTICE}` }),
      to: '/puzzles/rated',
    },
  ]
}

/** Days in a row with at least one thing done. Today counts once something happened, and doesn't break the row before. */
export const activeDays = (puzzles: Pick<PuzzleStats, 'days'>, days: Record<string, DayLog>, today = dayNumber()): number => {
  const active = (day: number) => Boolean(puzzles.days[day]?.[0] || days[day]?.games || days[day]?.lessons)
  let day = active(today) ? today : today - 1
  let row = 0
  while (active(day)) {
    row += 1
    day -= 1
  }
  return row
}
