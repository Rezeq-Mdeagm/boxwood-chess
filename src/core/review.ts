import { winChance } from './evaluation.ts'
import type { Score } from './evaluation.ts'
import type { Color } from './types.ts'

export type MoveLabel = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export const MOVE_LABELS: readonly MoveLabel[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder']

/** How much of the winning chances a move gives away before it gets each label. */
export const LABEL_LIMITS = { inaccuracy: 0.05, mistake: 0.1, blunder: 0.15 } as const

/** What the engine thinks of one position in a game. */
export interface Judged {
  score: Score
  /** The best move here, such as "e2e4". Null once the game is over. */
  best: string | null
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

/** Labels every move that has been looked at so far. `judged[n]` is the position after n half-moves. */
export const labelMoves = (
  judged: readonly (Judged | null)[],
  moves: readonly { color: Color; uci: string }[],
): (MoveLabel | null)[] =>
  moves.map((move, index) => {
    const before = judged[index]
    const after = judged[index + 1]
    return before && after ? labelMove(before, after, move.color, move.uci) : null
  })

export const isSlip = (label: MoveLabel | null | undefined): boolean =>
  label === 'inaccuracy' || label === 'mistake' || label === 'blunder'
