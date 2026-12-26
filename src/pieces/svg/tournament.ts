import type { PieceType } from '../../core/index.ts'
import { contrast, mix } from '../../theme/color.ts'
import type { PieceCode, Paint } from '../types.ts'
import { CENTER, circle, hoop, mirrored } from './profile.ts'
import type { Step } from './profile.ts'

/**
 * Tournament: classic Staunton shapes with soft shading and a dark outline.
 * Drawn on a 100 x 100 square. Every piece stands on the line y = 95.
 */

interface Drawing {
  /** Closed outlines, drawn from back to front. */
  shapes: string[]
  /** Fine lines inside the outline. */
  lines: string[]
  /** Small solid details, such as an eye. */
  marks?: string[]
}

/** The stepped foot that every piece stands on: a flare, a thin ring and a rounded slab. `r` is its half-width. */
const foot = (r: number, neck: number, top: number): Step[] => [
  [neck + 1.4, top + 4.4, r * 0.66, top + 6.4, r * 0.8, top + 8.6],
  [r * 0.9, top + 9.2, r * 0.9, top + 12.8, r * 0.83, top + 13.4],
  [r * 1.03, top + 14.8, r * 1.05, top + 18.8, r, 95],
  [0, 95],
]

/** The two lines across the foot. They stop just short of the outline. */
const footLines = (r: number): string[] => [hoop(r * 0.76, 84.2, 1.7), hoop(r * 0.72, 80, 1.7)]

const pawn: Drawing = {
  shapes: [
    mirrored([0, 47], [[10.6, 47], [9.2, 56, 9.4, 62, 13.4, 71], ...foot(27, 13.4, 71)]),
    mirrored([0, 44], [[14, 44], [18.4, 44.2, 18.4, 50.4, 14, 50.6], [0, 50.6]]),
    circle(CENTER, 35.2, 13.2),
  ],
  lines: footLines(27),
}

const rook: Drawing = {
  shapes: [
    mirrored([0, 44], [[15, 44], [14.2, 54, 14.8, 62, 17.8, 71], ...foot(30, 17.8, 71)]),
    mirrored([0, 40.6], [[16.4, 40.6], [20.2, 40.8, 20.2, 46.2, 16.4, 46.4], [0, 46.4]]),
    'M26.8 19.8h10v5.8h7.6v-5.8h11.2v5.8h7.6v-5.8h10v12.8q0 4.4-6.6 8H33.4q-6.6-3.6-6.6-8Z',
  ],
  lines: [hoop(20.6, 32.2, 1.1), ...footLines(30)],
}

const bishop: Drawing = {
  shapes: [
    mirrored([0, 50], [[9.4, 50], [8.4, 60, 9.4, 65, 13.2, 71], ...foot(27.4, 13.2, 71)]),
    mirrored([0, 45.4], [[14.4, 45.4], [18.4, 45.6, 18.4, 51.4, 14.4, 51.6], [0, 51.6]]),
    mirrored([0, 17.6], [[2.6, 17.8], [10, 24.4, 15, 30.4, 15, 36.4], [15, 41, 12.6, 44, 9, 46.6], [0, 46.6]]),
    circle(CENTER, 14.6, 4),
  ],
  lines: footLines(27.4),
  marks: ['M57.2 22.6 60 25.8 52.8 36.6 50.6 35.2Z'],
}

const queen: Drawing = {
  shapes: [
    mirrored([0, 42], [[10.6, 42], [9, 55, 9.8, 63, 14.4, 71], ...foot(29, 14.4, 71)]),
    mirrored([0, 40.2], [[15, 40.2], [19, 40.4, 19, 46.2, 15, 46.4], [0, 46.4]]),
    'M27.6 18.6 34.8 41.4q15.2 3.6 30.4 0L72.4 18.6 63.6 27 61.2 14.2 53.8 25.4 50 12.4 46.2 25.4 38.8 14.2 36.4 27Z',
    circle(27.2, 16.6, 3.5),
    circle(38.4, 12, 3.5),
    circle(61.6, 12, 3.5),
    circle(72.8, 16.6, 3.5),
    circle(CENTER, 9.8, 4),
  ],
  lines: [hoop(14.8, 35.6, 1.6), ...footLines(29)],
}

