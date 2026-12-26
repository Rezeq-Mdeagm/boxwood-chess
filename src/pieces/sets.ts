import type { Color } from '../core/index.ts'
import type { Paint, PieceCode } from './types.ts'
import { PIECE_CODES } from './types.ts'
import { tournamentMarkup } from './svg/tournament.ts'

export type SetId = 'tournament' | 'minimal' | 'neon' | 'pixel' | 'wood' | 'marble' | 'metal' | 'glass'

export interface PieceSet {
  id: SetId
  name: string
  /** One plain line for the picker. */
  note: string
  kind: 'drawn' | 'model'
  /** The colors the set uses until the player picks their own. */
  paint: Record<Color, Paint>
}

export const PIECE_SETS: readonly PieceSet[] = [
  {
    id: 'tournament',
    name: 'Tournament',
    note: 'Classic shapes with soft shading',
    kind: 'drawn',
    paint: { w: { fill: '#F6EFE0', outline: '#2A201A' }, b: { fill: '#4A4340', outline: '#0F0C0A' } },
  },
]

export const findSet = (id: string): PieceSet => PIECE_SETS.find((set) => set.id === id) ?? (PIECE_SETS[0] as PieceSet)

export type PieceImages = Record<PieceCode, string>

const MARKUP: Partial<Record<SetId, (code: PieceCode, paint: Paint) => string>> = {
  tournament: tournamentMarkup,
}

export const drawnSvg = (set: SetId, code: PieceCode, paint: Paint): string => {
  const markup = MARKUP[set] ?? tournamentMarkup
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">${markup(code, paint)}</svg>`
}

export const drawnImages = (set: SetId, paint: Record<Color, Paint>): PieceImages =>
  Object.fromEntries(
    PIECE_CODES.map((code) => [
      code,
      `data:image/svg+xml,${encodeURIComponent(drawnSvg(set, code, paint[code[0] as Color]))}`,
    ]),
  ) as PieceImages
