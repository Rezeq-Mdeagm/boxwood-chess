import { describe, expect, it } from 'vitest'
import { chanceLost, labelMove, labelMoves } from '../../src/core/index.ts'
import type { Judged } from '../../src/core/index.ts'

const at = (cp: number | null, best: string | null = 'a2a3', mate: number | null = null): Judged => ({ score: { cp, mate }, best })

describe('move labels', () => {
  it("measure the drop in the mover's own winning chances", () => {
    expect(chanceLost({ cp: 0, mate: null }, { cp: -300, mate: null }, 'w')).toBeCloseTo(0.251, 2)
    expect(chanceLost({ cp: 0, mate: null }, { cp: -300, mate: null }, 'b')).toBe(0)
    expect(chanceLost({ cp: 0, mate: null }, { cp: 300, mate: null }, 'b')).toBeCloseTo(0.251, 2)
  })

  it('go from best to blunder', () => {
    expect(labelMove(at(20), at(20), 'w', 'a2a3')).toBe('best')
    expect(labelMove(at(20), at(0), 'w', 'h2h3')).toBe('good')
    expect(labelMove(at(20), at(-50), 'w', 'h2h3')).toBe('inaccuracy')
    expect(labelMove(at(20), at(-100), 'w', 'h2h3')).toBe('mistake')
    expect(labelMove(at(20), at(-200), 'w', 'h2h3')).toBe('blunder')
    expect(labelMove(at(-20), at(200), 'b', 'h7h6')).toBe('blunder')
  })

  it('losing a little in a won position is no mistake, but missing mate for a draw is', () => {
    expect(labelMove(at(1200), at(900), 'w', 'h2h3')).toBe('good')
    expect(labelMove(at(null, 'd1h5', 1), at(0), 'w', 'h2h3')).toBe('blunder')
    expect(labelMove(at(null, 'd1h5', 3), at(null, null, 1), 'w', 'h2h3')).toBe('good')
  })

  it('leave moves without a judgment blank', () => {
    const moves = [{ color: 'w' as const, uci: 'e2e4' }, { color: 'b' as const, uci: 'e7e5' }]
    expect(labelMoves([at(20, 'e2e4'), at(25), null], moves)).toEqual(['best', null])
  })
})
