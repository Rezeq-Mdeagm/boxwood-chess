// Sculpts the knight's horse as a solid: the outline is inflated so it is thickest in the middle,
// then the mane, jaw, mouth, nostril, brow and ears are carved into it.
import * as THREE from 'three'
import { horse } from '../../src/pieces/models/outlines.ts'

const CELL = 0.0035
const X0 = -0.4
const Y0 = 0.16
const NX = 208
const NY = 308
/** Half the thickness of the neck, and how quickly the sides round over. */
const HALF = 0.165
const ROUND = 0.062

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low))
  return t * t * (3 - 2 * t)
}
const bump = (distance, width) => Math.exp(-((distance / width) ** 2))

const segmentDistance = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax
  const dy = by - ay
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))
  return [Math.hypot(px - ax - dx * t, py - ay - dy * t), t]
}

/** Distance from a point to a smooth line through `points`, and how far along it the nearest spot is (0 to 1). */
const pathDistance = (points) => {
  const line = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48)
  const lengths = [0]
  for (let i = 1; i < line.length; i += 1) lengths.push(lengths[i - 1] + line[i].distanceTo(line[i - 1]))
  const total = lengths.at(-1)
  return (x, y) => {
    let best = Infinity
    let along = 0
    for (let i = 1; i < line.length; i += 1) {
      const [distance, t] = segmentDistance(x, y, line[i - 1].x, line[i - 1].y, line[i].x, line[i].y)
      if (distance < best) {
        best = distance
        along = (lengths[i - 1] + t * (lengths[i] - lengths[i - 1])) / total
      }
    }
    return [best, along, total]
  }
}

// The horse goes down into its base, so the two join without a gap.
const outline = [...horse.getPoints(36)]
const lower = new THREE.Vector2(0.245, 0.19)
const lowerLeft = new THREE.Vector2(-0.195, 0.19)
if (outline.at(-1).distanceTo(outline[0]) < 1e-6) outline.pop()
outline.push(lower, lowerLeft)

const inside = (x, y) => {
  let odd = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const a = outline[i]
    const b = outline[j]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) odd = !odd
  }
  return odd
}

const edge = new Float32Array(NX * NY)
for (let j = 0; j < NY; j += 1) {
  for (let i = 0; i < NX; i += 1) {
    const x = X0 + i * CELL
    const y = Y0 + j * CELL
    let best = Infinity
    for (let k = 0, m = outline.length - 1; k < outline.length; m = k, k += 1) {
      best = Math.min(best, segmentDistance(x, y, outline[m].x, outline[m].y, outline[k].x, outline[k].y)[0])
    }
    edge[j * NX + i] = inside(x, y) ? best : -best
  }
}

// "Fullness" runs from 0 at the outline to 1 deep inside. Solving for it (a screened Poisson equation)
// gives round, even swelling with no ridge down the middle of narrow parts such as the muzzle.
const fullness = new Float32Array(NX * NY)
{
  const k = (CELL / ROUND) ** 2
  for (let index = 0; index < edge.length; index += 1) {
    fullness[index] = edge[index] > 0 ? 1 - Math.exp(-edge[index] / ROUND) : edge[index] / ROUND
  }
  for (let pass = 0; pass < 900; pass += 1) {
    let change = 0
    for (let j = 1; j < NY - 1; j += 1) {
      for (let i = 1; i < NX - 1; i += 1) {
        const index = j * NX + i
        if (edge[index] <= 0) continue
        const near = fullness[index - 1] + fullness[index + 1] + fullness[index - NX] + fullness[index + NX]
        const next = (near + k) / (4 + k)
        const step = (next - fullness[index]) * 1.7
        fullness[index] += step
        change = Math.max(change, Math.abs(step))
      }
    }
    if (change < 1e-6) break
  }
}

