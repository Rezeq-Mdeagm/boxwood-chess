/** One line of analysis. Scores are from the point of view of the side to move. */
export interface EngineLine {
  depth: number
  /** 1 is the best move, 2 the second best, and so on. */
  rank: number
  /** Hundredths of a pawn. Null when the line is a forced mate. */
  cp: number | null
  /** Moves to mate: positive when the side to move gives it, negative when it is being mated. */
  mate: number | null
  moves: string[]
}

export const parseInfo = (line: string): EngineLine | null => {
  if (!line.startsWith('info ') || / (?:lower|upper)bound /.test(line)) return null
  const match =
    /^info depth (\d+)(?: seldepth \d+)?(?: multipv (\d+))? score (cp|mate) (-?\d+).*? pv (.+)$/.exec(line)
  if (!match) return null
  const [, depth, rank, kind, value, pv] = match
  return {
    depth: Number(depth),
    rank: Number(rank ?? 1),
    cp: kind === 'cp' ? Number(value) : null,
    mate: kind === 'mate' ? Number(value) : null,
    moves: (pv as string).trim().split(' '),
  }
}

export const parseBestMove = (line: string): string | null | undefined => {
  if (!line.startsWith('bestmove')) return undefined
  const move = line.split(' ')[1]
  return move && move !== '(none)' ? move : null
}

/**
 * Collects lines while the engine searches. When time runs out in the middle of a depth,
 * the last depth that covered every move is the fair one to compare moves by.
 */
export class LineCollector {
  #byDepth = new Map<number, Map<number, EngineLine>>()

  add(line: EngineLine): void {
    let depth = this.#byDepth.get(line.depth)
    if (!depth) this.#byDepth.set(line.depth, (depth = new Map()))
    depth.set(line.rank, line)
  }

  result(): EngineLine[] {
    const most = Math.max(0, ...[...this.#byDepth.values()].map((lines) => lines.size))
    const complete = [...this.#byDepth.entries()].filter(([, lines]) => lines.size === most)
    const deepest = complete.sort(([a], [b]) => b - a)[0]
    return deepest ? [...deepest[1].values()].sort((a, b) => a.rank - b.rank) : []
  }
}
