import type { PieceType } from '../../core/index.ts'
import { luminance, mix } from '../../theme/color.ts'
import type { Paint, PieceCode } from '../types.ts'
import { SPRITES } from './sprites.ts'

/** Five steps from shadow to highlight. Shadows lean cool and highlights lean warm, as in 16-bit art. */
const ramp = (fill: string): string[] => {
  const dark = luminance(fill) < 0.14
  return [
    mix(fill, '#1a1238', dark ? 0.62 : 0.52),
    mix(fill, '#3a2a52', dark ? 0.36 : 0.3),
    fill,
    mix(fill, dark ? '#a9b4d8' : '#fff3d0', dark ? 0.24 : 0.5),
    mix(fill, dark ? '#dfe6ff' : '#ffffff', dark ? 0.5 : 0.86),
  ]
}

export const pixelMarkup = (code: PieceCode, { fill, outline }: Paint): string => {
  const tones = ramp(fill)
  const dark = luminance(fill) < 0.14
  const colors: Record<string, string> = {
    0: outline,
    1: tones[0] as string,
    2: tones[1] as string,
    3: tones[2] as string,
    4: tones[3] as string,
    5: tones[4] as string,
    x: dark ? (tones[4] as string) : outline,
  }
  const paths: Record<string, string> = {}
  SPRITES[code[1] as PieceType].forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const tone = row[x] as string
      let end = x + 1
      while (row[end] === tone) end += 1
      if (tone !== '.') paths[tone] = `${paths[tone] ?? ''}M${x} ${y}h${end - x}v1h-${end - x}z`
      x = end
    }
  })
  // Scale the 32-pixel grid up to the 100-unit square that every set is drawn on.
  return `<g transform="scale(3.125)" shape-rendering="crispEdges">${Object.entries(paths)
    .map(([tone, d]) => `<path fill="${colors[tone]}" d="${d}"/>`)
    .join('')}</g>`
}
