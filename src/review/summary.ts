import { MOVE_LABELS, accuracyOf, factsOf, labelMoves, openingDepth } from '../core/index.ts'
import type { Color, Game, Judged, MoveLabel, OpeningBook } from '../core/index.ts'
import type { SavedGame } from '../state/archive.ts'

export type LabelCounts = Partial<Record<MoveLabel, number>>

/** What the statistics need from a reviewed game: how exact each side was, and how many moves of each kind it played. */
export const summarize = (game: Game, review: readonly Judged[], book: OpeningBook | null): NonNullable<SavedGame['summary']> => {
  const { moves } = game
  const facts = (index: number) => factsOf(game.branch(index), moves[index] as (typeof moves)[number], moves[index - 1] ?? null)
  const labels = labelMoves(review, moves, { facts, book: book ? openingDepth(book, game) : 0 })
  const count = (color: Color): LabelCounts => {
    const counts: LabelCounts = {}
    labels.forEach((label, index) => {
      if (label && moves[index]?.color === color) counts[label] = (counts[label] ?? 0) + 1
    })
    return counts
  }
  const counted = { w: count('w'), b: count('b') }
  return {
    accuracy: { w: accuracyOf(review, moves, 'w'), b: accuracyOf(review, moves, 'b') },
    brilliant: { w: counted.w.brilliant ?? 0, b: counted.b.brilliant ?? 0 },
    labels: counted,
  }
}

export const sumLabels = (list: readonly LabelCounts[]): Record<MoveLabel, number> =>
  Object.fromEntries(MOVE_LABELS.map((label) => [label, list.reduce((sum, counts) => sum + (counts[label] ?? 0), 0)])) as Record<MoveLabel, number>
