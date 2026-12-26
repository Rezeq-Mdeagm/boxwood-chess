import type { PieceType } from '../../core/index.ts'
import { mix } from '../../theme/color.ts'
import type { Paint, PieceCode } from '../types.ts'
import { circle } from './profile.ts'

/**
 * Neon: bent glass tubes in front of a dark plate. The plate keeps the tubes readable on pale boards
 * and disappears on dark ones. The glow is built from wide faint strokes, which cost far less than a blur.
 */
interface Sign {
  plate: string[]
  tubes: string[]
}

const FOOT = 'M29 93.5h42M33 86.5h34'

const SIGNS: Record<PieceType, Sign> = {
  p: {
    plate: ['M43 50C42.5 65 37 76 31 86L27 94.5h46L69 86C63 76 57.5 65 57 50Z', circle(50, 38, 13)],
    tubes: [circle(50, 38, 12.5), 'M43.4 53C42.6 66 38.4 76 33 86.5M56.6 53C57.4 66 61.6 76 67 86.5', FOOT],
  },
  r: {
    plate: ['M28 22h44v18l-6 5 4 41 4 8.5H26L30 86l4-41-6-5Z'],
    tubes: ['M35.5 45.5h29L72 39V22.5H61.5v7.5h-6.8v-7.5h-9.4V30h-6.8v-7.5H28V39Z', 'M37.5 51.5 33.5 86.5M62.5 51.5 66.5 86.5', FOOT],
  },
  n: {
    plate: ['M71 86C76 66 74 44 63 31 57 24 50 20.5 44 13.5L41.5 22C35 26 32 32 29 38L21 49C19 54 21 60 27 61L36 57 47 54C44 62 34 72 32 86L27 94.5h46Z'],
    tubes: ['M68.6 86.5C74 66 72.6 45.5 62 32.8 56 25.8 49.4 21.4 44 14.4L41.6 23.4C35.4 27 32.6 32.4 29.8 38.6L21.8 49.4C20 53.8 22.2 59 27 59.6L35.4 55.8C40 55.6 45.4 54 49.4 49.8 49.4 60.4 36.8 69 33 86.5', 'M40 35.4l3.6-1.8', 'M55.4 33.4C62.6 41 65.4 52 64.4 64', FOOT],
  },
  b: {
    plate: ['M50 14C62 26 67 34 67 43 67 50 62 55 57.5 57.5 58.5 69 63 78 68 86l5 8.5H27L32 86c5-8 9.5-17 10.5-28.5C38 55 33 50 33 43 33 34 38 26 50 14Z'],
    tubes: ['M50 20.5C60.6 30.6 65.6 37 65.6 43.6 65.6 51 59 56.4 50 56.4S34.4 51 34.4 43.6C34.4 37 39.4 30.6 50 20.5Z', circle(50, 14.4, 3.9), 'M57.6 31.4 49 43.4', 'M43.6 62.6C42.4 72 38.6 79.4 33 86.5M56.4 62.6C57.6 72 61.4 79.4 67 86.5', FOOT],
  },
  q: {
    plate: ['M23 24 36 44 34 52 38 56C39 68 34 78 30 86l-4 8.5h48L70 86c-4-8-9-18-8-30l4-4-2-8L77 24 63 34 50 11 37 34Z'],
    tubes: ['M26 24.5 34.4 50.5h31.2L74 24.5 61.4 36.6 50 14.8 38.6 36.6Z', circle(24.6, 19.4, 3.6), circle(50, 10, 3.6), circle(75.4, 19.4, 3.6), 'M40 57C40 70 37 78.4 32 86.5M60 57C60 70 63 78.4 68 86.5', FOOT],
  },
  k: {
    plate: ['M46 4h8v5.4h5.4v7.6H54v6C66 23 73 26 73 32L65 52l-3.6 5C61.4 69 65 78 70 86l4 8.5H26L30 86c5-8 8.6-17 8.6-29L35 52 27 32c0-6 7-9 19-9v-6h-5.4V9.4H46Z'],
    tubes: ['M50 5.4v17M43 12.4h14', 'M35.6 50.5C32.6 42 28.8 36.4 28.8 31 28.8 25.6 38 23.4 50 23.4S71.2 25.6 71.2 31C71.2 36.4 67.4 42 64.4 50.5Z', 'M40 57C40 70 37 78.4 32 86.5M60 57C60 70 63 78.4 68 86.5', FOOT],
  },
}

export const neonMarkup = (code: PieceCode, { fill, outline }: Paint): string => {
  const { plate, tubes } = SIGNS[code[1] as PieceType]
  const lines = tubes.map((d) => `<path d="${d}"/>`).join('')
  const layer = (width: number, color: string, opacity: number) =>
    `<g stroke="${color}" stroke-width="${width}" stroke-opacity="${opacity}">${lines}</g>`
  return (
    `<g fill="${outline}" stroke="${outline}" stroke-width="7" stroke-linejoin="round" opacity=".88">${plate
      .map((d) => `<path d="${d}"/>`)
      .join('')}</g>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${layer(11, fill, 0.12)}${layer(7.4, fill, 0.2)}${layer(3.6, fill, 1)}${layer(1.3, mix(fill, '#ffffff', 0.82), 1)}</g>`
  )
}
