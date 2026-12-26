import type { Color, Game, PlayedMove, Square } from '../core/index.ts'
import { drawBoard, readLook } from './picture.ts'

// Makes an animated GIF of a game. After the first picture, each move stores only the squares that changed,
// so even a long game stays small.

const SIZE = 480
/** Time for each move, in hundredths of a second. */
const STEP = 85
const HOLD = 320

/** Picks 255 colors that stand for all colors of a picture, by splitting the fullest box again and again. */
export const pickColors = (pixels: Uint8ClampedArray, count = 255): number[][] => {
  const seen = new Map<number, number>()
  for (let index = 0; index < pixels.length; index += 4) {
    const key = ((pixels[index] as number) >> 2 << 12) | ((pixels[index + 1] as number) >> 2 << 6) | ((pixels[index + 2] as number) >> 2)
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }
  type Box = { colors: [number[], number][]; range: number; axis: number }
  const measure = (colors: Box['colors']): Box => {
    let range = 0
    let axis = 0
    for (let channel = 0; channel < 3; channel += 1) {
      let low = 255
      let high = 0
      for (const [color] of colors) {
        low = Math.min(low, color[channel] as number)
        high = Math.max(high, color[channel] as number)
      }
      if (high - low > range) [range, axis] = [high - low, channel]
    }
    const weight = colors.reduce((sum, [, times]) => sum + times, 0)
    return { colors, range: colors.length > 1 ? range * Math.sqrt(weight) : 0, axis }
  }
  const boxes: Box[] = [measure([...seen].map(([key, times]) => [[((key >> 12) & 63) * 4 + 2, ((key >> 6) & 63) * 4 + 2, (key & 63) * 4 + 2], times]))]
  while (boxes.length < count) {
    const next = boxes.reduce((best, box, index) => (box.range > (boxes[best]?.range ?? 0) ? index : best), 0)
    const box = boxes[next]
    if (!box?.range) break
    box.colors.sort(([a], [b]) => (a[box.axis] as number) - (b[box.axis] as number))
    const half = box.colors.reduce((sum, [, times]) => sum + times, 0) / 2
    let sum = 0
    let at = 0
    while (at < box.colors.length - 1 && (sum += box.colors[at]?.[1] ?? 0) < half) at += 1
    at = Math.max(1, at)
    boxes.splice(next, 1, measure(box.colors.slice(0, at)), measure(box.colors.slice(at)))
  }
  return boxes.map(({ colors }) => {
    const weight = colors.reduce((sum, [, times]) => sum + times, 0) || 1
    return [0, 1, 2].map((channel) => Math.round(colors.reduce((sum, [color, times]) => sum + (color[channel] as number) * times, 0) / weight))
  })
}

/** The compression every GIF uses: runs of pixels that came before are replaced by short codes. */
export const compress = (pixels: Uint8Array): Uint8Array => {
  const out: number[] = []
  let buffer = 0
  let bits = 0
  let size = 9
  let next = 258
  let codes = new Map<number, number>()
  const put = (code: number) => {
    buffer |= code << bits
    bits += size
    while (bits >= 8) {
      out.push(buffer & 255)
      buffer >>= 8
      bits -= 8
    }
  }
  put(256)
  let prefix = pixels[0] as number
  for (let index = 1; index < pixels.length; index += 1) {
    const pixel = pixels[index] as number
    const key = (prefix << 8) | pixel
    const known = codes.get(key)
    if (known !== undefined) {
      prefix = known
      continue
    }
    put(prefix)
    if (next === 4096) {
      put(256)
      codes = new Map()
      size = 9
      next = 258
    } else {
      if (next === 1 << size) size += 1
      codes.set(key, next)
      next += 1
    }
    prefix = pixel
  }
  put(prefix)
  put(257)
  if (bits) out.push(buffer & 255)
  return Uint8Array.from(out)
}

const word = (value: number) => [value & 255, value >> 8]

/** Squares that look different after a move, including the marks of the move before. */
const changed = (move: PlayedMove, before: PlayedMove | null): Square[] => {
  const squares = [move.from, move.to, ...(before ? [before.from, before.to] : [])]
  const row = move.from[1]
  if (move.kind === 'castle-king') squares.push(`h${row}` as Square, `f${row}` as Square)
  if (move.kind === 'castle-queen') squares.push(`a${row}` as Square, `d${row}` as Square)
  if (move.kind === 'en-passant') squares.push(`${move.to[0]}${row}` as Square)
  return [...new Set(squares)]
}

