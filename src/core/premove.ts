import { Chess } from 'chess.js'
import { boardFromFen } from './game.ts'
import type { Color, Square } from './types.ts'

const FILES = 'abcdefgh'

/**
 * Squares a piece could reach once the other side has moved. The board may look different by then,
 * so each piece is tried alone on an empty board. chess.js still checks the move before it is played.
 */
export const premoveTargets = (fen: string, from: Square): Square[] => {
  const piece = boardFromFen(fen).get(from)
  if (!piece) return []
  const chess = new Chess()
  chess.clear()
  chess.put(piece, from)
  const enemy: Color = piece.color === 'w' ? 'b' : 'w'
  const file = FILES.indexOf(from[0] ?? '')
  const rank = Number(from[1])
  if (piece.type === 'p') {
    const ahead = rank + (piece.color === 'w' ? 1 : -1)
    for (const side of [file - 1, file + 1]) {
      const letter = FILES[side]
      if (letter && ahead >= 1 && ahead <= 8) chess.put({ type: 'n', color: enemy }, `${letter}${ahead}` as Square)
    }
  }
  chess.setTurn(piece.color)
  const targets = new Set(chess.moves({ verbose: true, square: from }).map((move) => move.to))
  if (piece.type === 'k') {
    const rights = fen.split(' ')[2] ?? '-'
    const row = piece.color === 'w' ? 1 : 8
    const [kingside, queenside] = piece.color === 'w' ? ['K', 'Q'] : ['k', 'q']
    if (rights.includes(kingside as string)) targets.add(`g${row}` as Square)
    if (rights.includes(queenside as string)) targets.add(`c${row}` as Square)
  }
  return [...targets]
}
