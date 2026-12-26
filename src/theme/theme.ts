import type { Color } from '../core/index.ts'
import type { Paint } from '../pieces/types.ts'
import type { PieceImages, SetId } from '../pieces/sets.ts'
import { findSet, isSetId } from '../pieces/sets.ts'
import { BACKGROUNDS, BOARDS } from './boards.ts'
import type { BoardStyle, Texture } from './boards.ts'
import { contrast, isHex, luminance, mix, readableOn } from './color.ts'

export type Frame = 'none' | 'thin' | 'wide'
export type Coordinates = 'inside' | 'outside' | 'hidden'

/** Everything a player can change about how the board looks. Nulls mean "use what the set or board comes with". */
export interface Theme {
  board: string
  light: string
  dark: string
  texture: Texture
  set: SetId
  whiteFill: string | null
  blackFill: string | null
  whiteOutline: string | null
  blackOutline: string | null
  background: string
  highlight: string
  pieceSize: number
  frame: Frame
  coordinates: Coordinates
}

export const FRAMES: readonly { value: Frame; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'thin', label: 'Thin' },
  { value: 'wide', label: 'Wide' },
]

export const COORDINATES: readonly { value: Coordinates; label: string }[] = [
  { value: 'inside', label: 'Inside' },
  { value: 'outside', label: 'Outside' },
  { value: 'hidden', label: 'Hidden' },
]

export const PIECE_SIZE = { min: 80, max: 100, standard: 96 } as const

export const findBoard = (id: string): BoardStyle => BOARDS.find((board) => board.id === id) ?? (BOARDS[0] as BoardStyle)

export const boardFields = (id: string): Pick<Theme, 'board' | 'light' | 'dark' | 'texture'> => {
  const { light, dark, texture } = findBoard(id)
  return { board: id, light, dark, texture }
}

export const DEFAULT_THEME: Theme = {
  ...boardFields('walnut'),
  set: 'wood',
  whiteFill: null,
  blackFill: null,
  whiteOutline: null,
  blackOutline: null,
  background: 'baize',
  highlight: '#E3B341',
  pieceSize: PIECE_SIZE.standard,
  frame: 'thin',
  coordinates: 'inside',
}

/** The outline a side needs so that it doesn't sink into the board. */
const autoOutline = (theme: Theme, color: Color, fill: string, standard: string): string => {
  const board = findBoard(theme.board)
  const untouched = board.light === theme.light && board.dark === theme.dark
  // Neon tubes sit on their own dark plate, so they never need another outline.
  if (theme.set === 'neon') return standard
  if (color === 'b' && untouched && board.blackOutline) return board.blackOutline
  const worst = (outline: string) =>
    Math.min(
      ...[theme.light, theme.dark].map((square) => Math.max(contrast(fill, square), contrast(outline, square))),
    )
  if (worst(standard) >= 1.8) return standard
  return worst(PALE_OUTLINE) > worst(standard) ? PALE_OUTLINE : standard
}

export const themePaint = (theme: Theme): Record<Color, Paint> => {
  const { paint } = findSet(theme.set)
  const side = (color: Color): Paint => {
    const fill = (color === 'w' ? theme.whiteFill : theme.blackFill) ?? paint[color].fill
    const chosen = color === 'w' ? theme.whiteOutline : theme.blackOutline
    return { fill, outline: chosen ?? autoOutline(theme, color, fill, paint[color].outline) }
  }
  return { w: side('w'), b: side('b') }
}

/** Each texture covers the whole board, except linen, which is a small repeating tile. */
const TEXTURE_FILES: Record<Texture, string> = {
  none: 'none',
  grain: 'url("/textures/grain.webp") 0 0 / 100% 100%',
  veins: 'url("/textures/veins.webp") 0 0 / 100% 100%',
  linen: 'url("/textures/linen.webp") 0 0 / 25% 25%',
}

/** The pale outline that dark pieces get on boards dark enough to swallow them. */
export const PALE_OUTLINE = '#C9D2E6'

