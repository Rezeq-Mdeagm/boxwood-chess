// Builds the six 3D pieces once, for the 3D board and for the 2D piece images.
// Run: npm run models
import { mkdir, writeFile } from 'node:fs/promises'
import { MeshoptSimplifier } from 'meshoptimizer'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg'
import { MeshBVH } from 'three-mesh-bvh'
import { foot, outlines } from '../src/pieces/models/outlines.ts'
import { EYE, buildHorse, eyeDepth } from './models/horse.mjs'

const AROUND = 64

/** Removes points that lie almost on a straight line, so flat stretches use few triangles. */
const thin = (points, tolerance = 0.00055) => {
  const result = [points[0]]
  let start = 0
  for (let end = 2; end < points.length; end += 1) {
    const a = points[start]
    const b = points[end]
    const length = a.distanceTo(b) || 1e-9
    const off = points
      .slice(start + 1, end)
      .some((p) => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length > tolerance)
    if (off) {
      result.push(points[end - 1])
      start = end - 1
    }
  }
  result.push(points.at(-1))
  return result.filter((point, index) => index === 0 || point.distanceTo(result[index - 1]) > 1e-5)
}

/** Rounds the corners of the turned foot, the way sandpaper would. */
const soften = (points, rounds = 2) => {
  let current = points
  for (let round = 0; round < rounds; round += 1) {
    const next = [current[0]]
    for (let i = 0; i < current.length - 1; i += 1) {
      const a = current[i]
      const b = current[i + 1]
      if (i > 0) next.push(a.clone().lerp(b, 0.25))
      if (i < current.length - 2) next.push(a.clone().lerp(b, 0.75))
    }
    next.push(current.at(-1))
    current = next
  }
  return current
}

const FOOT_POINTS = 9
const turned = (points) => {
  const profile = thin([...soften(points.slice(0, FOOT_POINTS)), ...points.slice(FOOT_POINTS)])
  const geometry = new THREE.LatheGeometry(profile, AROUND)
  geometry.deleteAttribute('uv')
  return geometry
}

const plain = (geometry) => {
  const result = geometry.index ? geometry : mergeVertices(geometry, 1e-5)
  for (const name of Object.keys(result.attributes)) {
    if (name !== 'position' && name !== 'normal') result.deleteAttribute(name)
  }
  return result
}

const creased = (geometry, angle = 0.7) => {
  geometry.deleteAttribute('uv')
  return plain(mergeVertices(toCreasedNormals(geometry, angle), 1e-5))
}

const pawn = () => ({ body: turned(outlines.pawn) })

const rook = () => {
  const parts = [turned(outlines.rook)]
  const inner = 0.186
  const outer = 0.262
  const half = (21 * Math.PI) / 180
  for (let index = 0; index < 6; index += 1) {
    const middle = Math.PI / 2 + (index * Math.PI) / 3
    const shape = new THREE.Shape()
    const inset = 0.008
    shape.absarc(0, 0, outer - inset, middle - half, middle + half, false)
    shape.absarc(0, 0, inner + inset, middle + half, middle - half, true)
    shape.closePath()
    const block = new THREE.ExtrudeGeometry(shape, {
      depth: 0.12 - inset,
      bevelEnabled: true,
      bevelSize: inset,
      bevelThickness: inset,
      bevelSegments: 2,
      curveSegments: 10,
    })
    block.rotateX(-Math.PI / 2)
    block.translate(0, 0.92, 0)
    parts.push(creased(block, 0.6))
  }
  return { body: mergeGeometries(parts.map(plain)) }
}

const bishop = () => {
  const whole = turned(outlines.bishop)
  const closed = mergeVertices(whole.clone(), 1e-5)
  // A real cut through the head, tilted 35 degrees, open at the upper right.
  const slot = new THREE.BoxGeometry(0.03, 0.26, 0.6)
  slot.rotateZ((-35 * Math.PI) / 180)
  slot.translate(0.112, 1.175, 0)
  for (const geometry of [closed, slot]) geometry.deleteAttribute('uv')
  const evaluator = new Evaluator()
  evaluator.attributes = ['position', 'normal']
  evaluator.useGroups = true
  const cut = evaluator.evaluate(
    new Brush(closed, new THREE.MeshBasicMaterial()),
    new Brush(slot, new THREE.MeshBasicMaterial()),
    SUBTRACTION,
  )
  // The walls of the cut come from the box. They are shaded dark below, so the slot reads at small sizes.
  const geometry = cut.geometry
  const dark = new Float32Array(geometry.attributes.position.count)
  const wall = geometry.groups[1]
  const order = geometry.index
  if (wall) {
    for (let i = wall.start; i < Math.min(wall.start + wall.count, order ? order.count : Infinity); i += 1) {
      dark[order ? order.getX(i) : i] = 1
    }
  }
  geometry.setAttribute('dark', new THREE.BufferAttribute(dark, 1))
  geometry.clearGroups()
  const merged = mergeVertices(geometry, 1e-6)
  return { body: merged }
}

