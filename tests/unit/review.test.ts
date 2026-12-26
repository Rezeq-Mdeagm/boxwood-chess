import { describe, expect, it } from 'vitest'
import { Game, accuracyOf, chanceLost, factsOf, isSlip, labelMove, labelMoves, moveAccuracy } from '../../src/core/index.ts'
import type { Judged } from '../../src/core/index.ts'
import { ownMistakes } from '../../src/review/own-mistakes.ts'
import type { SavedGame } from '../../src/state/archive.ts'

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

describe('finer labels', () => {
  const plain = { offered: null, recapture: false, free: false, choices: 20 }
  const two = [{ color: 'w' as const, uci: 'a2a3' }, { color: 'b' as const, uci: 'h7h6' }]
  const seen = (cp: number, best: string, second: number | null = null): Judged => ({ score: { cp, mate: null }, best, second: second === null ? null : { cp: second, mate: null } })

  it('calls a move great when nothing else comes close', () => {
    expect(labelMoves([seen(150, 'a2a3', -60), at(150)], two.slice(0, 1), { facts: () => plain })).toEqual(['great'])
    expect(labelMoves([seen(150, 'a2a3', 120), at(150)], two.slice(0, 1), { facts: () => plain })).toEqual(['best'])
    // Taking back, or taking what nobody protects, isn't hard to find.
    expect(labelMoves([seen(150, 'a2a3', -60), at(150)], two.slice(0, 1), { facts: () => ({ ...plain, recapture: true }) })).toEqual(['best'])
    expect(labelMoves([seen(150, 'a2a3', -60), at(150)], two.slice(0, 1), { facts: () => ({ ...plain, free: true }) })).toEqual(['best'])
  })

  it('calls a sound sacrifice brilliant, unless the game was won anyway or is lost all the same', () => {
    const facts = () => ({ ...plain, offered: { square: 'h7' as const, type: 'b' as const, net: 2 } })
    expect(labelMoves([seen(180, 'a2a3', 20), at(180)], two.slice(0, 1), { facts })).toEqual(['brilliant'])
    expect(labelMoves([seen(1500, 'a2a3', 1200), at(1500)], two.slice(0, 1), { facts })).toEqual(['best'])
    expect(labelMoves([seen(-400, 'a2a3', -500), at(-400)], two.slice(0, 1), { facts })).toEqual(['best'])
  })

  it('knows opening moves, but not when they are blunders', () => {
    expect(labelMoves([at(20, 'e2e4'), at(20), at(25)], two, { book: 2 })).toEqual(['book', 'book'])
    expect(labelMoves([at(20, 'e2e4'), at(-400)], two.slice(0, 1), { book: 1 })).toEqual(['blunder'])
  })

  it("calls it a missed chance when the other side's mistake goes unpunished", () => {
    // White blunders, and Black gives the advantage straight back.
    expect(labelMoves([at(0, 'e2e4'), at(-400, 'e7e5'), at(0)], two)).toEqual(['blunder', 'miss'])
    // Losing a level game is still a blunder.
    expect(labelMoves([at(0, 'e2e4'), at(-20, 'e7e5'), at(400)], two)).toEqual(['good', 'blunder'])
    expect(isSlip('miss')).toBe(true)
  })

  it('finds a real brilliant move on the board', () => {
    // Legal's trap: the queen is left to be taken, and mate follows.
    const game = Game.fromPgn('1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#')
    const facts = factsOf(game.branch(8), game.moves[8]!, game.moves[7]!)
    expect(facts.offered).toMatchObject({ square: 'd1', type: 'q' })
  })
})

describe('accuracy', () => {
  it('is 100 for perfect moves and falls fast with every slip', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0)
    expect(moveAccuracy(0.1)).toBeGreaterThan(55)
    expect(moveAccuracy(0.1)).toBeLessThan(70)
    expect(moveAccuracy(1)).toBeLessThan(5)
  })

  it('is worked out for each side, and shows a disaster', () => {
    const moves = [{ color: 'w' as const }, { color: 'b' as const }, { color: 'w' as const }]
    const judged = [at(20), at(20), at(20), at(-600)]
    expect(accuracyOf(judged, moves, 'b')).toBeCloseTo(100, 0)
    expect(accuracyOf(judged, moves, 'w')).toBeLessThan(60)
    expect(accuracyOf([null, null], moves, 'w')).toBeNull()
  })
})

describe('mistakes from your own games', () => {
  const game = (human: 'w' | 'b', pgn = '1. e4 e5 2. Qh5 Ke7 *'): SavedGame => ({
    id: 'own', mode: 'computer', createdAt: 1, updatedAt: 1, pgn, ply: 4, players: { w: 'A', b: 'B' }, control: null, clock: null, clockHistory: [], outcome: null, human,
    review: [at(20, 'e2e4'), at(20, 'e7e5'), at(20, 'g1f3'), at(-60, 'b8c6'), at(null, null, 1)],
  })
  it('are found for the side you played', () => {
    expect(ownMistakes([game('b')]).map(({ ply }) => ply)).toEqual([4])
    // Losing a little is no mistake.
    expect(ownMistakes([game('w')])).toEqual([])
    expect(ownMistakes([{ ...game('b'), review: [] }])).toEqual([])
  })
  it('know who moves first in a set position', () => {
    const set = game('w', '[FEN "4k3/8/8/8/8/8/8/4K2R b - - 0 1"]\n\n1... Kd7 *')
    const review = [...set.review!.slice(0, 4), at(-900)]
    // Black began, so the fourth half-move is White's.
    expect(ownMistakes([{ ...set, review }]).map(({ ply }) => ply)).toEqual([4])
    expect(ownMistakes([{ ...set, human: 'b', review }])).toEqual([])
  })
})