const sample = (field, x, y) => {
  const u = clamp((x - X0) / CELL, 0, NX - 1.001)
  const w = clamp((y - Y0) / CELL, 0, NY - 1.001)
  const i = Math.floor(u)
  const j = Math.floor(w)
  const a = u - i
  const b = w - j
  const index = j * NX + i
  return (
    (field[index] * (1 - a) + field[index + 1] * a) * (1 - b) +
    (field[index + NX] * (1 - a) + field[index + NX + 1] * a) * b
  )
}

// ---- Lines that the carving follows ----
const back = pathDistance([[-0.03, 1.105], [0.06, 1.085], [0.155, 1.03], [0.225, 0.935], [0.262, 0.815], [0.276, 0.66], [0.272, 0.5], [0.258, 0.34]])
const jaw = pathDistance([[0.03, 0.765], [0.042, 0.83], [0.018, 0.9], [-0.03, 0.945]])
const cheekLine = pathDistance([[-0.165, 0.76], [-0.2, 0.8], [-0.19, 0.85]])
const mouth = pathDistance([[-0.33, 0.712], [-0.285, 0.712], [-0.235, 0.728]])
const nostril = pathDistance([[-0.292, 0.762], [-0.278, 0.772], [-0.266, 0.768]])
const brow = pathDistance([[-0.19, 0.945], [-0.155, 0.972], [-0.115, 0.968]])
const chest = pathDistance([[0.03, 0.7], [0.035, 0.6], [-0.01, 0.5], [-0.07, 0.4], [-0.1, 0.3]])

export const EYE = { x: -0.142, y: 0.925, r: 0.0185 }

/** Local half-thickness: a slim muzzle and ears, and a full cheek and neck. */
const thickness = (x, y) => {
  const head = smooth(0.02, -0.26, x) * smooth(0.6, 0.72, y)
  const ear = smooth(1.05, 1.14, y) * smooth(0.02, -0.03, x)
  const cheek = bump(Math.hypot(x + 0.045, y - 0.85), 0.1)
  const shoulder = smooth(0.62, 0.3, y)
  return HALF * (1 - 0.36 * head - 0.5 * ear + 0.13 * cheek * (1 - head) + 0.06 * shoulder)
}

/** How far the surface is pushed in (positive) or raised (negative) at a point on the side. */
const relief = (x, y) => {
  let depth = 0
  // The mane stands proud of the neck, split into locks that sweep down and back.
  const [toBack, along, length] = back(x, y)
  const sweep = along * length * 11.4 - toBack * 3.4 - (toBack * 5.2) ** 2
  const phase = Math.abs((((sweep % 1) + 1) % 1) - 0.5) * 2
  const side = maneSide(x, y) - 0.02 * phase ** 3
  const ends = smooth(0.0, 0.05, along) * smooth(1.0, 0.9, along)
  const mane = smooth(-0.006, 0.008, side)
  depth -= 0.013 * mane * ends
  depth += 0.007 * bump(side + 0.007, 0.007) * ends
  depth += 0.021 * mane * ends * smooth(0.5, 1, phase) ** 1.7

  const [toJaw, jawAlong] = jaw(x, y)
  depth += 0.017 * bump(toJaw, 0.0085) * smooth(1, 0.72, jawAlong)
  const [toCheek] = cheekLine(x, y)
  depth += 0.007 * bump(toCheek, 0.014)
  const [toMouth] = mouth(x, y)
  depth += 0.022 * bump(toMouth, 0.0052)
  const [toNostril] = nostril(x, y)
  depth += 0.018 * bump(toNostril, 0.0068) - 0.004 * bump(toNostril - 0.014, 0.007)
  const [toBrow] = brow(x, y)
  depth -= 0.008 * bump(toBrow, 0.011)
  const toEye = Math.hypot(x - EYE.x, (y - EYE.y) * 1.25)
  depth += 0.012 * bump(toEye, 0.021) - 0.005 * bump(toEye - 0.03, 0.007)
  const [toChest] = chest(x, y)
  depth += 0.006 * bump(toChest, 0.026)
  return depth
}