const queen = () => {
  const parts = [turned(outlines.queen)]
  for (let index = 0; index < 9; index += 1) {
    const angle = Math.PI / 2 + (index * Math.PI * 2) / 9
    const bead = new THREE.SphereGeometry(0.043, 18, 12)
    bead.translate(Math.cos(angle) * 0.212, 1.445, Math.sin(angle) * 0.212)
    parts.push(bead)
  }
  return { body: mergeGeometries(parts.map(plain)) }
}

/** A cross with arms that widen towards their ends. */
const cross = (width, height, bar, depth) => {
  const bevel = 0.011
  const w = width / 2 - bevel
  const h = height - bevel * 2
  const flare = bar * 0.55
  const shape = new THREE.Shape(
    [
      [-bar - flare, 0], [bar + flare, 0], [bar, h * 0.42], [w, h * 0.57 - bar - flare], [w, h * 0.57 + bar + flare], [bar, h * 0.7],
      [bar + flare, h], [-bar - flare, h], [-bar, h * 0.7], [-w, h * 0.57 + bar + flare], [-w, h * 0.57 - bar - flare], [-bar, h * 0.42],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  )
  const top = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
  })
  top.translate(0, 1.594 + bevel, -depth / 2)
  return creased(top, 0.5)
}

/** The 3D king has a cross 0.24 tall and 0.19 wide. In the small 2D pictures its notches would close up,
 *  so those use a larger cross with slimmer bars. */
const king = () => ({
  body: turned(outlines.king),
  top: cross(0.19, 0.24, 0.022, 0.038),
  flatTop: cross(0.268, 0.292, 0.017, 0.034),
})

const knight = async () => {
  const base = turned([...foot(0.34), new THREE.Vector2(0.12, 0.262), new THREE.Vector2(0, 0.266)])
  const dense = buildHorse(0.0062)
  const positions = new Float32Array(dense.attributes.position.array)
  const normals = new Float32Array(dense.attributes.normal.array)
  // Keep normals in the measure, so shallow carving isn't flattened away.
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(dense.index.array),
    positions,
    3,
    normals,
    3,
    [0.32, 0.32, 0.32],
    null,
    14_000 * 3,
    0.02,
  )
  const horse = new THREE.BufferGeometry()
  horse.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  horse.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  horse.setIndex([...index])
  const body = mergeGeometries([base, compact(horse)].map(plain))
  const eyes = [-1, 1].map((side) => {
    const eye = new THREE.SphereGeometry(EYE.r, 16, 10)
    eye.scale(1.15, 0.92, 0.7)
    eye.translate(EYE.x, EYE.y, side * (eyeDepth() + 0.0015))
    return plain(eye)
  })
  return { body, accent: mergeGeometries(eyes) }
}

/** Drops vertices that no triangle uses. */
const compact = (geometry) => {
  const { index } = geometry
  const map = new Map()
  const next = []
  for (let i = 0; i < index.count; i += 1) {
    const old = index.getX(i)
    if (!map.has(old)) map.set(old, map.size)
    next.push(map.get(old))
  }
  const result = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const array = new Float32Array(map.size * attribute.itemSize)
    for (const [old, fresh] of map) {
      for (let k = 0; k < attribute.itemSize; k += 1) array[fresh * attribute.itemSize + k] = attribute.array[old * attribute.itemSize + k]
    }
    result.setAttribute(name, new THREE.BufferAttribute(array, attribute.itemSize))
  }
  result.setIndex(next)
  return result
}