/** The board's look as CSS variables. Set them on any element and every board inside repaints. */
export const boardVars = (
  theme: Theme,
  images: PieceImages | null,
  large: Partial<PieceImages> = {},
): Record<string, string> => {
  const vars: Record<string, string> = {
    '--sq-light': theme.light,
    '--sq-dark': theme.dark,
    '--sq-texture': TEXTURE_FILES[theme.texture],
    '--hl': theme.highlight,
    '--dot-on-light': luminance(theme.light) > 0.12 ? 'rgb(24 16 10 / 0.34)' : 'rgb(255 255 255 / 0.5)',
    '--dot-on-dark': luminance(theme.dark) > 0.12 ? 'rgb(24 16 10 / 0.36)' : 'rgb(255 255 255 / 0.5)',
    '--coord-on-light': readableOn(theme.light, mix(theme.dark, '#000000', 0.25)),
    '--coord-on-dark': readableOn(theme.dark, theme.light),
    '--ink-on-light': readableOn(theme.light, '#1b120c', 7),
    '--ink-on-dark': readableOn(theme.dark, luminance(theme.dark) > 0.18 ? '#1b120c' : '#fff8ec'),
    '--frame': mix(theme.dark, '#1a0f08', 0.45),
    '--piece-size': `${theme.pieceSize}%`,
    '--piece-rendering': theme.set === 'pixel' ? 'pixelated' : 'auto',
  }
  const paint = themePaint(theme)
  vars['--white-fill'] = paint.w.fill
  vars['--white-outline'] = paint.w.outline
  vars['--black-fill'] = paint.b.fill
  vars['--black-outline'] = paint.b.outline
  if (images) {
    for (const [code, url] of Object.entries(images) as [keyof PieceImages, string][]) {
      vars[`--p-${code}`] = `url("${url}")`
      vars[`--pl-${code}`] = `url("${large[code] ?? url}")`
    }
  }
  return vars
}

export const backgroundVars = (id: string): Record<string, string> => {
  const background = BACKGROUNDS.find((entry) => entry.id === id) ?? BACKGROUNDS[0]
  return { '--hue': String(background?.hue ?? 163), '--tint': String(background?.chroma ?? 0.03) }
}

/** Turns anything, such as an old save or a shared link, into a theme that is safe to use. */
export const cleanTheme = (value: unknown): Theme => {
  const theme = { ...DEFAULT_THEME }
  if (!value || typeof value !== 'object') return theme
  const saved = value as Record<string, unknown>
  if (BOARDS.some((board) => board.id === saved['board'])) Object.assign(theme, boardFields(saved['board'] as string))
  for (const key of ['light', 'dark', 'highlight'] as const) if (isHex(saved[key])) theme[key] = saved[key]
  for (const key of ['whiteFill', 'blackFill', 'whiteOutline', 'blackOutline'] as const) {
    theme[key] = isHex(saved[key]) ? saved[key] : null
  }
  if (['none', 'grain', 'veins', 'linen'].includes(saved['texture'] as string)) theme.texture = saved['texture'] as Texture
  if (isSetId(saved['set'])) theme.set = saved['set']
  if (BACKGROUNDS.some((entry) => entry.id === saved['background'])) theme.background = saved['background'] as string
  if (typeof saved['pieceSize'] === 'number' && Number.isFinite(saved['pieceSize'])) {
    theme.pieceSize = Math.min(PIECE_SIZE.max, Math.max(PIECE_SIZE.min, Math.round(saved['pieceSize'])))
  }
  if (FRAMES.some((entry) => entry.value === saved['frame'])) theme.frame = saved['frame'] as Frame
  if (COORDINATES.some((entry) => entry.value === saved['coordinates'])) theme.coordinates = saved['coordinates'] as Coordinates
  return theme
}

export const sameTheme = (a: Theme, b: Theme): boolean =>
  (Object.keys(DEFAULT_THEME) as (keyof Theme)[]).every((key) => a[key] === b[key])