/** Positive inside the mane, negative on the neck. */
const maneSide = (() => {
  const inner = [[-0.05, 1.05], [0.005, 0.995], [0.07, 0.93], [0.118, 0.85], [0.147, 0.75], [0.158, 0.62], [0.162, 0.5], [0.172, 0.36]]
  const line = new THREE.SplineCurve(inner.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(64)
  return (x, y) => {
    let best = Infinity
    let sign = 1
    for (let i = 1; i < line.length; i += 1) {
      const a = line[i - 1]
      const b = line[i]
      const [distance] = segmentDistance(x, y, a.x, a.y, b.x, b.y)
      if (distance < best) {
        best = distance
        sign = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) > 0 ? 1 : -1
      }
    }
    return best * sign
  }
})()

// The side detail doesn't depend on z, so work it out once per grid point.
const detail = new Float32Array(NX * NY)
const half = new Float32Array(NX * NY)
for (let j = 0; j < NY; j += 1) {
  for (let i = 0; i < NX; i += 1) {
    const x = X0 + i * CELL
    const y = Y0 + j * CELL
    detail[j * NX + i] = edge[j * NX + i] > -0.05 ? relief(x, y) : 0
    half[j * NX + i] = thickness(x, y)
  }
}

/** One ear: a rounded cone, hollowed at the front. Negative inside. */
const ear = (x, y, wide) => {
  const [ax, ay, az] = [-0.062, 1.045, 0.046]
  const [bx, by, bz] = [-0.103, 1.192, 0.062]
  const d = [bx - ax, by - ay, bz - az]
  const p = [x - ax, y - ay, wide - az]
  const t = clamp((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2))
  const radius = 0.036 * (1 - t) ** 0.72 + 0.0045 + 0.007 * Math.sin(Math.PI * Math.min(1, t * 1.25))
  const cone = Math.hypot(p[0] - d[0] * t, p[1] - d[1] * t, (p[2] - d[2] * t) * 1.25) - radius
  const hollow = Math.hypot(p[0] - d[0] * t + 0.02, (p[1] - d[1] * t) * 0.6, (p[2] - d[2] * t) - 0.02) - radius * 0.72
  return Math.max(cone, -hollow * smooth(0.12, 0.3, t))
}

const blend = (a, b, width) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / width)
  return b + (a - b) * h - width * h * (1 - h)
}

/** Negative inside the horse, positive outside. */
export const horseField = (x, y, z) => {
  const u = sample(fullness, x, y)
  const t = sample(half, x, y)
  const push = sample(detail, x, y)
  const wide = Math.abs(z)
  // The outline's ear is replaced by two separate ears.
  const trim = 0.05 * smooth(1.072, 1.112, y) * smooth(0.015, -0.03, x)
  const across = Math.max(0, wide + push * smooth(0.0, 0.03, wide))
  const body = ((1 - u) ** 2 + (across / t) ** 2 - 1) * ROUND * 0.5 + trim
  return y > 0.98 && x < 0.02 ? blend(body, ear(x, y, wide), 0.012) : body
}

