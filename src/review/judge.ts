import { forWhite } from '../core/index.ts'
import type { Game, Judged } from '../core/index.ts'
import { engine } from '../engine/engine.ts'

/** Half-moves of best play to keep for each position. */
const LINE = 6

/** A finished position needs no engine. */
export const judgeEnd = (game: Game): Judged | null => {
  const over = game.outcome()
  if (!over) return null
  if (!over.winner) return { score: { cp: 0, mate: null }, best: null }
  return { score: { cp: null, mate: over.winner === 'w' ? 1 : -1 }, best: null }
}

/** Asks the engine about one position. Null if something more urgent needed the engine. */
export const judge = async (game: Game, ply: number, kind: 'analysis' | 'hint' | 'background', go: string, choices = 2): Promise<Judged | null> => {
  const turn = game.fenAt(ply).split(' ')[1] === 'b' ? 'b' : 'w'
  // The next best move shows whether the best one was the only good one.
  const result = await engine().search({ kind, moves: game.uciMoves.slice(0, ply), startFen: game.startFen, go, multiPv: choices })
  const [line, other] = result?.lines ?? []
  if (!result || !line) return null
  return {
    score: forWhite(line, turn),
    best: result.best,
    ...(choices > 1 ? { second: other ? forWhite(other, turn) : null } : {}),
    line: line.moves.slice(0, LINE).join(' '),
  }
}
