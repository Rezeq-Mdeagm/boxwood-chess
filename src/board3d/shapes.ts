// The drawn sets get their own solid shapes in 3D: Minimal is cut in plain facets, Pixel is built from blocks.
// Both are made from the same outlines as the wooden pieces.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PieceType } from '../core/index.ts'
import { foot, horse, outlines } from '../pieces/models/outlines.ts'

export interface Solid {
  body: BufferGeometry
  accent: BufferGeometry | null
}
export type Solids = Record<PieceType, Solid>

const PROFILES: Record<PieceType, readonly Vector2[]> = {
  p: outlines.pawn,
  r: outlines.rook,
  b: outlines.bishop,
  q: outlines.queen,
  k: outlines.king,
  n: [...foot(0.34), new Vector2(0.12, 0.262), new Vector2(0, 0.266)],
}

// ---- Facets ----

/** Keeps only the points that shape the outline, so each turned piece has a few clean bands. */
const simplify = (points: readonly Vector2[], tolerance: number): Vector2[] => {
  const first = points[0] as Vector2
  const last = points.at(-1) as Vector2
  let far = 0
  let at = 0
  points.forEach((point, index) => {
    const length = first.distanceTo(last) || 1e-9
    const off = Math.abs((last.x - first.x) * (first.y - point.y) - (first.x - point.x) * (last.y - first.y)) / length
    if (off > far) [far, at] = [off, index]
  })
  if (far <= tolerance || points.length < 3) return [first, last]
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)]
}

const bare = (geometry: BufferGeometry): BufferGeometry => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  for (const name of Object.keys(flat.attributes)) if (name !== 'position') flat.deleteAttribute(name)
  return flat
}

const join = (parts: BufferGeometry[]): BufferGeometry => {
  const whole = mergeGeometries(parts.map(bare))
  // Without shared points, every triangle keeps its own flat side.
  whole.computeVertexNormals()
  return whole
}

const box = (width: number, height: number, depth: number, x: number, y: number, z: number, tilt = 0): BufferGeometry => {
  const geometry = new BoxGeometry(width, height, depth)
  geometry.rotateZ(tilt)
  geometry.translate(x, y, z)
  return geometry
}

const SIDES = 12

const facetedPiece = (type: PieceType): Solid => {
  const parts: BufferGeometry[] = [new LatheGeometry(simplify(PROFILES[type], 0.016), SIDES)]
  let accent: BufferGeometry | null = null
  if (type === 'r') {
    for (let index = 0; index < 6; index += 1) {
      const block = new BoxGeometry(0.085, 0.12, 0.14)
      block.translate(0.208, 0.97, 0)
      block.rotateY((index * Math.PI) / 3 + Math.PI / 12)
      parts.push(block)
    }
  } else if (type === 'q') {
    for (let index = 0; index < 9; index += 1) {
      const angle = (index * Math.PI * 2) / 9
      const bead = new IcosahedronGeometry(0.055, 0)
      bead.translate(Math.cos(angle) * 0.212, 1.45, Math.sin(angle) * 0.212)
      parts.push(bead)
    }
  } else if (type === 'k') {
    parts.push(box(0.062, 0.27, 0.05, 0, 1.72, 0), box(0.2, 0.062, 0.05, 0, 1.735, 0))
  } else if (type === 'b') {
    accent = join([box(0.028, 0.2, 0.2, 0.085, 1.165, 0, (-35 * Math.PI) / 180)])
  } else if (type === 'n') {
    const head = new ExtrudeGeometry(horse, {
      depth: 0.15,
      curveSegments: 3,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelThickness: 0.075,
      bevelSize: 0.06,
      bevelOffset: -0.06,
    })
    head.translate(0, 0, -0.075)
    parts.push(head)
    accent = join([-1, 1].map((side) => box(0.05, 0.05, 0.02, -0.13, 0.9, side * 0.145)))
  }
  return { body: join(parts), accent }
}

// ---- Blocks ----

const BLOCK = 0.068

/** The widest radius of a turned piece at each height, or less than nothing above its top. */
const widthAt = (points: readonly Vector2[], y: number): number => {
  let widest = -1
  for (let index = 1; index < points.length; index += 1) {
    const [a, b] = [points[index - 1] as Vector2, points[index] as Vector2]
    const [low, high] = [Math.min(a.y, b.y), Math.max(a.y, b.y)]
    if (y < low || y > high) continue
    widest = Math.max(widest, high === low ? Math.max(a.x, b.x) : a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y))
  }
  return widest
}

const horseOutline = horse.getPoints(16)

