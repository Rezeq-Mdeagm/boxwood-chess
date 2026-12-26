import { useEffect, useState } from 'react'
import { forWhite } from '../core/index.ts'
import type { Game, Score } from '../core/index.ts'
import { engine } from './engine.ts'

/** A running evaluation of the position on the board, for the evaluation bar. */
export const useEvaluation = (game: Game, ply: number, enabled: boolean): Score | null => {
  const [score, setScore] = useState<Score | null>(null)
  const fen = game.fenAt(ply)
  useEffect(() => {
    if (!enabled) {
      setScore(null)
      return
    }
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w'
    let current = true
    // A short pause keeps stepping quickly through moves from flooding the engine.
    const timer = setTimeout(() => {
      engine()
        .search({
          kind: 'analysis',
          moves: game.uciMoves.slice(0, ply),
          startFen: game.startFen,
          go: 'go depth 16 movetime 600',
          onLine: (line) => {
            if (current && line.rank === 1 && line.depth >= 6) setScore(forWhite(line, turn))
          },
        })
        .catch(() => {})
    }, 90)
    return () => {
      current = false
      clearTimeout(timer)
      engine().cancel('analysis')
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, ply, enabled, game])
  return score
}
