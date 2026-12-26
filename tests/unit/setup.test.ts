import { describe, expect, it } from 'vitest'
import { START_FEN, boardFromFen } from '../../src/core/index.ts'
import type { BoardMap, Piece, Square } from '../../src/core/index.ts'
import { castlingOptions, placement, problemWith, toFen } from '../../src/setup/position.ts'
import { compress, pickColors } from '../../src/share/gif.ts'

const put = (from: BoardMap, changes: Record<string, string | null>): BoardMap => {
  const next = new Map(from)
  for (const [square, code] of Object.entries(changes)) {
    if (code) next.set(square as Square, { type: code.toLowerCase(), color: code === code.toLowerCase() ? 'b' : 'w' } as Piece)
    else next.delete(square as Square)
  }
  return next
}

describe('setting up a position', () => {
  const start = boardFromFen(START_FEN)

  it('writes the position the usual way', () => {
    expect(placement(start)).toBe(START_FEN.split(' ')[0])
    expect(toFen(start, 'w', ['K', 'Q', 'k', 'q'])).toBe(START_FEN)
    expect(toFen(put(new Map(), { e1: 'K', e8: 'k', c3: 'n' }), 'b', ['K'])).toBe('4k3/8/8/8/8/2n5/8/4K3 b - - 0 1')
  })

  it('allows castling only where king and rook are at home', () => {
    expect(castlingOptions(start)).toEqual(['K', 'Q', 'k', 'q'])
    expect(castlingOptions(put(start, { h1: null, e8: null, e7: 'k' }))).toEqual(['Q'])
    expect(toFen(put(start, { a1: null }), 'w', ['K', 'Q', 'k', 'q'])).toContain(' w Kkq ')
  })

  it('says what is missing', () => {
    expect(problemWith(start, 'w')).toBeNull()
    expect(problemWith(put(start, { e8: null }), 'w')).toBe('Put a black king on the board.')
    expect(problemWith(put(start, { e4: 'K' }), 'w')).toBe('White has more than one king.')
    expect(problemWith(put(start, { d8: 'p' }), 'w')).toBe("Pawns can't stand on the first or the last row.")
    expect(problemWith(put(start, { d4: 'P' }), 'w')).toBe('White has more than eight pawns.')
    expect(problemWith(put(start, { d4: 'Q' }), 'w')).toBe('White has more than sixteen pieces.')
    // Black is in check, so it can't be White's move.
    const check = put(new Map(), { e1: 'K', e8: 'k', e5: 'R' })
    expect(problemWith(check, 'w')).toBe("Black is in check, so it has to be Black's move.")
    expect(problemWith(check, 'b')).toBeNull()
  })
})

/** Reads GIF compression back, the way every viewer does. */
const expand = (bytes: Uint8Array): number[] => {
  const out: number[] = []
  let table: number[][] = []
  let size = 9
  let buffer = 0
  let bits = 0
  let before: number[] | null = null
  const reset = () => {
    table = Array.from({ length: 258 }, (_, index) => (index < 256 ? [index] : []))
    size = 9
    before = null
  }
  reset()
  for (const byte of bytes) {
    buffer |= byte << bits
    bits += 8
    while (bits >= size) {
      const code = buffer & ((1 << size) - 1)
      buffer >>= size
      bits -= size
      if (code === 256) {
        reset()
        continue
      }
      if (code === 257) return out
      const entry: number[] = table[code] ?? [...before!, before![0]!]
      out.push(...entry)
      if (before && table.length < 4096) table.push([...before, entry[0]!])
      if (table.length === 1 << size && size < 12) size += 1
      before = entry
    }
  }
  return out
}

describe('animations', () => {
  it('come out of the compression as they went in', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const flat = new Uint8Array(4000).fill(3)
    const noisy = Uint8Array.from({ length: 60_000 }, () => Math.floor(random() * 255))
    const striped = Uint8Array.from({ length: 30_000 }, (_, index) => (Math.floor(index / 37) % 5) * 40)
    for (const pixels of [flat, noisy, striped, Uint8Array.of(9)]) expect(expand(compress(pixels))).toEqual([...pixels])
    expect(compress(flat).length).toBeLessThan(200)
  })

  it('choose colors that come close to the picture', () => {
    const pixels = new Uint8ClampedArray(4 * 300)
    const palette = [[250, 240, 200], [90, 50, 20], [20, 120, 60]]
    for (let index = 0; index < 300; index += 1) pixels.set([...palette[index % 3]!, 255], index * 4)
    const colors = pickColors(pixels, 8)
    expect(colors).toHaveLength(3)
    for (const wanted of palette) expect(Math.min(...colors.map((color) => Math.hypot(...color.map((value, channel) => value - wanted[channel]!))))).toBeLessThan(6)
  })
})
