import { useEffect, useState } from 'react'
import { Game, forWhite, parseUci, turnFromFen } from '../core/index.ts'
import type { MoveInput, Score } from '../core/index.ts'
import { engine } from './engine.ts'
import type { EngineLine } from './uci.ts'

export interface AnalysisLine {
  score: Score
  /** The line in standard notation. */
  moves: string[]
  first: MoveInput
  depth: number
}

const toLine = (line: EngineLine, fen: string): AnalysisLine | null => {
  const game = new Game(fen)
  const moves: string[] = []
  for (const uci of line.moves.slice(0, 8)) {
    const input = parseUci(uci)
    const played = input && game.play(input)
    if (!played) break
    moves.push(played.san)
  }
  const first = parseUci(line.moves[0] ?? '')
  return first && moves.length ? { score: forWhite(line, turnFromFen(fen)), moves, first, depth: line.depth } : null
}

/** The engine's best lines for a position, getting better the longer it stays on the board. */
export const useAnalysis = (game: Game, ply: number, enabled: boolean, count = 3): { lines: AnalysisLine[]; problem: boolean } => {
  const [lines, setLines] = useState<AnalysisLine[]>([])
  const [problem, setProblem] = useState(false)
  const fen = game.fenAt(ply)
  useEffect(() => {
    setLines([])
    if (!enabled) return
    let current = true
    let raw: (EngineLine | undefined)[] = []
    let drawing = 0
    const draw = () => {
      drawing = 0
      if (current) setLines(raw.flatMap((line) => (line ? (toLine(line, fen) ?? []) : [])))
    }
    const timer = setTimeout(() => {
      engine()
        .search({
          kind: 'analysis',
          moves: game.uciMoves.slice(0, ply),
          startFen: game.startFen,
          go: 'go depth 22 movetime 6000',
          multiPv: count,
          onLine: (line) => {
            if (!current || line.depth < 5) return
            raw[line.rank - 1] = line
            // The engine reports faster than anyone can read, so redraw a few times a second.
            drawing ||= window.setTimeout(draw, 160)
          },
        })
        .then((result) => {
          if (!current || !result) return
          raw = result.lines
          draw()
        })
        .catch(() => {
          if (current) setProblem(true)
        })
    }, 100)
    return () => {
      current = false
      clearTimeout(timer)
      clearTimeout(drawing)
      engine().cancel('analysis')
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, enabled, count])
  return { lines, problem }
}
