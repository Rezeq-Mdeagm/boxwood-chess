import { useCallback, useEffect, useMemo, useState } from 'react'
import { Game, chanceLost, forWhite, labelMoves } from '../core/index.ts'
import type { Judged, MoveInput, MoveLabel } from '../core/index.ts'
import { engine } from '../engine/engine.ts'
import { saveToArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'

/** Deep enough to catch what matters, short enough that a whole game takes well under a minute. */
const LOOK = 'go depth 16 movetime 260'

/** The last position of a game needs no engine. */
const judgeEnd = (game: Game): Judged | null => {
  const over = game.outcome()
  if (!over || over.reason === 'threefold' || over.reason === 'fifty-moves') return over ? { score: { cp: 0, mate: null }, best: null } : null
  return { score: over.winner ? { cp: null, mate: over.winner === 'w' ? 1 : -1 } : { cp: 0, mate: null }, best: null }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const look = async (game: Game, ply: number, kind: 'analysis' | 'hint', go: string): Promise<Judged | null> => {
  const result = await engine().search({ kind, moves: game.uciMoves.slice(0, ply), startFen: game.startFen, go })
  const line = result?.lines[0]
  if (!result || !line) return null
  const turn = game.fenAt(ply).split(' ')[1] === 'b' ? 'b' : 'w'
  return { score: forWhite(line, turn), best: result.best }
}

export interface Review {
  judged: readonly (Judged | null)[]
  labels: readonly (MoveLabel | null)[]
  /** Positions looked at so far. */
  done: number
  problem: boolean
  /** Judges a different move in a position of this game. Resolves with how much of the winning chances it loses. */
  tryMove: (ply: number, move: MoveInput) => Promise<number | null>
}

/** Goes through a game with the engine, one position after another, and keeps the result with the saved game. */
export const useReview = (saved: SavedGame, game: Game): Review => {
  const total = game.ply + 1
  const [judged, setJudged] = useState<readonly (Judged | null)[]>(() =>
    saved.review?.length === total ? saved.review : Array.from({ length: total }, () => null),
  )
  const [problem, setProblem] = useState(false)

  useEffect(() => {
    if (saved.review?.length === total) return
    let stopped = false
    const run = async () => {
      const found: (Judged | null)[] = Array.from({ length: total }, () => null)
      for (let ply = 0; ply < total; ply += 1) {
        const here = ply === game.ply ? judgeEnd(game) : null
        let answer = here
        while (!answer) {
          answer = await look(game, ply, 'analysis', LOOK)
          if (stopped) return
          // Something more urgent, such as a retried move, had the engine for a moment.
          if (!answer) await wait(60)
        }
        if (stopped) return
        found[ply] = answer
        setJudged([...found])
      }
      void saveToArchive({ ...saved, review: found as Judged[] }, true)
    }
    run().catch(() => {
      if (!stopped) setProblem(true)
    })
    return () => {
      stopped = true
      engine().cancel('analysis')
    }
  }, [saved, game, total])

  const moves = game.moves
  const labels = useMemo(() => labelMoves(judged, moves), [judged, moves])

  const tryMove = useCallback(
    async (ply: number, move: MoveInput) => {
      const before = judged[ply]
      const branch = Game.fromUci(game.uciMoves.slice(0, ply), game.startFen)
      const played = before && branch.play(move)
      if (!before || !played) return null
      if (played.uci === before.best) return 0
      const after = judgeEnd(branch) ?? (await look(branch, branch.ply, 'hint', 'go depth 18 movetime 500'))
      return after ? chanceLost(before.score, after.score, played.color) : null
    },
    [game, judged],
  )

  return { judged, labels, done: judged.filter(Boolean).length, problem, tryMove }
}
