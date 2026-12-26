import type { Color, PieceType } from '../core/index.ts'

export type PieceCode = `${Color}${PieceType}`

export const PIECE_CODES: readonly PieceCode[] = [
  'wk', 'wq', 'wr', 'wb', 'wn', 'wp', 'bk', 'bq', 'br', 'bb', 'bn', 'bp',
]

/** The colors one piece is drawn with. */
export interface Paint {
  fill: string
  outline: string
}
