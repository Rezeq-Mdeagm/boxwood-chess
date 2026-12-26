// Draws the board textures: wood grain, marble veins and linen, each with its own cut per square.
// Run: npm run textures
import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

const SIZE = 1024
const CELL = SIZE / 8

const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const fade = (t) => t * t * (3 - 2 * t)
const noise = (x, y, seed) => {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = fade(x - ix)
  const fy = fade(y - iy)
  const a = hash(ix, iy, seed)
  const b = hash(ix + 1, iy, seed)
  const c = hash(ix, iy + 1, seed)
  const d = hash(ix + 1, iy + 1, seed)
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
}
const clamp = (value) => Math.min(1, Math.max(0, value))
const step = (low, high, value) => fade(clamp((value - low) / (high - low)))

/** Every square is a separate piece of veneer, so each gets its own spot in the log. */
const grain = (x, y, square) => {
  const u = x / CELL + hash(square, 1, 5) * 40
  const v = y / CELL + hash(square, 2, 5) * 40
  const sway = noise(u * 0.8, v * 0.4, 3) * 0.7 + noise(u * 2.2, v * 0.8, 4) * 0.16
  const ring = Math.abs((((u * 4.2 + sway * 2) % 1) + 1) % 1 - 0.5) * 2
  const fiber = noise(u * 34, v * 0.9, 5)
  const fine = noise(u * 82, v * 2.6, 6)
  const board = hash(square, 6, 5) * 0.12
  const amount = step(0.5, 1, ring) * 0.3 + step(0.5, 0.95, fiber) * 0.42 + step(0.6, 1, fine) * 0.34 + board
  return { alpha: clamp(amount) * 0.17, color: [92, 44, 10] }
}

const veins = (x, y, square) => {
  const u = x / CELL + hash(square, 3, 7) * 60
  const v = y / CELL + hash(square, 4, 7) * 60
  const bend = noise(u * 1.5, v * 1.5, 8) * 1.7 + noise(u * 3.4, v * 3.4, 9) * 0.6
  const tilt = hash(square, 5, 7) > 0.5 ? 1 : -1
  const wide = 1 - Math.abs(noise(u * 1.15 + bend, v * 0.8 * tilt + bend * 0.7, 10) * 2 - 1)
  const thin = 1 - Math.abs(noise(u * 2.7 + bend * 1.4, v * 2.1 * tilt + bend, 11) * 2 - 1)
  const weight = step(0.3, 0.75, noise(u * 0.9, v * 0.9, 12))
  const cloud = noise(u * 1.4, v * 1.4, 13)
  const amount = wide ** 18 * 0.62 * weight + thin ** 24 * 0.34 + step(0.5, 1, cloud) * 0.1
  return { alpha: clamp(amount) * 0.5, color: [84, 84, 92] }
}

/** A small tile that repeats, so its noise has to wrap around. */
const TILE = 256
const wrapped = (x, y, seed, across, down) => {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = fade(x - ix)
  const fy = fade(y - iy)
  const at = (i, j) => hash(((i % across) + across) % across, ((j % down) + down) % down, seed)
  return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy
}

const linen = (x, y) => {
  const u = x / TILE
  const v = y / TILE
  const warp = Math.sin(u * Math.PI * 2 * 32 + wrapped(u * 6, v * 24, 14, 6, 24) * 2.2) * 0.5 + 0.5
  const weft = Math.sin(v * Math.PI * 2 * 32 + wrapped(u * 24, v * 6, 15, 24, 6) * 2.2) * 0.5 + 0.5
  const slub = wrapped(u * 8, v * 64, 16, 8, 64) * wrapped(u * 64, v * 8, 17, 64, 8)
  return { alpha: clamp(warp * weft * 0.7 + slub * 0.6) * 0.24, color: [30, 26, 22] }
}

await mkdir('public/textures', { recursive: true })
for (const [name, draw, size] of [['grain', grain, SIZE], ['veins', veins, SIZE], ['linen', linen, TILE]]) {
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const square = Math.floor(y / CELL) * 8 + Math.floor(x / CELL)
      const { alpha, color } = draw(x, y, square)
      pixels.set([...color, Math.round(alpha * 255)], (y * size + x) * 4)
    }
  }
  const info = await sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality: 40, alphaQuality: 35, effort: 6 })
    .toFile(`public/textures/${name}.webp`)
  console.log(`${name}: ${(info.size / 1024).toFixed(0)} KB`)
}
