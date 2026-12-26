import type { Color } from '../core/index.ts'
import type { Paint, PieceCode } from './types.ts'
import { PIECE_CODES } from './types.ts'
import { pixelMarkup } from './pixel/pixel.ts'
import { minimalMarkup } from './svg/minimal.ts'
import { neonMarkup } from './svg/neon.ts'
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
  {
    id: 'minimal',
    name: 'Minimal',
    note: 'Flat, simple shapes',
    kind: 'drawn',
    paint: { w: { fill: '#FFFDF7', outline: '#2B2B33' }, b: { fill: '#33343D', outline: '#0B0B0F' } },
  },
  {
    id: 'neon',
    name: 'Neon',
    note: 'Glowing line art for dark boards',
    kind: 'drawn',
    paint: { w: { fill: '#5CF2FF', outline: '#0B1524' }, b: { fill: '#FF5CB8', outline: '#1B0A1E' } },
  },
  {
    id: 'pixel',
    name: 'Pixel',
    note: '16-bit game style',
    kind: 'drawn',
    paint: { w: { fill: '#E8CFA6', outline: '#2A1A24' }, b: { fill: '#4B4668', outline: '#0E0B18' } },
  },
  {
    id: 'wood',
    name: 'Wood',
    note: 'Boxwood and ebony with visible grain',
    kind: 'model',
    paint: { w: { fill: '#E3BD84', outline: '#3B2414' }, b: { fill: '#4A2C1C', outline: '#120805' } },
  },
  {
    id: 'marble',
    name: 'Marble',
    note: 'Polished stone with veins',
    kind: 'model',
    paint: { w: { fill: '#EFEAE0', outline: '#3A322C' }, b: { fill: '#26282C', outline: '#0C0D0F' } },
  },
  {
    id: 'metal',
    name: 'Metal',
    note: 'Brass and dark steel',
    kind: 'model',
    paint: { w: { fill: '#E2B45C', outline: '#3A2608' }, b: { fill: '#59616E', outline: '#0D1015' } },
  },
  {
    id: 'glass',
    name: 'Glass',
    note: 'Clear and smoked, with bright edges',
    kind: 'model',
    paint: { w: { fill: '#BFE3F2', outline: '#33444D' }, b: { fill: '#1C2A3D', outline: '#080D14' } },
  },
]

export const isSetId = (id: unknown): id is SetId => PIECE_SETS.some((set) => set.id === id)

export const findSet = (id: string): PieceSet => PIECE_SETS.find((set) => set.id === id) ?? (PIECE_SETS[0] as PieceSet)

export type PieceImages = Record<PieceCode, string>

const MARKUP: Partial<Record<SetId, (code: PieceCode, paint: Paint) => string>> = {
  tournament: tournamentMarkup,
  minimal: minimalMarkup,
  neon: neonMarkup,
  pixel: pixelMarkup,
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
