import { MOVE_LABELS } from '../core/index.ts'
import type { Color, MoveLabel, OpeningBook } from '../core/index.ts'
import type { LearnStats } from '../learn/learn-store.ts'
import { lessonsDone } from '../learn/progress.ts'
import { allJudged } from '../progress/game-stats.ts'
import type { GameStats, OpeningRow, Tally } from '../progress/game-stats.ts'
import { TROPHIES } from '../progress/trophies.ts'
import type { PuzzleStats } from '../puzzles/puzzle-store.ts'
import type { LevelRecord } from '../state/stats.ts'
import { average } from '../stats/numbers.ts'
import type { RatingPoint } from '../ui/RatingGraph.tsx'

/** What a player's devices tell the server, so others can look at it. It is small, and nothing in it is free text. */
export interface PublicStats {
  games: { all: Tally; white: Tally; black: Tally; computer: number; online: number; bestRun: number }
  moves: {
    games: number
    labels: Record<MoveLabel, number>
    accuracy: number | null
    white: number | null
    black: number | null
    lately: RatingPoint[]
  }
  puzzles: Record<'rating' | 'rated' | 'best' | 'solved' | 'failed' | 'rush' | 'streak' | 'daily' | 'brilliant' | 'tricky', number> & { history: RatingPoint[] }
  openings: Record<Color, OpeningRow[]>
  levels: Record<string, LevelRecord>
  /** How far each trophy is, by its id. `steps` is all of them together. */
  trophies: { steps: number; won: Record<string, number> }
  learn: { lessons: number; lines: number; endings: number }
}

/** Points spread evenly over the whole way, the first and the last included. */
export const thin = <T>(points: readonly T[], most: number): T[] =>
  points.length <= most ? [...points] : Array.from({ length: most }, (_, index) => points[Math.round((index * (points.length - 1)) / (most - 1))] as T)

const pack = (points: readonly RatingPoint[], most: number) => thin(points, most).map(({ at, rating }) => [at, rating])
const short = ({ win, draw, loss }: Tally) => ({ win, draw, loss })

export interface Sources {
  games: GameStats
  puzzles: PuzzleStats
  levels: Record<string, LevelRecord>
  learn: LearnStats
  won: Record<string, { step: number }>
}

/** Everything worth showing, as it is stored on the server. Read it again with `readPublicStats`. */
export const makePublicStats = ({ games, puzzles, levels, learn, won }: Sources) => {
  const judged = allJudged(games)
  const exact = (color?: Color) => {
    const values = judged.accuracy.filter((point) => !color || point.color === color).map((point) => point.rating)
    return values.length ? Math.round(average(values)) : null
  }
  return {
    v: 1,
    games: { all: short(games), white: short(games.white), black: short(games.black), computer: games.computer, online: games.online, bestRun: games.bestRun },
    moves: { games: judged.games, labels: judged.labels, accuracy: exact(), white: exact('w'), black: exact('b'), lately: pack(judged.accuracy.slice(-40), 40) },
    puzzles: {
      rating: puzzles.rated ? puzzles.rating : 0,
      rated: puzzles.rated,
      best: puzzles.rated ? Math.max(puzzles.rating, ...puzzles.history.map((entry) => entry.rating)) : 0,
      solved: puzzles.solved,
      failed: puzzles.failed,
      rush: Math.max(puzzles.rushBest, puzzles.rushLongBest),
      streak: puzzles.streakBest,
      daily: puzzles.bestStreak,
      brilliant: puzzles.brilliant,
      tricky: puzzles.tricky,
      history: pack(puzzles.history, 60),
    },
    openings: {
      w: games.openings.w.slice(0, 5).map((row) => [row.name, row.win, row.draw, row.loss]),
      b: games.openings.b.slice(0, 5).map((row) => [row.name, row.win, row.draw, row.loss]),
    },
    levels: Object.fromEntries(Object.entries(levels).map(([id, record]) => [id, short(record)])),
    trophies: { steps: Object.values(won).reduce((sum, { step }) => sum + step, 0), won: Object.fromEntries(Object.entries(won).map(([id, { step }]) => [id, step])) },
    learn: { lessons: lessonsDone(learn), lines: Object.values(learn.lines).filter(Boolean).length, endings: Object.values(learn.endings).filter((entry) => entry.won > 0).length },
  }
}

