// Copied from src/core/material.ts by scripts/sync-core.mjs. Change the original.
import { boardFromFen } from './game.ts'
import { opposite } from './types.ts'
import type { Color, PieceType, PlayedMove } from './types.ts'

export const PIECE_VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

const CAPTURE_ORDER: readonly PieceType[] = ['q', 'r', 'b', 'n', 'p']

/** The pieces each side has taken, strongest first. */
export const capturedPieces = (moves: readonly PlayedMove[]): Record<Color, PieceType[]> => {
  const taken: Record<Color, PieceType[]> = { w: [], b: [] }
  for (const move of moves) if (move.captured) taken[move.color].push(move.captured)
  for (const color of ['w', 'b'] as const) {
    taken[color].sort((a, b) => CAPTURE_ORDER.indexOf(a) - CAPTURE_ORDER.indexOf(b))
  }
  return taken
}

/** White's material minus Black's, in pawns. */
export const materialBalance = (fen: string): number => {
  let total = 0
  for (const piece of boardFromFen(fen).values()) {
    total += (piece.color === 'w' ? 1 : -1) * PIECE_VALUES[piece.type]
  }
  return total
}

/**
 * Whether a side could still give checkmate by some series of legal moves.
 * Used when the other side runs out of time: if not, the game is a draw.
 */
export const canStillMate = (fen: string, color: Color): boolean => {
  const own: PieceType[] = []
  const other: PieceType[] = []
  const bishopShades = new Set<number>()
  let knights = 0
  for (const [square, piece] of boardFromFen(fen)) {
    if (piece.type === 'k') continue
    ;(piece.color === color ? own : other).push(piece.type)
    if (piece.type === 'n') knights += 1
    if (piece.type === 'b') bishopShades.add(((square.charCodeAt(0) - 97) + Number(square[1])) % 2)
  }
  if (own.length === 0) return false
  if (own.some((type) => type === 'p' || type === 'r' || type === 'q')) return true
  if (own.includes('n')) {
    // A lone knight needs an enemy piece, other than a queen, to block its own king in.
    return own.length > 1 || other.some((type) => type !== 'q')
  }
  // Only bishops are left. On one shade of square, they need a knight or a pawn on the board to help.
  return bishopShades.size > 1 || knights > 0 || other.includes('p')
}

export const materialLead = (fen: string, color: Color): number => {
  const balance = materialBalance(fen)
  return color === 'w' ? balance : -balance
}

export const timeoutOutcome = (fen: string, flagged: Color) => {
  const other = opposite(flagged)
  return canStillMate(fen, other)
    ? ({ winner: other, reason: 'timeout' } as const)
    : ({ winner: null, reason: 'timeout-insufficient' } as const)
}