/** The whole game as an animation that repeats. `onProgress` gets a share from 0 to 1. */
export const drawAnimation = async (game: Game, orientation: Color, onProgress?: (share: number) => void): Promise<Blob> => {
  const look = await readLook()
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('This browser cannot draw pictures')
  const whole = { x: 0, y: 0, size: SIZE }
  // The colors come from two pictures: one without marks, and one with them.
  drawBoard(context, look, game.startFen, orientation, null, whole)
  const plain = context.getImageData(0, 0, SIZE, SIZE).data
  drawBoard(context, look, game.startFen, orientation, { from: 'e2', to: 'e5' } as { from: Square; to: Square }, whole)
  const marked = context.getImageData(0, 0, SIZE, SIZE).data
  drawBoard(context, look, game.startFen, orientation, { from: 'd1', to: 'd4' } as { from: Square; to: Square }, whole)
  const more = context.getImageData(0, 0, SIZE, SIZE).data
  const all = new Uint8ClampedArray(plain.length * 3)
  all.set(plain)
  all.set(marked, plain.length)
  all.set(more, plain.length * 2)
  const palette = pickColors(all)
  const nearest = new Int16Array(1 << 15).fill(-1)
  const indexOf = (r: number, g: number, b: number): number => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    const known = nearest[key] as number
    if (known >= 0) return known
    let best = 0
    let distance = Infinity
    for (let index = 0; index < palette.length; index += 1) {
      const [x, y, z] = palette[index] as [number, number, number]
      const away = (x - r) ** 2 * 2 + (y - g) ** 2 * 4 + (z - b) ** 2 * 3
      if (away < distance) [best, distance] = [index, away]
    }
    nearest[key] = best
    return best
  }
  const parts: Uint8Array[] = []
  const add = (...bytes: number[]) => parts.push(Uint8Array.from(bytes))
  add(...[...'GIF89a'].map((char) => char.charCodeAt(0)), ...word(SIZE), ...word(SIZE), 0xf7, 0, 0)
  add(...Array.from({ length: 256 }, (_, index) => palette[index] ?? [0, 0, 0]).flat())
  // Repeat without end.
  add(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((char) => char.charCodeAt(0)), 3, 1, 0, 0, 0)
  const frame = (x: number, y: number, width: number, height: number, delay: number) => {
    const { data } = context.getImageData(x, y, width, height)
    const pixels = new Uint8Array(width * height)
    for (let index = 0; index < pixels.length; index += 1) pixels[index] = indexOf(data[index * 4] as number, data[index * 4 + 1] as number, data[index * 4 + 2] as number)
    add(0x21, 0xf9, 4, 4, ...word(delay), 0, 0, 0x2c, ...word(x), ...word(y), ...word(width), ...word(height), 0, 8)
    const bytes = compress(pixels)
    for (let start = 0; start < bytes.length; start += 255) {
      const block = bytes.subarray(start, start + 255)
      add(block.length)
      parts.push(block)
    }
    add(0)
  }
  drawBoard(context, look, game.startFen, orientation, null, whole)
  frame(0, 0, SIZE, SIZE, STEP + 40)
  const cell = SIZE / 8
  const { moves } = game
  let since = performance.now()
  for (const [index, move] of moves.entries()) {
    const squares = changed(move, moves[index - 1] ?? null)
    drawBoard(context, look, move.fenAfter, orientation, move, whole, squares)
    const places = squares.map((square) => ({ x: orientation === 'w' ? 'abcdefgh'.indexOf(square[0] as string) : 7 - 'abcdefgh'.indexOf(square[0] as string), y: orientation === 'w' ? 8 - Number(square[1]) : Number(square[1]) - 1 }))
    const left = Math.min(...places.map((place) => place.x))
    const top = Math.min(...places.map((place) => place.y))
    const right = Math.max(...places.map((place) => place.x)) + 1
    const bottom = Math.max(...places.map((place) => place.y)) + 1
    frame(left * cell, top * cell, (right - left) * cell, (bottom - top) * cell, index === moves.length - 1 ? HOLD : STEP)
    if (performance.now() - since > 30) {
      onProgress?.((index + 1) / moves.length)
      await new Promise((resolve) => setTimeout(resolve, 0))
      since = performance.now()
    }
  }
  add(0x3b)
  return new Blob(parts as BlobPart[], { type: 'image/gif' })
}