/** How deep the horse is at a point of its side view, by the rule in the brief. Less than nothing outside it. */
const horseDepth = (x: number, y: number): number => {
  let inside = false
  let edge = Infinity
  horseOutline.forEach((a, index) => {
    const b = horseOutline[(index + 1) % horseOutline.length] as Vector2
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
    const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1e-9
    const along = Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / length))
    edge = Math.min(edge, Math.hypot(x - a.x - along * (b.x - a.x), y - a.y - along * (b.y - a.y)))
  })
  return inside ? 0.165 * Math.sqrt(1 - (1 - Math.min(edge / 0.15, 1)) ** 2) + BLOCK * 0.4 : -1
}

const isSolid = (type: PieceType, x: number, y: number, z: number): boolean => {
  const r = Math.hypot(x, z)
  if (r <= widthAt(PROFILES[type], y) + BLOCK * 0.18) return true
  if (type === 'n') return Math.abs(z) <= horseDepth(x, y)
  if (type === 'r') return y > 0.9 && y < 1.06 && r > 0.17 && r < 0.29 && (Math.abs(x) > 0.1 !== Math.abs(z) > 0.1 || r > 0.235)
  if (type === 'q') return y > 1.38 && y < 1.5 && r > 0.15 && r < 0.27 && Math.round((Math.atan2(z, x) / Math.PI) * 4) % 2 === 0
  if (type === 'k') return y > 1.58 && y < 1.88 && Math.abs(z) < 0.05 && (Math.abs(x) < 0.05 || (Math.abs(x) < 0.13 && y > 1.7 && y < 1.77))
  return false
}

const FACES = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
] as const

const blockPiece = (type: PieceType): Solid => {
  const across = 7
  const height = Math.ceil(1.95 / BLOCK)
  const span = across * 2 + 1
  const filled = new Uint8Array(span * span * height)
  const at = (x: number, y: number, z: number) => (y * span + (z + across)) * span + (x + across)
  for (let y = 0; y < height; y += 1) {
    for (let z = -across; z <= across; z += 1) {
      for (let x = -across; x <= across; x += 1) {
        if (isSolid(type, x * BLOCK, (y + 0.5) * BLOCK, z * BLOCK)) filled[at(x, y, z)] = 1
      }
    }
  }
  const has = (x: number, y: number, z: number) =>
    y >= 0 && y < height && Math.abs(x) <= across && Math.abs(z) <= across && filled[at(x, y, z)] === 1
  const points: number[] = []
  const normals: number[] = []
  const tones: number[] = []
  for (let y = 0; y < height; y += 1) {
    for (let z = -across; z <= across; z += 1) {
      for (let x = -across; x <= across; x += 1) {
        if (!has(x, y, z)) continue
        for (const [nx, ny, nz] of FACES) {
          if ((ny === -1 && y === 0) || has(x + nx, y + ny, z + nz)) continue
          // Two directions along the face, in an order that keeps its front outside.
          const [ux, uy, uz] = nx ? [0, 0, -nx] : [1, 0, 0]
          const [vx, vy, vz] = nx ? [0, 1, 0] : ny ? [0, 0, -ny] : [0, nz, 0]
          const corner = (u: number, v: number) => [
            (x + nx / 2 + (ux * u + vx * v) / 2) * BLOCK,
            (y + 0.5 + ny / 2 + (uy * u + vy * v) / 2) * BLOCK,
            (z + nz / 2 + (uz * u + vz * v) / 2) * BLOCK,
          ]
          const [a, b, c, d] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
          points.push(...(a as number[]), ...(b as number[]), ...(c as number[]), ...(a as number[]), ...(c as number[]), ...(d as number[]))
          // A checkered shade, like the dithering of old game sprites.
          const covered = has(x + nx, y + ny + 1, z + nz) ? 0.8 : 1
          const tone = covered * ((x + y + z) % 2 ? 0.95 : 1)
          for (let index = 0; index < 6; index += 1) {
            normals.push(nx, ny, nz)
            tones.push(tone, tone, tone)
          }
        }
      }
    }
  }
  const body = new BufferGeometry()
  body.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  body.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  body.setAttribute('color', new BufferAttribute(new Float32Array(tones), 3))
  return { body, accent: null }
}

const TYPES: readonly PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k']
const build = (make: (type: PieceType) => Solid): Solids => Object.fromEntries(TYPES.map((type) => [type, make(type)])) as Solids

let faceted: Solids | null = null
let blocks: Solids | null = null
export const facetedPieces = (): Solids => (faceted ??= build(facetedPiece))
export const blockPieces = (): Solids => (blocks ??= build(blockPiece))
