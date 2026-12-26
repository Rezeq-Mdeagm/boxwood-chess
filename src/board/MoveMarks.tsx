import { memo, useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Color, PieceType, Square } from '../core/index.ts'
import { cellOf } from './geometry.ts'
import './move-marks.css'

/** One place the picked piece can go. */
export interface Reach {
  square: Square
  takes: boolean
}

interface Picked {
  id: number
  from: Square
  type: PieceType | undefined
  moves: readonly Reach[]
}

/** How far a mark travels, in squares. Marks that go further land later, so they spread like a wave. */
export const farFrom = (from: Square, to: Square): number =>
  Math.max(Math.abs(from.charCodeAt(0) - to.charCodeAt(0)), Math.abs(Number(from[1]) - Number(to[1])))

/** Longer than the marks take to fade in the style sheet. */
const FADE_MS = 170

/**
 * Shows where the picked piece can go. A glowing bead shoots out of the piece along its path to every free
 * square, and a target closes in on every piece it can capture. Squares keep their own spoken names,
 * so all of this is only for the eyes.
 */
export const MoveMarks = memo(function MoveMarks({
  from,
  type,
  moves,
  orientation,
}: {
  from: Square | null
  type: PieceType | undefined
  moves: readonly Reach[]
  orientation: Color
}) {
  const [{ now, before, count }, setState] = useState<{ now: Picked | null; before: Picked | null; count: number }>({ now: null, before: null, count: 0 })
  if ((now?.from ?? null) !== from || (from && now?.moves !== moves)) {
    setState({ now: from ? { id: count + 1, from, type, moves } : null, before: now, count: count + 1 })
  }
  useEffect(() => {
    if (!before) return
    const timer = setTimeout(() => setState((state) => ({ ...state, before: null })), FADE_MS)
    return () => clearTimeout(timer)
  }, [before])
  return (
    <div className="board-moves" aria-hidden="true">
      {before && <Marks key={before.id} picked={before} orientation={orientation} leaving />}
      {now && <Marks key={now.id} picked={now} orientation={orientation} />}
    </div>
  )
})

const Marks = ({ picked, orientation, leaving = false }: { picked: Picked; orientation: Color; leaving?: boolean }) => {
  const start = cellOf(picked.from, orientation)
  const at = ({ x, y }: { x: number; y: number }) => ({ left: `${x * 12.5}%`, top: `${y * 12.5}%` })
  return (
    <div className="marks" data-leaving={leaving || undefined}>
      <span className="pick" style={at(start)} />
      {picked.moves.map(({ square, takes }) => {
        const cell = cellOf(square, orientation)
        const style = { ...at(cell), '--x': start.x - cell.x, '--y': start.y - cell.y, '--far': farFrom(picked.from, square) } as CSSProperties
        return (
          <span key={square} className="reach" data-at={square} data-takes={takes || undefined} data-hop={picked.type === 'n' || undefined} style={style}>
            <i />
          </span>
        )
      })}
    </div>
  )
}