/** Finds the surface with "surface nets": one vertex per crossed cell, then a few steps onto the true surface. */
export const meshField = (field, bounds, cell) => {
  const [min, max] = bounds
  const size = min.map((low, axis) => Math.ceil((max[axis] - low) / cell) + 1)
  const [sx, sy, sz] = size
  const values = new Float32Array(sx * sy * sz)
  const at = (i, j, k) => (k * sy + j) * sx + i
  for (let k = 0; k < sz; k += 1) {
    for (let j = 0; j < sy; j += 1) {
      for (let i = 0; i < sx; i += 1) {
        values[at(i, j, k)] = field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell)
      }
    }
  }
  const vertexOf = new Int32Array(sx * sy * sz).fill(-1)
  const positions = []
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]
  const edges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]
  for (let k = 0; k < sz - 1; k += 1) {
    for (let j = 0; j < sy - 1; j += 1) {
      for (let i = 0; i < sx - 1; i += 1) {
        const v = corners.map(([a, b, c]) => values[at(i + a, j + b, k + c)])
        let x = 0
        let y = 0
        let z = 0
        let count = 0
        for (const [a, b] of edges) {
          if (v[a] < 0 === v[b] < 0) continue
          const t = v[a] / (v[a] - v[b])
          x += corners[a][0] + (corners[b][0] - corners[a][0]) * t
          y += corners[a][1] + (corners[b][1] - corners[a][1]) * t
          z += corners[a][2] + (corners[b][2] - corners[a][2]) * t
          count += 1
        }
        if (!count) continue
        vertexOf[at(i, j, k)] = positions.length / 3
        positions.push(min[0] + (i + x / count) * cell, min[1] + (j + y / count) * cell, min[2] + (k + z / count) * cell)
      }
    }
  }
  const index = []
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) index.push(a, c, b, b, c, d)
    else index.push(a, b, c, b, d, c)
  }
  for (let k = 1; k < sz - 1; k += 1) {
    for (let j = 1; j < sy - 1; j += 1) {
      for (let i = 1; i < sx - 1; i += 1) {
        const here = values[at(i, j, k)] < 0
        if (here !== values[at(i + 1, j, k)] < 0) {
          quad(vertexOf[at(i, j - 1, k - 1)], vertexOf[at(i, j, k - 1)], vertexOf[at(i, j - 1, k)], vertexOf[at(i, j, k)], !here)
        }
        if (here !== values[at(i, j + 1, k)] < 0) {
          quad(vertexOf[at(i - 1, j, k - 1)], vertexOf[at(i, j, k - 1)], vertexOf[at(i - 1, j, k)], vertexOf[at(i, j, k)], here)
        }
        if (here !== values[at(i, j, k + 1)] < 0) {
          quad(vertexOf[at(i - 1, j - 1, k)], vertexOf[at(i, j - 1, k)], vertexOf[at(i - 1, j, k)], vertexOf[at(i, j, k)], !here)
        }
      }
    }
  }
  const e = cell * 0.35
  const gradient = (x, y, z) => [
    (field(x + e, y, z) - field(x - e, y, z)) / (2 * e),
    (field(x, y + e, z) - field(x, y - e, z)) / (2 * e),
    (field(x, y, z + e) - field(x, y, z - e)) / (2 * e),
  ]
  const normals = new Float32Array(positions.length)
  for (let n = 0; n < positions.length; n += 3) {
    for (let step = 0; step < 3; step += 1) {
      const [x, y, z] = positions.slice(n, n + 3)
      const g = gradient(x, y, z)
      const length2 = g[0] ** 2 + g[1] ** 2 + g[2] ** 2 || 1
      const move = clamp(field(x, y, z) / length2, -cell * 0.4 / Math.sqrt(length2), cell * 0.4 / Math.sqrt(length2))
      positions[n] -= g[0] * move
      positions[n + 1] -= g[1] * move
      positions[n + 2] -= g[2] * move
    }
    const g = gradient(positions[n], positions[n + 1], positions[n + 2])
    const length = Math.hypot(...g) || 1
    normals.set(g.map((value) => value / length), n)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setIndex(index)
  return geometry
}

export const buildHorse = (cell = 0.0065) =>
  meshField(horseField, [[-0.36, 0.2, -0.21], [0.31, 1.2, 0.21]], cell)

/** Where the eye sits on the surface of the head. */
export const eyeDepth = () => {
  let low = 0
  let high = 0.2
  for (let step = 0; step < 40; step += 1) {
    const middle = (low + high) / 2
    if (horseField(EYE.x, EYE.y, middle) < 0) low = middle
    else high = middle
  }
  return low
}