const king: Drawing = {
  shapes: [
    mirrored([0, 42], [[11, 42], [9.4, 55, 10.2, 63, 14.8, 71], ...foot(29.6, 14.8, 71)]),
    mirrored([0, 40.2], [[15.6, 40.2], [19.6, 40.4, 19.6, 46.2, 15.6, 46.4], [0, 46.4]]),
    'M47.4 3.4h5.2v4.4h4.6v5.2h-4.6v7h-5.2v-7h-4.6V7.8h4.6Z',
    mirrored([0, 17.4], [[8, 17.4, 17.6, 18.6, 20.4, 21.6], [18, 28, 15.4, 34, 14, 41.4], [0, 41.4]]),
  ],
  lines: [hoop(15.8, 25.8, 1.2), ...footLines(29.6)],
}

const knight: Drawing = {
  shapes: [
    // The base sits behind the neck.
    mirrored([0, 76], [[21.4, 76], [26, 76.4, 26, 82.6, 22.6, 83.4], [29.4, 84.6, 30, 89.8, 29, 95], [0, 95]]),
    // Neck, mane, ear, face, muzzle and throat, from the back of the base.
    'M71.6 78.6C77.4 61 77.4 42.4 69 30.6 63.8 23.4 57.4 19.6 50.6 17.9L45.4 11.6Q42.4 15.8 42 20.6C37.4 23 34.6 26.8 32.4 31.8 30.2 36.8 26 40.6 22 45.6 19 49.4 18.8 53.6 21.2 56.6 23.6 59.6 27.6 60.2 30.8 58 33.2 56.2 35.4 55 38.4 54.6 43.2 54 47.4 51.8 50 48.2 50.4 57 44.8 61.6 38.6 66.2 33.6 69.8 30 73.6 28.8 78.6Z',
  ],
  lines: [
    // Mane: the crest and its locks.
    'M53.6 23.4C64 29 69.4 42 67.8 61.4',
    'M60.8 28.8 64.4 26.4M66 38.2 70.6 36M68.2 48.6 73 47.4M68 59 72.8 58.8',
    // Cheek.
    'M42.6 41C47 42.2 49.8 44.8 50 48.2',
    // Mouth.
    'M23.8 53.8 28.6 50.6',
    hoop(21.4, 83.2, 1.4),
  ],
  marks: [
    // Eye and nostril.
    'M38 31.6q3.6-2.6 6.6-.2q-1.3 3.9-4.5 3.4q-1.9-.6-2.1-3.2Z',
    circle(25, 47.4, 1.3),
  ],
}

const DRAWINGS: Record<PieceType, Drawing> = { p: pawn, r: rook, n: knight, b: bishop, q: queen, k: king }

export const tournamentMarkup = (code: PieceCode, paint: Paint): string => {
  const drawing = DRAWINGS[code[1] as PieceType]
  const { fill, outline } = paint
  // Dark pieces need their inner lines drawn light, or the detail vanishes.
  const dark = contrast(fill, '#ffffff') > contrast(fill, '#000000')
  const lit = mix(fill, '#ffffff', dark ? 0.32 : 0.6)
  const shade = mix(fill, dark ? '#000000' : mix(outline, '#7a5230', 0.55), dark ? 0.42 : 0.3)
  const line = dark ? mix(fill, '#ffffff', 0.5) : outline
  const shapes = drawing.shapes.map((d) => `<path d="${d}"/>`).join('')
  return (
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${mix(fill, shade, 0.35)}"/>` +
    `<stop offset=".26" stop-color="${lit}"/><stop offset=".56" stop-color="${fill}"/><stop offset="1" stop-color="${shade}"/></linearGradient></defs>` +
    `<g fill="url(#g)" stroke="${outline}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${shapes}` +
    `<g fill="none" stroke="${line}" stroke-width="${dark ? 1.5 : 1.7}" stroke-opacity="${dark ? 0.9 : 0.75}">${drawing.lines
      .map((d) => `<path d="${d}"/>`)
      .join('')}</g></g>` +
    (drawing.marks ? `<g fill="${dark ? mix(fill, '#ffffff', 0.78) : outline}">${drawing.marks.map((d) => `<path d="${d}"/>`).join('')}</g>` : '')
  )
}
