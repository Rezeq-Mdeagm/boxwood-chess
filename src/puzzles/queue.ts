import type { Puzzle } from '../core/index.ts'
import { usePuzzles } from './puzzle-store.ts'

const AHEAD = 3

/** Keeps the next three puzzles ready, so moving on never waits for a download. */
export class PuzzleQueue {
  #pick: (seen: ReadonlySet<string>, position: number) => Promise<Puzzle>
  #waiting: Promise<Puzzle>[] = []
  #given = new Set<string>()
  #position = 0

  constructor(pick: (seen: ReadonlySet<string>, position: number) => Promise<Puzzle>) {
    this.#pick = pick
    this.#fill()
  }

  /** The next puzzle. Fails only if it couldn't be loaded, and a later call tries again. */
  async take(): Promise<Puzzle> {
    this.#fill()
    const next = this.#waiting.shift() as Promise<Puzzle>
    try {
      const puzzle = await next
      this.#fill()
      return puzzle
    } catch (error) {
      this.#waiting = []
      throw error
    }
  }

  #fill(): void {
    while (this.#waiting.length < AHEAD) {
      const position = this.#position++
      const before = this.#waiting.at(-1) ?? Promise.resolve(null)
      // One after another, so no puzzle is picked twice.
      const next = before
        .catch(() => null)
        .then(async () => {
          const puzzle = await this.#pick(new Set([...usePuzzles.getState().seen, ...this.#given]), position)
          this.#given.add(puzzle.id)
          return puzzle
        })
      next.catch(() => {})
      this.#waiting.push(next)
    }
  }
}
