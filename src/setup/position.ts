import { Game, colorName } from '../core/index.ts'
import type { BoardMap, Color, Piece, Square } from '../core/index.ts'

const FILES = 'abcdefgh'

/** The first part of a FEN: where the pieces stand. */
export const placement = (pieces: BoardMap): string =>
  Array.from({ length: 8 }, (_, index) => {
    let text = ''
    let gap = 0
    for (const file of FILES) {
      const piece = pieces.get(`${file}${8 - index}` as Square)
      if (piece) {
        text += `${gap || ''}${piece.color === 'w' ? piece.type.toUpperCase() : piece.type}`
        gap = 0
      } else gap += 1
    }
    return `${text}${gap || ''}`
  }).join('/')

const HOMES: Record<string, readonly [Square, Square, Color]> = { K: ['e1', 'h1', 'w'], Q: ['e1', 'a1', 'w'], k: ['e8', 'h8', 'b'], q: ['e8', 'a8', 'b'] }

const is = (piece: Piece | undefined, type: Piece['type'], color: Color) => piece?.type === type && piece.color === color

/** Castling is possible only where king and rook are still at home. */
export const castlingOptions = (pieces: BoardMap): string[] => Object.entries(HOMES).filter(([, [king, rook, color]]) => is(pieces.get(king), 'k', color) && is(pieces.get(rook), 'r', color)).map(([right]) => right)

export const toFen = (pieces: BoardMap, turn: Color, castling: readonly string[]): string => {
  const rights = castlingOptions(pieces).filter((right) => castling.includes(right)).join('')
  return `${placement(pieces)} ${turn} ${rights || '-'} - 0 1`
}

/** Why a position can't be played, in words. Null when it can. */
export const problemWith = (pieces: BoardMap, turn: Color): string | null => {
  const all = [...pieces.entries()]
  const count = (color: Color, type?: Piece['type']) => all.filter(([, piece]) => piece.color === color && (!type || piece.type === type)).length
  for (const color of ['w', 'b'] as const) {
    const kings = count(color, 'k')
    if (kings === 0) return `Put a ${color === 'w' ? 'white' : 'black'} king on the board.`
    if (kings > 1) return `${colorName(color)} has more than one king.`
  }
  if (all.some(([square, piece]) => piece.type === 'p' && /[18]$/.test(square))) return "Pawns can't stand on the first or the last row."
  for (const color of ['w', 'b'] as const) {
    if (count(color, 'p') > 8) return `${colorName(color)} has more than eight pawns.`
    if (count(color) > 16) return `${colorName(color)} has more than sixteen pieces.`
  }
  try {
    Game.fromFen(toFen(pieces, turn, []))
    return null
  } catch {
    return `${colorName(turn === 'w' ? 'b' : 'w')} is in check, so it has to be ${colorName(turn === 'w' ? 'b' : 'w')}'s move.`
  }
}
