import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Game, PuzzleRun, describeMove, turnFromFen } from '../core/index.ts'
import type { MoveInput, PlayedMove, Puzzle, Square } from '../core/index.ts'
import type { Badge } from '../board/types.ts'
import { moveFeedback, signal } from '../sound/play.ts'
import { announce } from '../state/announce.ts'

export type PuzzlePhase = 'setup' | 'play' | 'reply' | 'wrong' | 'retry' | 'showing' | 'solved' | 'shown'

const SETUP_MS = 420
/** The answer comes well inside the 300 ms the design asks for. */
const REPLY_MS = 230
const WRONG_MS = 420
const SHOW_MS = 620

interface View {
  fen: string
  lastMove: { from: Square; to: Square } | null
  mate: boolean
  badge: Badge | null
  phase: PuzzlePhase
  hint: 0 | 1 | 2
}

export interface PuzzleEvents {
  /** Called once: true if the first try had no mistake and no help. */
  onFirstTry?: (clean: boolean) => void
  /** Called once when the puzzle ends. False if the solution was shown or a rush puzzle was missed. */
  onEnd?: (solved: boolean) => void
  /** In a rush, one wrong move ends the puzzle. */
  oneTry?: boolean
}

/** Runs one puzzle: sets it up, checks each move, answers for the opponent and gives feedback. */
export const usePuzzle = (puzzle: Puzzle, events: PuzzleEvents) => {
  const run = useMemo(() => new PuzzleRun(puzzle), [puzzle])
  const [view, setView] = useState<View>({ fen: puzzle.fen, lastMove: null, mate: false, badge: null, phase: 'setup', hint: 0 })
  const timer = useRef(0)
  const judged = useRef(false)
  const handlers = useRef(events)
  useEffect(() => {
    handlers.current = events
  })

  const later = useCallback((action: () => void, ms: number) => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(action, ms)
  }, [])
  const judge = (clean: boolean) => {
    if (judged.current) return
    judged.current = true
    handlers.current.onFirstTry?.(clean)
  }
  const show = (move: PlayedMove, changes: Partial<View>) =>
    setView((current) => ({
      ...current,
      fen: run.game.fen,
      lastMove: { from: move.from, to: move.to },
      mate: move.mate,
      badge: null,
      hint: 0,
      ...changes,
    }))

  useEffect(() => {
    // Show the position one move early for a moment, then let the opponent move.
    later(() => {
      moveFeedback(run.setup, true)
      announce(`${describeMove(run.setup)}. ${run.solver === 'w' ? 'White' : 'Black'} to move.`)
      show(run.setup, { phase: 'play' })
    }, SETUP_MS)
    return () => clearTimeout(timer.current)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  const attempt = useCallback(
    (move: MoveInput) => {
      const before = run.game.fen
      const result = run.attempt(move)
      if (result === 'illegal') return
      if (result === 'wrong') {
        const wrong = new Game(before)
        const played = wrong.play(move)
        judge(false)
        signal('wrong')
        const ends = Boolean(handlers.current.oneTry)
        announce(ends ? 'Wrong move' : 'Not that one. Try again.')
        setView((current) => ({
          ...current,
          fen: played?.fenAfter ?? before,
          badge: { square: move.to, kind: 'wrong' },
          phase: ends ? 'shown' : 'wrong',
          hint: 0,
        }))
        if (ends) handlers.current.onEnd?.(false)
        // Slide the piece back, ready for another try.
        else later(() => setView((current) => ({ ...current, fen: before, badge: null, phase: 'retry' })), WRONG_MS)
        return
      }
      const played = run.game.lastMove as PlayedMove
      moveFeedback(played, true)
      signal('right')
      const badge: Badge = { square: played.to, kind: 'right' }
      if (result === 'solved') {
        judge(true)
        announce(`${describeMove(played)}. Solved.`)
        show(played, { badge, phase: 'solved' })
        handlers.current.onEnd?.(true)
        return
      }
      show(played, { badge, phase: 'reply' })
      later(() => {
        const reply = run.reply()
        if (!reply) return
        moveFeedback(reply, true)
        announce(`Right. ${describeMove(reply)}`)
        show(reply, { phase: 'play' })
      }, REPLY_MS)
    },
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [run, later],
  )

  const hint = useCallback(() => {
    judge(false)
    const move = run.expected
    if (!move) return
    setView((current) => {
      const step = current.hint === 1 ? 2 : 1
      announce(step === 1 ? `Hint: move the piece on ${move.from}` : `Hint: ${move.from} to ${move.to}`)
      return { ...current, hint: step }
    })
  }, [run])

  const showSolution = useCallback(() => {
    judge(false)
    setView((current) => ({ ...current, phase: 'showing', hint: 0, badge: null }))
    const step = () => {
      const next = run.waitingForReply ? null : run.expected
      const move = next ? (run.attempt(next) === 'illegal' ? null : run.game.lastMove) : run.reply()
      if (!move) return
      moveFeedback(move, true)
      announce(describeMove(move))
      const ended = run.solved
      show(move, { phase: ended ? 'shown' : 'showing' })
      if (ended) handlers.current.onEnd?.(false)
      else later(step, SHOW_MS)
    }
    later(step, 260)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [run, later])

  const canMove = view.phase === 'play' || view.phase === 'retry'
  const destinations = useMemo(
    () => (canMove ? run.game.destinations() : undefined),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [run, canMove, view.fen],
  )
  const expected = canMove && view.hint ? run.expected : null
  const turn = turnFromFen(view.fen)
  const check = useMemo(() => {
    const game = new Game(view.fen)
    return game.inCheck ? game.kingSquare(turn) : null
  }, [view.fen, turn])

  return {
    ...view,
    run,
    canMove,
    destinations,
    check,
    hintSquares: expected ? { from: expected.from, ...(view.hint === 2 ? { to: expected.to } : {}) } : null,
    attempt,
    askHint: hint,
    showSolution,
    ended: view.phase === 'solved' || view.phase === 'shown',
  }
}
