import { Game, findOpening, kingSquare, materialBalance } from '../core/index.ts'
import type { OpeningBook } from '../core/index.ts'
import type { SavedGame } from '../state/archive.ts'

/** Special things that can happen in a game you play. */
export type Feat =
  | 'quick-win'
  | 'marathon'
  | 'comeback'
  | 'pawn-mate'
  | 'knight-mate'
  | 'back-row-mate'
  | 'long-castle'
  | 'en-passant'
  | 'small-promotion'

/** What the statistics need to know about one game, so it is read only once. */
export interface Digest {
  v: 1
  /** The family of the opening, such as "Sicilian Defense". */
  opening: string | null
  feats: Feat[]
}

/** Whether a game says something about the player: finished, really played, and not from a set position. */
export const counts = (game: SavedGame): boolean =>
  Boolean(game.human && game.outcome) &&
  !game.practice &&
  (game.mode === 'computer' || game.mode === 'online') &&
  !['aborted', 'both-left', 'imported'].includes(game.outcome?.reason ?? '')

export const digestOf = (saved: SavedGame, book: OpeningBook | null): Digest => {
  const game = Game.fromPgn(saved.pgn)
  const opening = book ? (findOpening(book, game)?.name.split(':')[0] ?? null) : null
  const me = saved.human
  if (!me || !counts(saved)) return { v: 1, opening, feats: [] }
  const feats = new Set<Feat>()
  const mine = game.moves.filter((move) => move.color === me)
  const won = saved.outcome?.winner === me
  const last = game.lastMove
  if (mine.length >= 80) feats.add('marathon')
  if (mine.some((move) => move.kind === 'en-passant')) feats.add('en-passant')
  if (mine.some((move) => move.promotion && move.promotion !== 'q')) feats.add('small-promotion')
  if (won) {
    if (mine.length <= 20) feats.add('quick-win')
    if (mine.some((move) => move.kind === 'castle-queen')) feats.add('long-castle')
    const sign = me === 'w' ? 1 : -1
    // Two half-moves in a row, so a piece that is taken straight back doesn't count as being behind.
    if (game.moves.some((move, index) => index > 0 && [move, game.moves[index - 1]].every((entry) => entry && sign * materialBalance(entry.fenAfter) <= -5))) feats.add('comeback')
    if (last?.mate && last.color === me) {
      if (last.piece === 'p' && !last.promotion) feats.add('pawn-mate')
      if (last.piece === 'n') feats.add('knight-mate')
      const king = kingSquare(last.fenAfter, me === 'w' ? 'b' : 'w')
      const row = me === 'w' ? '8' : '1'
      if ((last.piece === 'r' || last.piece === 'q') && last.to[1] === row && king?.[1] === row) feats.add('back-row-mate')
    }
  }
  return { v: 1, opening, feats: [...feats] }
}
