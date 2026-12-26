import type { EngineLine } from './uci.ts'

export interface Level {
  id: number
  name: string
  /** What this opponent feels like to play. */
  blurb: string
  depth: number | null
  /** Longest thinking time, in milliseconds. */
  cap: number
  /** Stockfish's own strength setting. It can't go below 1320. */
  elo: number | null
  /** Levels below that pick from scored moves instead. A bigger spread means looser play. */
  spread: number | null
  /** How often to ignore the scores and play any legal move. */
  randomShare: number
}

/** Settings from test matches on Stockfish 19: each level won at least 75% of its games against the one below. */
export const LEVELS: readonly Level[] = [
  { id: 1, name: 'First steps', blurb: 'Hardly looks ahead and often gives pieces away. A good first opponent.', depth: 1, cap: 100, elo: null, spread: 220, randomShare: 0.2 },
  { id: 2, name: 'Beginner', blurb: 'Takes what you leave hanging, but misses most threats.', depth: 2, cap: 100, elo: null, spread: 140, randomShare: 0.1 },
  { id: 3, name: 'Casual', blurb: 'Plays sensible moves and still slips up now and then.', depth: 3, cap: 100, elo: null, spread: 90, randomShare: 0.05 },
  { id: 4, name: 'Improver', blurb: "Punishes loose pieces. Set to 1320 on the engine's rating scale.", depth: 8, cap: 300, elo: 1320, spread: null, randomShare: 0 },
  { id: 5, name: 'Club', blurb: "Makes plans and few simple mistakes. Set to 1600 on the engine's scale.", depth: 8, cap: 300, elo: 1600, spread: null, randomShare: 0 },
  { id: 6, name: 'Strong club', blurb: "Sharp tactics and solid endgames. Set to 1900 on the engine's scale.", depth: 10, cap: 300, elo: 1900, spread: null, randomShare: 0 },
  { id: 7, name: 'Expert', blurb: "Expect to be punished for every slip. Set to 2300 on the engine's scale.", depth: 10, cap: 300, elo: 2300, spread: null, randomShare: 0 },
  { id: 8, name: 'Maximum', blurb: 'The engine at full strength. No person beats this one.', depth: null, cap: 700, elo: null, spread: null, randomShare: 0 },
]

export const findLevel = (id: number): Level => LEVELS.find((level) => level.id === id) ?? (LEVELS[0] as Level)

/** Enough lines to score nearly every legal move. */
export const SCORED_MOVES = 60

export const goCommand = (level: Level): string =>
  level.depth === null ? `go movetime ${level.cap}` : `go depth ${level.depth} movetime ${level.cap}`

const LIMIT = 1000

/** A score kept between -1000 and 1000, with a forced mate counted as the limit. */
export const boundedScore = (line: EngineLine): number => {
  if (line.mate !== null) return line.mate > 0 ? LIMIT : -LIMIT
  return Math.max(-LIMIT, Math.min(LIMIT, line.cp ?? 0))
}

/** Picks a move at random, with better moves more likely. The spread sets how much more. */
export const pickByScore = (lines: readonly EngineLine[], spread: number, random: () => number = Math.random): string | null => {
  const scored = lines.flatMap((line) => (line.moves[0] ? [{ move: line.moves[0], score: boundedScore(line) }] : []))
  if (!scored.length) return null
  const best = Math.max(...scored.map((entry) => entry.score))
  const weights = scored.map((entry) => Math.exp(-(best - entry.score) / spread))
  let point = random() * weights.reduce((sum, weight) => sum + weight, 0)
  for (const [index, entry] of scored.entries()) {
    point -= weights[index] as number
    if (point < 0) return entry.move
  }
  return scored.at(-1)?.move ?? null
}

export const pickAny = (legal: readonly string[], random: () => number = Math.random): string | null =>
  legal[Math.floor(random() * legal.length)] ?? null
