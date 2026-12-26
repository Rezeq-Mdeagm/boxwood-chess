import { Game } from '../core/index.ts'
import type { Destinations, MoveInput, PlayedMove, Square } from '../core/index.ts'
import { missed, reaches } from './goals.ts'
import type { Task } from './lessons.ts'

const hasKings = (fen: string): boolean => /k/.test(fen.split(' ')[0] ?? '') && /K/.test(fen.split(' ')[0] ?? '')

export type Tried = { move: PlayedMove; result: 'done' | 'right' } | { move: PlayedMove; result: 'wrong'; why: string } | null

/** One task of a lesson. In the tasks with coins or targets, the other side stands still. */
export class TaskRun {
  readonly task: Task
  /** The position to move in. */
  game: Game
  moves = 0
  left: readonly Square[]

  constructor(task: Task) {
    this.task = task
    this.game = new Game(task.fen, !hasKings(task.fen))
    this.left = task.goal.kind === 'coins' ? task.goal.coins : []
  }

  destinations(): Destinations {
    const all = this.game.destinations()
    const { only } = this.task
    return { get: (square) => (only && this.game.pieceAt(square)?.type !== only ? [] : all.get(square)) }
  }

  /** Plays a move if it fits. A wrong move changes nothing. */
  attempt(input: MoveInput): Tried {
    const { goal, only } = this.task
    if (only && this.game.pieceAt(input.from)?.type !== only) return null
    const before = this.game.branch()
    const next = this.game.branch()
    const move = next.play(input)
    if (!move) return null
    if (goal.kind === 'move') {
      // The kings are missing from the first lessons, so there is nothing to look up there.
      const right = hasKings(this.task.fen) ? reaches(goal.want, before, move) : goal.want === 'promote' && move.promotion === 'q'
      if (!right) return { move, result: 'wrong', why: hasKings(this.task.fen) ? missed(goal.want, move) : 'Make it a queen this time.' }
      this.game = next
      this.moves += 1
      return { move, result: 'done' }
    }
    this.moves += 1
    this.left = this.left.filter((square) => square !== move.to)
    // The other side passes, so the turn comes straight back.
    this.game = next.passed() ?? next
    const over = goal.kind === 'coins' ? !this.left.length : ![...this.game.board().values()].some((piece) => piece.color === 'b')
    return { move, result: over ? 'done' : 'right' }
  }

  /** A move that helps from here: the right one, or the first of the shortest way to all the coins or pieces. */
  help(): MoveInput | null {
    const { goal } = this.task
    const options = (run: TaskRun) =>
      run.game
        .legalMoves()
        .filter((move) => !run.task.only || move.piece === run.task.only)
        .map(({ from, to, promotion }): MoveInput => ({ from, to, ...(promotion ? { promotion } : {}) }))
    if (goal.kind === 'move') return options(this).find((input) => this.copy().attempt(input)?.result === 'done') ?? null
    // First the ways that reach a coin or a piece with every move, then any way at all.
    for (const direct of [true, false]) {
      let front: { run: TaskRun; first: MoveInput | null }[] = [{ run: this.copy(), first: null }]
      const seen = new Set<string>()
      for (let depth = 0; depth < 6 && front.length; depth += 1) {
        const next: typeof front = []
        for (const { run, first } of front) {
          for (const input of options(run)) {
            const hits = goal.kind === 'coins' ? run.left.includes(input.to) : run.game.pieceAt(input.to)?.color === 'b'
            if (direct && !hits) continue
            const copy = run.copy()
            const tried = copy.attempt(input)
            if (!tried || tried.result === 'wrong') continue
            if (tried.result === 'done') return first ?? input
            const key = `${copy.game.fen.split(' ')[0]} ${copy.left.join()}`
            if (seen.has(key)) continue
            seen.add(key)
            next.push({ run: copy, first: first ?? input })
          }
        }
        front = next
      }
    }
    return null
  }

  copy(): TaskRun {
    const copy = new TaskRun(this.task)
    copy.game = this.game
    copy.left = this.left
    copy.moves = this.moves
    return copy
  }

  /** Whether it took more moves than it had to. */
  get long(): boolean {
    const { goal } = this.task
    return goal.kind !== 'move' && this.moves > goal.par
  }
}
