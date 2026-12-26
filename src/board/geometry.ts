import type { Color, Square } from '../core/index.ts'

const FILES = 'abcdefgh'

export interface Cell {
  /** 0 to 7 from the left of the screen. */
  x: number
  /** 0 to 7 from the top of the screen. */
  y: number
}

export const cellOf = (square: Square, orientation: Color): Cell => {
  const file = FILES.indexOf(square[0] as string)
  const rank = Number(square[1]) - 1
  return orientation === 'w' ? { x: file, y: 7 - rank } : { x: 7 - file, y: rank }
}

export const squareOf = (x: number, y: number, orientation: Color): Square | null => {
  if (x < 0 || x > 7 || y < 0 || y > 7) return null
  const file = orientation === 'w' ? x : 7 - x
  const rank = orientation === 'w' ? 8 - y : y + 1
  return `${FILES[file]}${rank}` as Square
}

export const isLight = (square: Square): boolean =>
  (FILES.indexOf(square[0] as string) + Number(square[1])) % 2 === 0

export const SCREEN_ROWS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7]

export const distance = (a: Square, b: Square): number => {
  const from = cellOf(a, 'w')
  const to = cellOf(b, 'w')
  return Math.hypot(from.x - to.x, from.y - to.y)
}
