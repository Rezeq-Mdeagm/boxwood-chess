import { PIECE_NAMES, PIECE_VALUES, explainMove, parseUci } from '../core/index.ts'
import type { Game, MoveLabel } from '../core/index.ts'

/** How each kind of move is spoken about: "Nf3 is a good move". */
export const VERDICTS: Record<MoveLabel, string> = {
  brilliant: 'is brilliant',
  great: 'is a great move',
  best: 'is the best move',
  good: 'is a good move',
  book: 'is a book move',
  inaccuracy: 'is an inaccuracy',
  mistake: 'is a mistake',
  miss: 'is a missed chance',
  blunder: 'is a blunder',
}

/** What a move does, in words. `ply` counts from 1. */
export const describePlayed = (game: Game, ply: number): string => {
  const move = game.moves[ply - 1]
  return move ? explainMove(game.branch(ply - 1), move, game.moves[ply - 2] ?? null).join(' ') : ''
}

/** What some other move would do in the position after `ply` half-moves. */
export const describeOther = (game: Game, ply: number, uci: string | null, most = 2): { san: string; text: string } | null => {
  const input = uci ? parseUci(uci) : null
  const before = input && game.branch(ply)
  const move = input && before?.branch().play(input)
  if (!before || !move) return null
  const last = game.moves[ply - 1]
  if (most && !move.mate && last?.captured && move.captured && last.to === move.to && PIECE_VALUES[move.captured] > PIECE_VALUES[last.captured]) {
    return { san: move.san, text: `That costs the ${PIECE_NAMES[move.captured]} for a ${PIECE_NAMES[last.captured]}.` }
  }
  return { san: move.san, text: explainMove(before, move, game.moves[ply - 1] ?? null).slice(0, most).join(' ') }
}
