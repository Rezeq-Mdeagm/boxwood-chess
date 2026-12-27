import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Game, PuzzleRun, describeMove, explainMiss, factsOf, markMove, turnFromFen } from '../core/index.ts'
import type { MoveInput, PlayedMove, Puzzle, PuzzleMark, Square } from '../core/index.ts'
import type { Badge } from '../board/types.ts'
import { moveFeedback, playSound, signal } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import { TIER_NAMES, findCategory } from './categories.ts'
import { countSpecial, recordPuzzle } from './puzzle-store.ts'

export type PuzzlePhase = 'setup' | 'play' | 'reply' | 'wrong' | 'retry' | 'showing' | 'solved' | 'shown'

const SETUP_MS = 420
/** The answer comes well inside the 300 ms the design asks for, also on a slow phone, but after the slide of your own piece. */
const REPLY_MS = 200
const WRONG_MS = 420
const SHOW_MS = 620

interface View {
  fen: string
  lastMove: { from: Square; to: Square } | null
  mate: boolean
  badge: Badge | null
  phase: PuzzlePhase
  hint: 0 | 1 | 2
  /** Why the last wrong move doesn't work, when the board can tell. */
  why: string | null
}

export interface PuzzleEvents {
  /** Called once: true if the first try had no mistake and no help. */
  onFirstTry?: (clean: boolean) => void
  /** Called once when the puzzle ends. False if the solution was shown or a rush puzzle was missed. */
  onEnd?: (solved: boolean) => void
  /** In a rush, one wrong move ends the puzzle. */
  oneTry?: boolean
  /** This puzzle has been tried before, so it doesn't count again. */
  again?: boolean
}

/** Runs one puzzle: sets it up, checks each move, answers for the opponent and gives feedback. */
export const usePuzzle = (puzzle: Puzzle, events: PuzzleEvents) => {
  const run = useMemo(() => new PuzzleRun(puzzle), [puzzle])
  const [view, setView] = useState<View>({
    fen: puzzle.fen,
    lastMove: null,
    mate: false,
    badge: null,
    phase: 'setup',
    hint: 0,
    why: null,
  })
  /** The half-move being looked at, or null for the puzzle as it stands. */
  const [looking, setLooking] = useState<number | null>(null)
  /** What each right move turned out to be, by its place in the game. */
  const marks = useRef<(PuzzleMark | null)[]>([])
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
    const medals = recordPuzzle(puzzle, clean, { again: Boolean(handlers.current.again) })
    handlers.current.onFirstTry?.(clean)
    const [medal] = medals
    if (!medal) return
    // After the sound of the move itself.
    window.setTimeout(() => {
      signal('medal')
      showToast(medals.map(({ category, tier }) => `${TIER_NAMES[tier]} medal: ${findCategory(category)?.name.toLowerCase()}`).join(', '))
    }, 700)
  }
  const show = (move: PlayedMove, changes: Partial<View>) => {
    setLooking(null)
    setView((current) => ({
      ...current,
      fen: run.game.fen,
      lastMove: { from: move.from, to: move.to },
      mate: move.mate,
      badge: null,
      hint: 0,
      why: null,
      ...changes,
    }))
  }
  /** Works out how a right move deserves to be marked, and keeps it for looking back. */
  const markLast = (move: PlayedMove): PuzzleMark => {
    const { moves } = run.game
    const mark = markMove(move, factsOf(run.game.branch(moves.length - 1), move, moves.at(-2) ?? null))
    marks.current[moves.length - 1] = mark
    return mark
  }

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
        const why = played && !ends ? explainMiss(played) : null
        announce(ends ? 'Wrong move' : `Not that one. ${why ?? 'Try again.'}`)
        setView((current) => ({
          ...current,
          fen: played?.fenAfter ?? before,
          badge: { square: move.to, kind: 'wrong' },
          phase: ends ? 'shown' : 'wrong',
          hint: 0,
          why: why && played ? `${played.san}? ${why}` : null,
        }))
        if (ends) handlers.current.onEnd?.(false)
        // Slide the piece back, ready for another try.
        else later(() => setView((current) => ({ ...current, fen: before, badge: null, phase: 'retry' })), WRONG_MS)
        return
      }
      const played = run.game.lastMove as PlayedMove
      const mark = markLast(played)
      const special = mark === 'brilliant' || mark === 'tricky'
      moveFeedback(played, true)
      signal(special ? 'brilliant' : 'right')
      // Found without a mistake or a hint so far.
      if (special && !judged.current && !handlers.current.again) countSpecial(mark)
      const badge: Badge = { square: played.to, kind: mark }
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
    setLooking(null)
    setView((current) => {
      const step = current.hint === 1 ? 2 : 1
      announce(step === 1 ? `Hint: move the piece on ${move.from}` : `Hint: ${move.from} to ${move.to}`)
      return { ...current, hint: step, why: null }
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  const showSolution = useCallback(() => {
    judge(false)
    setLooking(null)
    setView((current) => ({ ...current, phase: 'showing', hint: 0, badge: null, why: null }))
    const step = () => {
      const next = run.waitingForReply ? null : run.expected
      const move = next ? (run.attempt(next) === 'illegal' ? null : run.game.lastMove) : run.reply()
      if (!move) return
      moveFeedback(move, true)
      announce(describeMove(move))
      const badge: Badge | null = next ? { square: move.to, kind: markLast(move) } : null
      const ended = run.solved
      show(move, { phase: ended ? 'shown' : 'showing', badge })
      if (ended) handlers.current.onEnd?.(false)
      else later(step, SHOW_MS)
    }
    later(step, 260)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [run, later])

  const ply = run.game.ply
  const moves = run.game.moves
  /** Steps to a half-move of the puzzle so far. The first one is where the puzzle began. */
  const look = useCallback(
    (to: number | null) => {
      const last = run.game.ply
      const next = to === null || to >= last ? null : Math.max(0, to)
      setLooking(next)
      playSound('move')
    },
    [run],
  )

  const back = looking !== null && looking < ply ? looking : null
  const shownMove = back === null ? null : (moves[back - 1] ?? null)
  const shown =
    back === null
      ? { fen: view.fen, lastMove: view.lastMove, mate: view.mate, badge: view.badge }
      : {
          fen: run.game.fenAt(back),
          lastMove: shownMove ? { from: shownMove.from, to: shownMove.to } : null,
          mate: false,
          badge: shownMove && marks.current[back - 1] ? { square: shownMove.to, kind: marks.current[back - 1] as PuzzleMark } : null,
        }

  const canMove = back === null && (view.phase === 'play' || view.phase === 'retry')
  const destinations = useMemo(
    () => (canMove ? run.game.destinations() : undefined),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [run, canMove, view.fen],
  )
  const expected = canMove && view.hint ? run.expected : null
  const turn = turnFromFen(shown.fen)
  const check = useMemo(() => {
    const game = new Game(shown.fen)
    return game.inCheck ? game.kingSquare(turn) : null
  }, [shown.fen, turn])

  return {
    ...shown,
    phase: view.phase,
    why: view.why,
    run,
    moves,
    marks: marks.current,
    /** The half-move on the board, and whether it is the latest one. */
    ply: back ?? ply,
    live: back === null,
    look,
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
