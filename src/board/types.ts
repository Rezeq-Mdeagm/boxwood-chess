import type { Ref } from 'react'
import type { Color, Destinations, MoveInput, Square } from '../core/index.ts'
import type { Coordinates, Frame } from '../theme/theme.ts'
import type { MarkKind } from './marks.ts'

export interface Shape {
  from: Square
  /** The same as `from` for a circle. */
  to: Square
  tone: 'main' | 'alt' | 'good' | 'bad'
}

/** A mark on a square: right or wrong in puzzles, move quality in a review. */
export interface Badge {
  square: Square
  kind: MarkKind
}

export interface BoardHandle {
  focus: () => void
  clearSelection: () => void
}

/** What the 2D and 3D boards both understand. */
export interface BoardProps {
  fen: string
  orientation: Color
  /** The side whose pieces stand upside down, for a player who sits across the table. */
  turned?: Color | null
  /** Legal destinations for the side to move. Leave it out for a board that only shows a position. */
  destinations?: Destinations
  /** Sides whose pieces this player may move now. */
  movable?: Color | 'turn' | null
  /** The side that may plan its next move while the other side thinks. */
  premovable?: Color | null
  premove?: MoveInput | null
  lastMove?: { from: Square; to: Square } | null
  check?: Square | null
  /** The king in check has been checkmated, so it falls over. */
  mate?: boolean
  hint?: { from: Square; to?: Square } | null
  shapes?: readonly Shape[]
  badge?: Badge | null
  /** Coins to collect, in lessons. A collected one flies up and is gone. */
  coins?: readonly { square: Square; taken: boolean }[]
  drawable?: boolean
  coordinates?: Coordinates
  frame?: Frame
  /** `at` is when the player let go, which can be a moment before the move is played. */
  onMove?: (move: MoveInput, at?: number) => void
  onPremove?: (move: MoveInput | null) => void
  label?: string
  ref?: Ref<BoardHandle>
}
