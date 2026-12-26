import { useMemo } from 'react'
import type { Color } from '../core/index.ts'
import './still-board.css'

/** A picture of a position in the player's own colors. It can't be played on. */
export const StillBoard = ({ fen, orientation = 'w' }: { fen: string; orientation?: Color }) => {
  const pieces = useMemo(() => {
    const found: { key: string; piece: string; x: number; y: number }[] = []
    for (const [row, line] of (fen.split(' ')[0] ?? '').split('/').entries()) {
      let column = 0
      for (const char of line) {
        if (/\d/.test(char)) {
          column += Number(char)
          continue
        }
        const [x, y] = orientation === 'w' ? [column, row] : [7 - column, 7 - row]
        found.push({ key: `${x}${y}`, piece: `${char === char.toUpperCase() ? 'w' : 'b'}${char.toLowerCase()}`, x, y })
        column += 1
      }
    }
    return found
  }, [fen, orientation])
  return (
    <span className="still" aria-hidden="true">
      {pieces.map(({ key, piece, x, y }) => (
        <i key={key} className="pc-still" data-p={piece} style={{ left: `${x * 12.5}%`, top: `${y * 12.5}%` }} />
      ))}
    </span>
  )
}
