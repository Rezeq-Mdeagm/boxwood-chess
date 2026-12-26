import { Game, parseUci } from './game.ts'
import type { Color, MoveInput, PlayedMove } from './types.ts'

export interface Puzzle {
  id: string
  /** The position one move early: the opponent moves first. */
  fen: string
  moves: readonly string[]
  rating: number
  themes: readonly string[]
}

export type TryResult = 'illegal' | 'wrong' | 'right' | 'solved'

const matches = (uci: string | undefined, move: MoveInput): boolean => {
  const expected = uci ? parseUci(uci) : null
  return Boolean(
    expected && expected.from === move.from && expected.to === move.to && (expected.promotion ?? '') === (move.promotion ?? ''),
  )
}

/** One attempt at a puzzle. The first move in the list belongs to the opponent and sets the puzzle up. */
export class PuzzleRun {
  readonly puzzle: Puzzle
  readonly solver: Color
  readonly setup: PlayedMove
  readonly game: Game
  #step = 1
  #solved = false

  constructor(puzzle: Puzzle) {
    this.puzzle = puzzle
    this.game = new Game(puzzle.fen)
    const first = parseUci(puzzle.moves[0] ?? '')
    const setup = first && this.game.play(first)
    if (!setup) throw new Error(`Puzzle ${puzzle.id} can't be set up`)
    this.setup = setup
    this.solver = this.game.turn
  }

  get solved(): boolean {
    return this.#solved
  }

  /** The move the file lists next, for hints and for showing the solution. */
  get expected(): MoveInput | null {
    return this.#solved ? null : parseUci(this.puzzle.moves[this.#step] ?? '')
  }

  get waitingForReply(): boolean {
    return !this.#solved && this.game.turn !== this.solver
  }

  /** Tries a move for the player. Any checkmate is right, whether or not the file lists it. */
  attempt(input: MoveInput): TryResult {
    if (this.#solved || this.waitingForReply) return 'illegal'
    const listed = matches(this.puzzle.moves[this.#step], input)
    const move = this.game.play(input)
    if (!move) return 'illegal'
    if (!listed && !move.mate) {
      this.game.undo()
      return 'wrong'
    }
    this.#step += 1
    if (move.mate || this.#step >= this.puzzle.moves.length) {
      this.#solved = true
      return 'solved'
    }
    return 'right'
  }

  /** Plays the opponent's answer from the file. */
  reply(): PlayedMove | null {
    if (!this.waitingForReply) return null
    const next = parseUci(this.puzzle.moves[this.#step] ?? '')
    const move = next && this.game.play(next)
    if (move) this.#step += 1
    return move
  }
}
