/**
 * Turned pieces are the same on both sides, so each is described by its right-hand edge only,
 * from the top center to the bottom center. `x` is the distance from the center line.
 */
export type Step =
  | readonly [x: number, y: number]
  | readonly [c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number]

const n = (value: number): string => String(Math.round(value * 100) / 100)

export const CENTER = 50

/** A closed outline from a right-hand edge. */
export const mirrored = (start: readonly [number, number], steps: readonly Step[]): string => {
  const right = steps
    .map((step) =>
      step.length === 2
        ? `L${n(CENTER + step[0])} ${n(step[1])}`
        : `C${n(CENTER + step[0])} ${n(step[1])} ${n(CENTER + step[2])} ${n(step[3])} ${n(CENTER + step[4])} ${n(step[5])}`,
    )
    .join('')
  const points: (readonly [number, number])[] = [start]
  for (const step of steps) points.push(step.length === 2 ? step : [step[4], step[5]])
  let left = ''
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index] as Step
    const [x, y] = points[index] as readonly [number, number]
    left +=
      step.length === 2
        ? `L${n(CENTER - x)} ${n(y)}`
        : `C${n(CENTER - step[2])} ${n(step[3])} ${n(CENTER - step[0])} ${n(step[1])} ${n(CENTER - x)} ${n(y)}`
  }
  return `M${n(CENTER + start[0])} ${n(start[1])}${right}${left}Z`
}

/** A line across the piece that curves down slightly, the way a turned edge looks from just above. */
export const hoop = (half: number, y: number, dip = 1.6): string =>
  `M${n(CENTER - half)} ${n(y)}Q${n(CENTER)} ${n(y + dip * 2)} ${n(CENTER + half)} ${n(y)}`

export const circle = (x: number, y: number, r: number): string =>
  `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-r * 2)} 0Z`