/** Soft shading in creases and near the ground, worked out once by casting rays from every vertex. */
const occlusion = (body, extra) => {
  const all = extra ? mergeGeometries([body, extra].map((part) => plain(part.clone()))) : plain(body.clone())
  const bvh = new MeshBVH(all)
  const { position, normal } = body.attributes
  const rays = 72
  const reach = 0.42
  const directions = Array.from({ length: rays }, (_, i) => {
    const u = (i + 0.5) / rays
    const angle = i * Math.PI * (3 - Math.sqrt(5))
    const r = Math.sqrt(u)
    return new THREE.Vector3(r * Math.cos(angle), r * Math.sin(angle), Math.sqrt(1 - u))
  })
  const result = new Float32Array(position.count)
  const ray = new THREE.Ray()
  const n = new THREE.Vector3()
  const p = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 0, 1)
  for (let i = 0; i < position.count; i += 1) {
    n.fromBufferAttribute(normal, i).normalize()
    p.fromBufferAttribute(position, i)
    turn.setFromUnitVectors(up, n)
    ray.origin.copy(p).addScaledVector(n, 0.0025)
    let blocked = 0
    for (const direction of directions) {
      ray.direction.copy(direction).applyQuaternion(turn)
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, reach)
      if (hit) blocked += 1 - hit.distance / reach
      else if (ray.direction.y < -0.02) {
        const ground = -ray.origin.y / ray.direction.y
        if (ground > 0 && ground < reach) blocked += 0.6 * (1 - ground / reach)
      }
    }
    const { dark } = body.attributes
    const open = 1 - Math.min(1, (blocked / rays) * 1.35)
    result[i] = dark?.getX(i) ? Math.min(open, 0.12) : open
  }
  return result
}

const SCALE = 16_384 // Positions are stored as 16-bit steps of 1/16384, scaled to fit within +/-2 units.

/** Packs one part as 16-bit positions, 8-bit normals and shading, and 16-bit triangle indexes. */
const pack = (geometry, shade) => {
  const { position, normal } = geometry.attributes
  const count = position.count
  if (count > 65_535) throw new Error(`Too many vertices: ${count}`)
  const points = new Int16Array(count * 3)
  const directions = new Int8Array(count * 4)
  for (let i = 0; i < count; i += 1) {
    const n = new THREE.Vector3().fromBufferAttribute(normal, i).normalize()
    points.set([position.getX(i), position.getY(i), position.getZ(i)].map((value) => Math.round(value * SCALE)), i * 3)
    directions.set([n.x, n.y, n.z].map((value) => Math.round(value * 127)), i * 4)
    directions[i * 4 + 3] = Math.round((shade ? shade[i] : 1) * 127)
  }
  const indexes = new Uint16Array(geometry.index.array)
  return { count, triangles: indexes.length, points, directions, indexes }
}

/** A shorter list of triangles over the same points, for shadows and slower devices. */
const coarser = (geometry, share) => {
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(geometry.index.array),
    new Float32Array(geometry.attributes.position.array),
    3,
    new Float32Array(geometry.attributes.normal.array),
    3,
    [0.12, 0.12, 0.12],
    null,
    Math.floor((geometry.index.count * share) / 3) * 3,
    0.05,
  )
  return new Uint16Array(index)
}

await MeshoptSimplifier.ready
const pieces = { p: pawn(), r: rook(), n: await knight(), b: bishop(), q: queen(), k: king() }
const header = { scale: SCALE, parts: [] }
const chunks = []
let offset = 0
const place = (array) => {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
  const padding = Buffer.alloc((4 - (bytes.length % 4)) % 4)
  const start = offset
  chunks.push(bytes, padding)
  offset += bytes.length + padding.length
  return start
}
for (const [type, { body, accent, ...tops }] of Object.entries(pieces)) {
  for (const [kind, geometry] of Object.entries({ body, accent, ...tops })) {
    if (!geometry) continue
    const indexed = geometry.index ? geometry : mergeVertices(geometry)
    const shade = kind === 'accent' ? null : occlusion(indexed, kind === 'body' ? (accent ?? tops.top) : body)
    const packed = pack(indexed, shade)
    const coarse = kind === 'body' ? coarser(indexed, 0.24) : null
    header.parts.push({
      type,
      kind,
      vertices: packed.count,
      indexes: packed.triangles,
      points: place(packed.points),
      normals: place(packed.directions),
      order: place(packed.indexes),
      ...(coarse ? { coarse: place(coarse), coarseIndexes: coarse.length } : {}),
    })
    console.log(`${type} ${kind}: ${packed.count} vertices, ${packed.triangles / 3} triangles${coarse ? `, ${coarse.length / 3} coarse` : ''}`)
  }
}
const text = Buffer.from(JSON.stringify(header))
const head = Buffer.alloc(4 + Math.ceil(text.length / 4) * 4, 0x20)
head.writeUInt32LE(head.length - 4, 0)
text.copy(head, 4)
await mkdir('public/models', { recursive: true })
const file = Buffer.concat([head, ...chunks])
await writeFile('public/models/pieces.bin', file)
console.log(`${(file.length / 1024).toFixed(0)} KB`)
