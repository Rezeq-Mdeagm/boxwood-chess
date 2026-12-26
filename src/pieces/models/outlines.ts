import * as THREE from 'three'

/** The Staunton outlines from the brief, as [radius, height]. One board square is 1 unit wide. */

type Point = readonly [number, number]

const v = ([x, y]: Point) => new THREE.Vector2(Math.max(0, x), y)
const curve = (...points: Point[]) => new THREE.SplineCurve(points.map(v)).getPoints(24)

export const foot = (r: number): THREE.Vector2[] =>
  (
    [
      [0, 0],
      [r, 0],
      [r + 0.012, 0.02],
      [r + 0.012, 0.09],
      [r - 0.02, 0.12],
      [r - 0.05, 0.14],
      [r - 0.04, 0.17],
      [r - 0.045, 0.2],
      [r - 0.1, 0.235],
    ] as const
  ).map(v)

const ring = (r: number, y: number, h = 0.045) => [
  v([r - 0.05, y - 0.012]),
  ...curve([r - h / 2, y], [r, y + h / 2], [r - h / 2, y + h]),
  v([r - 0.05, y + h + 0.012]),
]

const ball = (y: number, r: number) =>
  Array.from({ length: 25 }, (_, index) => {
    const angle = ((-60 + (150 * index) / 24) * Math.PI) / 180
    return v([r * Math.cos(angle), y + r * Math.sin(angle)])
  })

export const outlines = {
  pawn: [
    ...foot(0.31),
    ...curve([0.21, 0.235], [0.15, 0.34], [0.115, 0.47], [0.11, 0.56]),
    ...ring(0.2, 0.585),
    ...ball(0.785, 0.165),
  ],
  rook: [
    ...foot(0.34),
    ...curve([0.24, 0.235], [0.2, 0.34], [0.185, 0.52], [0.19, 0.7]),
    ...ring(0.245, 0.73),
    ...([[0.25, 0.8], [0.262, 0.83], [0.262, 0.93], [0.19, 0.93], [0.19, 0.9], [0, 0.9]] as const).map(v),
  ],
  bishop: [
    ...foot(0.33),
    ...curve([0.23, 0.235], [0.155, 0.38], [0.12, 0.6], [0.115, 0.78]),
    ...ring(0.215, 0.8),
    ...ring(0.17, 0.865, 0.035),
    ...curve([0.105, 0.915], [0.165, 1], [0.17, 1.08], [0.125, 1.2], [0.05, 1.3]),
    ...ball(1.335, 0.048),
  ],
  queen: [
    ...foot(0.36),
    ...curve([0.26, 0.235], [0.17, 0.42], [0.13, 0.7], [0.125, 0.95]),
    ...ring(0.235, 0.97),
    ...ring(0.185, 1.04, 0.035),
    ...curve([0.12, 1.09], [0.135, 1.2], [0.185, 1.34], [0.235, 1.43]),
    ...([[0.2, 1.44], [0.15, 1.4]] as const).map(v),
    ...curve([0.15, 1.4], [0.12, 1.46], [0.05, 1.5]),
    ...ball(1.545, 0.052),
  ],
  king: [
    ...foot(0.37),
    ...curve([0.27, 0.235], [0.18, 0.44], [0.14, 0.74], [0.135, 1.03]),
    ...ring(0.245, 1.05),
    ...ring(0.195, 1.12, 0.035),
    ...curve([0.13, 1.17], [0.145, 1.28], [0.19, 1.42], [0.215, 1.5]),
    ...curve([0.215, 1.5], [0.17, 1.56], [0.05, 1.6], [0, 1.605]),
  ],
}

/** The horse, seen from the side and facing left. It stands on foot(.34). */
export const horse = new THREE.Shape()
horse.moveTo(-0.2, 0.25)
horse.bezierCurveTo(-0.24, 0.4, -0.17, 0.52, -0.08, 0.6)
horse.bezierCurveTo(-0.03, 0.65, 0.01, 0.69, 0.02, 0.755)
horse.bezierCurveTo(-0.05, 0.755, -0.11, 0.72, -0.165, 0.685)
horse.bezierCurveTo(-0.2, 0.655, -0.25, 0.64, -0.285, 0.665)
horse.bezierCurveTo(-0.325, 0.695, -0.33, 0.74, -0.31, 0.775)
horse.bezierCurveTo(-0.285, 0.83, -0.235, 0.885, -0.205, 0.945)
horse.bezierCurveTo(-0.18, 1, -0.15, 1.045, -0.1, 1.075)
horse.lineTo(-0.095, 1.175)
horse.bezierCurveTo(-0.06, 1.16, -0.03, 1.13, -0.01, 1.1)
horse.bezierCurveTo(0.12, 1.08, 0.235, 0.97, 0.265, 0.8)
horse.bezierCurveTo(0.29, 0.62, 0.28, 0.42, 0.25, 0.25)
horse.closePath()
