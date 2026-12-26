import { create } from 'zustand'
import { bestCapture, factsOf, labelMoves, openingDepth, opposite, parseUci } from '../core/index.ts'
import type { Game, Judged, MoveLabel, PlayedMove, Square } from '../core/index.ts'
import { judge, judgeEnd } from '../review/judge.ts'
import { onGameEvent, setMark, useGame } from '../state/game-store.ts'
import type { LiveGame } from '../state/game-store.ts'
import { loadBook } from '../ui/use-opening.ts'

// The coach looks at every move the player makes before the computer answers it.

/** Runs while the player thinks, so there is time to look properly. */
const AHEAD = 'go depth 16 movetime 700'
/** Runs between the player's move and the computer's answer, so it has to be short. */
const QUICK = 'go depth 14 movetime 320'

interface CoachState {
  /** The half-move the coach stopped the game at, until the player takes it back or insists. */
  asking: number | null
  /** The player asked to see what was better. */
  shown: boolean
}

export const useCoach = create<CoachState>(() => ({ asking: null, shown: false }))

/** What the engine thought of each position of one game. */
let notes: { game: string; judged: (Judged | null)[] } = { game: '', judged: [] }
let settle: ((goOn: boolean) => void) | null = null

const notesFor = (live: LiveGame): (Judged | null)[] => {
  if (notes.game !== live.id) notes = { game: live.id, judged: [] }
  return notes.judged
}

export const coachNotes = (live: LiveGame, ply: number): Judged | null => (notes.game === live.id ? (notes.judged[ply] ?? null) : null)

/** Looks at the position the player is thinking about, so the answer is there when the move comes. */
export const lookAhead = async (): Promise<void> => {
  const { live } = useGame.getState()
  if (!live?.coach || live.outcome || live.game.turn !== live.human) return
  const judged = notesFor(live)
  const { ply } = live.game
  if (judged[ply]) return
  const found = await judge(live.game.branch(), ply, 'analysis', AHEAD).catch(() => null)
  if (found && notes.judged === judged) judged[ply] = found
}

const labelLast = async (game: Game, judged: readonly (Judged | null)[]): Promise<MoveLabel | null> => {
  const moves = game.moves
  const book = await loadBook()
  const facts = (index: number) => factsOf(game.branch(index), moves[index] as PlayedMove, moves[index - 1] ?? null)
  // Only the last move is new, so the earlier ones needn't be worked out again.
  const known = Array.from({ length: moves.length + 1 }, (_, index) => (index >= moves.length - 2 ? (judged[index] ?? null) : null))
  return labelMoves(known, moves, { facts, book: book ? openingDepth(book, game) : 0 }).at(-1) ?? null
}

/** Judges the player's last move. Resolves with false if the player takes it back. */
export const askCoach = async (live: LiveGame): Promise<boolean> => {
  const judged = notesFor(live)
  const { ply } = live.game
  const last = live.game.lastMove
  if (!last || last.color !== live.human || live.coach?.[ply - 1]) return true
  const game = live.game.branch()
  const current = () => useGame.getState().live?.id === live.id && useGame.getState().live?.game.ply === ply
  judged[ply - 1] ??= await judge(game, ply - 1, 'hint', QUICK)
  if (!current()) return false
  judged[ply] ??= judgeEnd(game) ?? (await judge(game, ply, 'hint', QUICK))
  if (!current()) return false
  const label = await labelLast(game, judged)
  if (!label || !current()) return current()
  setMark(ply, label)
  if (label !== 'mistake' && label !== 'blunder' && label !== 'miss') return true
  settle?.(false)
  useCoach.setState({ asking: ply, shown: false })
  return new Promise((resolve) => {
    settle = resolve
  })
}

const finish = (goOn: boolean) => {
  const waiting = settle
  settle = null
  useCoach.setState({ asking: null, shown: false })
  waiting?.(goOn)
}

/** The player keeps the move the coach warned about. */
export const playAnyway = (): void => finish(true)

export const showBetter = (): void => useCoach.setState({ shown: true })

/** What the other side would do if it could move now. */
export interface Danger {
  san: string | null
  from: Square | null
  square: Square
  text: string
}

export const findDanger = (game: Game): Danger | null => {
  const theirs = game.passed()
  if (!theirs) return null
  const who = opposite(game.turn) === 'w' ? 'White' : 'Black'
  const mate = theirs.legalMoves().find((move) => move.mate)
  if (mate) return { san: mate.san, from: mate.from, square: mate.to, text: `${who} threatens checkmate with ${mate.san}.` }
  const loss = bestCapture(theirs)
  if (!loss) return null
  return { san: null, from: null, square: loss.square, text: `Your ${NAMES[loss.type]} on ${loss.square} can be taken.` }
}

const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const

export const replyTo = (live: LiveGame, ply: number) => {
  const uci = coachNotes(live, ply)?.best
  return uci ? parseUci(uci) : null
}

let watching = false
export const watchCoach = (): void => {
  if (watching) return
  watching = true
  onGameEvent((event) => {
    if (event.type === 'undo' || event.type === 'start' || event.type === 'end') {
      const { live } = useGame.getState()
      if (live && notes.game === live.id) notes.judged.length = Math.min(notes.judged.length, live.game.ply + 1)
      finish(false)
    }
    void lookAhead()
  })
  void lookAhead()
}
