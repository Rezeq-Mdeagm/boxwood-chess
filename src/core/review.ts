import { winChance } from './evaluation.ts'
import type { Score } from './evaluation.ts'
import type { MoveFacts } from './explain.ts'
import type { Color } from './types.ts'

export type MoveLabel = 'brilliant' | 'great' | 'best' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder'

/** From the finest to the worst. */
export const MOVE_LABELS: readonly MoveLabel[] = ['brilliant', 'great', 'best', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']

/** How much of the winning chances a move gives away before it gets each label. */
export const LABEL_LIMITS = { inaccuracy: 0.05, mistake: 0.1, blunder: 0.15 } as const

/** What the engine thinks of one position in a game. */
export interface Judged {
  score: Score
  /** The best move here, such as "e2e4". Null once the game is over. */
  best: string | null
  /** The score of the next best move, if there was another one. Reviews saved by older versions don't have it. */
  second?: Score | null
  /** Best play for both sides from here, such as "e2e4 e7e5 g1f3". */
  line?: string
}

/** The mover's own chance of winning, from 0 to 1. */
export const chanceFor = (score: Score, color: Color): number => (color === 'w' ? winChance(score) : 1 - winChance(score))

/** How far a move lowered the mover's winning chances, from 0 to 1. */
export const chanceLost = (before: Score, after: Score, mover: Color): number =>
  Math.max(0, chanceFor(before, mover) - chanceFor(after, mover))

export const labelMove = (before: Judged, after: Judged, mover: Color, played: string): MoveLabel => {
  if (before.best === played) return 'best'
  const lost = chanceLost(before.score, after.score, mover)
  if (lost >= LABEL_LIMITS.blunder) return 'blunder'
  if (lost >= LABEL_LIMITS.mistake) return 'mistake'
  if (lost >= LABEL_LIMITS.inaccuracy) return 'inaccuracy'
  return 'good'
}

/** What the board says about a move, for the labels that the scores alone can't give. */
export interface Extras {
  /** Half-moves at the start that follow a known opening. */
  book?: number
  /** Facts about one move. Only asked for when they could matter, because they take a moment to work out. */
  facts?: (index: number) => Pick<MoveFacts, 'offered' | 'recapture' | 'free' | 'choices'>
}

/** The gap to the next best move, in winning chances, that makes the best one hard to do without. */
const ONLY_MOVE = 0.12

/** Labels every move that has been looked at so far. `judged[n]` is the position after n half-moves. */
export const labelMoves = (
  judged: readonly (Judged | null)[],
  moves: readonly { color: Color; uci: string }[],
  { book = 0, facts }: Extras = {},
): (MoveLabel | null)[] =>
  moves.map((move, index) => {
    const before = judged[index]
    const after = judged[index + 1]
    if (!before || !after) return null
    const label = labelMove(before, after, move.color, move.uci)
    const lost = chanceLost(before.score, after.score, move.color)
    const now = chanceFor(after.score, move.color)
    if (label === 'mistake' || label === 'blunder') {
      // The other side had just slipped, and this lets it off the hook without losing the game.
      const earlier = judged[index - 1]
      const theirs = earlier && index ? chanceLost(earlier.score, before.score, (moves[index - 1] as { color: Color }).color) : 0
      return theirs >= LABEL_LIMITS.mistake && now >= 0.4 ? 'miss' : label
    }
    if (label === 'inaccuracy') return label
    if (index < book) return 'book'
    if (!facts || (label !== 'best' && lost > 0.02)) return label
    // With another move just as winning, giving something up is a flourish and not a find.
    const other = before.second ? chanceFor(before.second, move.color) : null
    if (now >= 0.5 && (other === null || other < 0.95)) {
      const { offered, recapture, choices } = facts(index)
      if (offered && !recapture && choices > 1) return 'brilliant'
    }
    if (label === 'best' && other !== null && chanceFor(before.score, move.color) - other >= ONLY_MOVE) {
      const { recapture, free, choices } = facts(index)
      if (!recapture && !free && choices > 1) return 'great'
    }
    return label
  })

export const isSlip = (label: MoveLabel | null | undefined): boolean =>
  label === 'inaccuracy' || label === 'mistake' || label === 'miss' || label === 'blunder'

/** How close one move came to the best one, from 0 to 100. This is the curve Lichess uses. */
export const moveAccuracy = (lost: number): number => Math.max(0, Math.min(100, 103.1668 * Math.exp(-4.354 * lost) - 3.1669))

/**
 * How well a side played, from 0 to 100, or null before any of its moves has been judged.
 * Halfway between the plain average and the harmonic one, so a single disaster shows.
 */
export const accuracyOf = (judged: readonly (Judged | null)[], moves: readonly { color: Color }[], color: Color): number | null => {
  const scores = moves.flatMap((move, index) => {
    const before = judged[index]
    const after = judged[index + 1]
    return move.color === color && before && after ? [moveAccuracy(chanceLost(before.score, after.score, color))] : []
  })
  if (!scores.length) return null
  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length
  const harmonic = scores.length / scores.reduce((sum, score) => sum + 1 / Math.max(5, score), 0)
  return (mean + harmonic) / 2
}
