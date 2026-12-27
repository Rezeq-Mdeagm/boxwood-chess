import { useMemo } from 'react'
import './still-board.css'

/** The squares to show: the smallest square window around the pieces, of at least three by three. */
export const cornerOf = (pieces: string) => {
  const placed = pieces.split(' ').map((entry) => {
    const [kind = '', file = 'a', rank = '1'] = entry
    return { piece: `${kind === kind.toUpperCase() ? 'w' : 'b'}${kind.toLowerCase()}`, x: file.charCodeAt(0) - 97, y: Number(rank) - 1 }
  })
  const [xs, ys] = [placed.map(({ x }) => x), placed.map(({ y }) => y)]
  const [left, top] = [Math.min(...xs), Math.max(...ys)]
  const size = Math.max(3, Math.max(...xs) - left + 1, top - Math.min(...ys) + 1)
  return { placed, size, left: Math.min(left, 8 - size), top: Math.max(top, size - 1) }
}

/** A corner of a board with a few pieces, written like "Rh5 kh7", with big letters for White. */
export const CornerBoard = ({ pieces }: { pieces: string }) => {
  const { placed, size, left, top } = useMemo(() => cornerOf(pieces), [pieces])
  const share = 100 / size
  return (
    <span className="still" aria-hidden="true" data-dark={(left + top) % 2 === 0 || undefined} style={{ ['--tiles' as string]: `${2 * share}%` }}>
      {placed.map(({ piece, x, y }) => (
        <i key={`${x}${y}`} className="pc-still" data-p={piece} style={{ left: `${(x - left) * share}%`, top: `${(top - y) * share}%`, width: `${share}%`, height: `${share}%` }} />
      ))}
    </span>
  )
}