// ---- Reading what someone else's device has sent. It could be anything. ----

type Loose = Record<string, unknown>
const inside = (value: unknown, name: string): Loose => {
  const found = value && typeof value === 'object' ? (value as Loose)[name] : null
  return found && typeof found === 'object' ? (found as Loose) : {}
}
const count = (value: unknown, most = 1_000_000): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(most, Math.round(value))) : 0)
const outOf100 = (value: unknown): number | null => (typeof value === 'number' && value >= 0 && value <= 100 ? Math.round(value) : null)
const tally = (value: unknown): Tally => {
  const { win, draw, loss } = (value && typeof value === 'object' ? value : {}) as Loose
  return { win: count(win), draw: count(draw), loss: count(loss) }
}
const EARLIEST = Date.UTC(2020, 0)
const points = (value: unknown, most: number): RatingPoint[] =>
  (Array.isArray(value) ? (value as unknown[]) : [])
    .slice(-100)
    .flatMap((entry) => {
      const [at, rating] = Array.isArray(entry) ? (entry as unknown[]) : []
      return typeof at === 'number' && at > EARLIEST && at < Date.now() + 86_400_000 && typeof rating === 'number' ? [{ at, rating: count(rating, most) }] : []
    })
    .sort((a, b) => a.at - b.at)

/** The names of all openings without their lines, such as "Sicilian Defense". */
export const openingNames = (book: OpeningBook): ReadonlySet<string> => new Set(Object.values(book).map(([, name]) => name.split(':')[0] as string))

/** Another player's statistics, with everything odd left out. Null if they haven't sent any. */
export const readPublicStats = (value: unknown, names: ReadonlySet<string> | null): PublicStats | null => {
  if (!value || typeof value !== 'object' || !('v' in value)) return null
  const [games, moves, puzzles, openings, levels, trophies, learn] = ['games', 'moves', 'puzzles', 'openings', 'levels', 'trophies', 'learn'].map((name) => inside(value, name)) as [Loose, Loose, Loose, Loose, Loose, Loose, Loose]
  const labels = inside(moves, 'labels')
  const won = inside(trophies, 'won')
  const steps = Object.fromEntries(TROPHIES.map((trophy) => [trophy.id, count(won[trophy.id], trophy.goals.length)]).filter(([, step]) => step))
  const rows = (list: unknown): OpeningRow[] =>
    (Array.isArray(list) ? (list as unknown[]) : []).slice(0, 5).flatMap((entry) => {
      const [name, win, draw, loss] = Array.isArray(entry) ? (entry as unknown[]) : []
      // Only names from the list of openings, so nobody can write something here.
      return typeof name === 'string' && names?.has(name) ? [{ name, win: count(win), draw: count(draw), loss: count(loss) }] : []
    })
  const puzzle = (name: string, most?: number) => count(puzzles[name], most)
  return {
    games: { all: tally(games['all']), white: tally(games['white']), black: tally(games['black']), computer: count(games['computer']), online: count(games['online']), bestRun: count(games['bestRun']) },
    moves: {
      games: count(moves['games']),
      labels: Object.fromEntries(MOVE_LABELS.map((label) => [label, count(labels[label])])) as Record<MoveLabel, number>,
      accuracy: outOf100(moves['accuracy']),
      white: outOf100(moves['white']),
      black: outOf100(moves['black']),
      lately: points(moves['lately'], 100),
    },
    puzzles: {
      rating: puzzle('rating', 4000),
      rated: puzzle('rated'),
      best: puzzle('best', 4000),
      solved: puzzle('solved'),
      failed: puzzle('failed'),
      rush: puzzle('rush', 999),
      streak: puzzle('streak', 9999),
      daily: puzzle('daily', 9999),
      brilliant: puzzle('brilliant'),
      tricky: puzzle('tricky'),
      history: points(puzzles['history'], 4000),
    },
    openings: { w: rows(openings['w']), b: rows(openings['b']) },
    levels: Object.fromEntries(['1', '2', '3', '4', '5', '6', '7', '8'].map((id) => [id, tally(levels[id])])),
    trophies: { steps: Object.values(steps).reduce<number>((sum, step) => sum + Number(step), 0), won: steps as Record<string, number> },
    learn: { lessons: count(learn['lessons'], 999), lines: count(learn['lines'], 999), endings: count(learn['endings'], 999) },
  }
}
