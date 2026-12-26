// Copied from src/core/types.ts by scripts/sync-core.mjs. Change the original.
import type { Square as ChessSquare } from 'chess.js'

export type Square = ChessSquare
export type Color = 'w' | 'b'
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export type PromotionPiece = 'q' | 'r' | 'b' | 'n'

export interface Piece {
  color: Color
  type: PieceType
}

/** Where pieces can go, looked up by the square a piece stands on. */
export interface Destinations {
  get(square: Square): readonly Square[] | undefined
}

export interface MoveInput {
  from: Square
  to: Square
  promotion?: PromotionPiece
}

export type MoveKind = 'normal' | 'capture' | 'en-passant' | 'castle-king' | 'castle-queen'

export interface PlayedMove extends MoveInput {
  color: Color
  piece: PieceType
  captured?: PieceType
  kind: MoveKind
  /** Standard notation, such as "Nf3+". */
  san: string
  /** Engine notation, such as "e7e8q". */
  uci: string
  check: boolean
  mate: boolean
  fenBefore: string
  fenAfter: string
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient-material'
  | 'threefold'
  | 'fifty-moves'
  | 'timeout'
  | 'timeout-insufficient'
  | 'resignation'
  | 'agreement'
  | 'abandoned'
  | 'aborted'
  | 'both-left'
  | 'imported'

export interface Outcome {
  /** Null means a draw, or no result for an aborted game. */
  winner: Color | null
  reason: EndReason
}

export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n']

export const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w')
export const colorName = (color: Color): string => (color === 'w' ? 'White' : 'Black')

export const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}
