import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accuracyOf, chanceLost, factsOf, labelMoves, openingDepth } from '../core/index.ts'
import type { Color, Game, Judged, MoveFacts, MoveInput, MoveLabel } from '../core/index.ts'
import { engine } from '../engine/engine.ts'
import { saveToArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { noticeProgress } from '../progress/notice.ts'
import { loadBook, useBook } from '../ui/use-opening.ts'
import { judge, judgeEnd } from './judge.ts'

/** Deep enough to catch what matters, short enough that a whole game takes well under a minute. */
const LOOK = 'go depth 16 movetime 280'
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Saves the review with the game, and what the statistics need from it. */
const keep = async (saved: SavedGame, game: Game, review: Judged[]): Promise<void> => {
  const { moves } = game
  const book = await loadBook()
  const facts = (index: number) => factsOf(game.branch(index), moves[index] as (typeof moves)[number], moves[index - 1] ?? null)
  const labels = labelMoves(review, moves, { facts, book: book ? openingDepth(book, game) : 0 })
  const brilliant = (color: Color) => labels.filter((label, index) => label === 'brilliant' && moves[index]?.color === color).length
  const summary = {
    accuracy: { w: accuracyOf(review, moves, 'w'), b: accuracyOf(review, moves, 'b') },
    brilliant: { w: brilliant('w'), b: brilliant('b') },
  }
  await saveToArchive({ ...saved, review, summary }, true)
  if (saved.human) noticeProgress('games')
}

export interface Review {
  judged: readonly (Judged | null)[]
  labels: readonly (MoveLabel | null)[]
  /** Positions looked at so far. */
  done: number
  problem: boolean
  /** How well each side played, from 0 to 100. */
  accuracy: Record<Color, number | null>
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
    if (saved.review?.length === total) {
      // Reviews made by older versions have no summary for the statistics yet.
      if (!saved.summary) void keep(saved, game, saved.review)
      return
    }
    let stopped = false
    const run = async () => {
      const found: (Judged | null)[] = Array.from({ length: total }, () => null)
      for (let ply = 0; ply < total; ply += 1) {
        const here = ply === game.ply ? judgeEnd(game) : null
        let answer = here
        while (!answer) {
          answer = await judge(game, ply, 'analysis', LOOK)
          if (stopped) return
          // Something more urgent, such as a retried move, had the engine for a moment.
          if (!answer) await wait(60)
        }
        if (stopped) return
        found[ply] = answer
        setJudged([...found])
      }
      await keep(saved, game, found as Judged[])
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
  const book = useBook()
  const known = useRef(new Map<number, MoveFacts>())
  const labels = useMemo(() => {
    const facts = (index: number) => {
      let found = known.current.get(index)
      if (!found) {
        found = factsOf(game.branch(index), moves[index] as (typeof moves)[number], moves[index - 1] ?? null)
        known.current.set(index, found)
      }
      return found
    }
    return labelMoves(judged, moves, { facts, book: book ? openingDepth(book, game) : 0 })
  }, [judged, moves, game, book])
  const accuracy = useMemo(() => ({ w: accuracyOf(judged, moves, 'w'), b: accuracyOf(judged, moves, 'b') }), [judged, moves])

  const tryMove = useCallback(
    async (ply: number, move: MoveInput) => {
      const before = judged[ply]
      const branch = game.branch(ply)
      const played = before && branch.play(move)
      if (!before || !played) return null
      if (played.uci === before.best) return 0
      const after = judgeEnd(branch) ?? (await judge(branch, branch.ply, 'hint', 'go depth 18 movetime 500', 1))
      return after ? chanceLost(before.score, after.score, played.color) : null
    },
    [game, judged],
  )

  return { judged, labels, done: judged.filter(Boolean).length, problem, accuracy, tryMove }
}
