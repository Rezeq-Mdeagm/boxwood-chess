import type { PieceType } from '../../core/index.ts'
import type { Paint, PieceCode } from '../types.ts'
import { circle } from './profile.ts'

/**
 * Minimal: flat shapes with no shading. Each piece is one body on one bar, cut from circles,
 * straight lines and a single diagonal.
 */
interface Flat {
  shapes: string[]
  /** Cuts through the body, drawn in the outline color. */
  cuts?: string[]
}

const bar = (half: number) => `M${50 - half} 83.5h${half * 2}a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-${half * 2}a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3Z`

const SHAPES: Record<PieceType, Flat> = {
  p: {
    shapes: ['M42.5 48h15L66.6 86H33.4Z', circle(50, 40, 14), bar(23)],
  },
  r: {
    shapes: ['M34 42h32l3.2 44H30.8Z', 'M27 21.5h11.5v8h6v-8h11v8h6v-8H73V44H27Z', bar(27)],
  },
  n: {
    shapes: ['M71 86V50.5C71 32.8 60.6 22.4 46.6 21.4L43.4 13.5 35.6 24.8 20.4 47.6c-1.6 2.5-1.2 5.8 1 7.8l3.8 3.4c2 1.8 4.9 2.1 7.2.8L45 52.4 29.5 86H71Z', bar(25)],
    cuts: [circle(42, 35.6, 3)],
  },
  b: {
    shapes: ['M43 58h14l7.2 28h-28.4Z', 'M50 17.5C61 28.5 68 38.5 68 47.4 68 57 60 63.5 50 63.5S32 57 32 47.4C32 38.5 39 28.5 50 17.5Z', circle(50, 14.5, 4.6), bar(23)],
    cuts: ['M58.6 29.4 48.4 43.6l3.4 2.4L62 32.4Z'],
  },
  q: {
    shapes: ['M36 56h28l4.6 30H31.4Z', 'M25 24.5 38 40.5 50 17.5 62 40.5 75 24.5 67.5 61.5h-35Z', circle(24.5, 22, 5), circle(50, 14, 5.6), circle(75.5, 22, 5), bar(25)],
  },
  k: {
    shapes: ['M46.6 5h6.8v6.6H60v6.8h-6.6V31h-6.8v-12.6H40v-6.8h6.6Z', 'M31 27h38c3 0 5 2.6 4.2 5.4L66 60l3.4 26H30.6L34 60l-7.2-27.6C26 29.6 28 27 31 27Z', bar(26)],
    cuts: ['M35.2 60.4h29.6v3.4H35.2Z'],
  },
}

export const minimalMarkup = (code: PieceCode, { fill, outline }: Paint): string => {
  const { shapes, cuts = [] } = SHAPES[code[1] as PieceType]
  return (
    `<g fill="${outline}" stroke="${outline}" stroke-width="5.4" stroke-linejoin="round">${shapes.map((d) => `<path d="${d}"/>`).join('')}</g>` +
    `<g fill="${fill}">${shapes.map((d) => `<path d="${d}"/>`).join('')}</g>` +
    `<g fill="${outline}">${cuts.map((d) => `<path d="${d}"/>`).join('')}</g>`
  )
}
