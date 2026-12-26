import type { Color } from '../core/index.ts'
import { difference, luminance, withLightness } from './color.ts'
import { PALE_OUTLINE, themePaint } from './theme.ts'
import type { Theme } from './theme.ts'

export interface VisibilityProblem {
  kind: 'square' | 'sides' | 'squares'
  side?: Color
  square?: 'light' | 'dark'
  message: string
}

/** Differences below these are hard to see at a glance on a phone. */
const PIECE_NEEDS = 25
const SIDES_NEED = 24
const SQUARES_NEED = 11

const DARK_OUTLINE = '#120C0A'

/** A piece stands out through its body and its outline together. The thin outline counts a little less. */
const standsOut = (fill: string, outline: string, square: string): number =>
  Math.hypot(difference(fill, square), difference(outline, square) * 0.92)

export const findProblems = (theme: Theme): VisibilityProblem[] => {
  const paint = themePaint(theme)
  const problems: VisibilityProblem[] = []
  if (difference(theme.light, theme.dark) < SQUARES_NEED) {
    problems.push({ kind: 'squares', message: 'The light and dark squares look almost the same.' })
  }
  if (difference(paint.w.fill, paint.b.fill) < SIDES_NEED) {
    problems.push({ kind: 'sides', message: "White's and Black's pieces look too much alike." })
  }
  for (const side of ['w', 'b'] as const) {
    for (const square of ['light', 'dark'] as const) {
      if (standsOut(paint[side].fill, paint[side].outline, theme[square]) < PIECE_NEEDS) {
        problems.push({
          kind: 'square',
          side,
          square,
          message: `${side === 'w' ? "White's" : "Black's"} pieces are hard to see on the ${square} squares.`,
        })
      }
    }
  }
  return problems
}

/** Changes as little as possible: outlines first, then how light or dark the colors are. */
export const fixTheme = (theme: Theme): Theme => {
  let next = { ...theme }
  if (difference(next.light, next.dark) < SQUARES_NEED) {
    const lighter = luminance(next.light) >= luminance(next.dark) ? next.light : next.dark
    next = { ...next, light: withLightness(lighter, 0.9), dark: withLightness(lighter, 0.62) }
  }
  const sideFine = (side: Color) => !findProblems(next).some((problem) => problem.kind === 'square' && problem.side === side)
  if (findProblems(next).some((problem) => problem.kind === 'sides')) {
    const paint = themePaint(next)
    next = { ...next, whiteFill: withLightness(paint.w.fill, 0.92), blackFill: withLightness(paint.b.fill, 0.3) }
  }
  for (const side of ['w', 'b'] as const) {
    const outlineKey = side === 'w' ? 'whiteOutline' : 'blackOutline'
    const fillKey = side === 'w' ? 'whiteFill' : 'blackFill'
    const attempts: Partial<Theme>[] = [
      { [outlineKey]: null },
      { [outlineKey]: DARK_OUTLINE },
      { [outlineKey]: PALE_OUTLINE },
      { [outlineKey]: null, [fillKey]: withLightness(themePaint(next)[side].fill, side === 'w' ? 0.93 : 0.27) },
      { [outlineKey]: side === 'w' ? DARK_OUTLINE : PALE_OUTLINE, [fillKey]: withLightness(themePaint(next)[side].fill, side === 'w' ? 0.93 : 0.27) },
      { [outlineKey]: null, [fillKey]: null },
    ]
    for (const attempt of attempts) {
      if (sideFine(side)) break
      const before = next
      next = { ...next, ...attempt }
      if (!sideFine(side) && attempt !== attempts.at(-1)) next = before
    }
  }
  return next
}
