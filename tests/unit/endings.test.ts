import { describe, expect, it } from 'vitest'
import { Game } from '../../src/core/index.ts'
import { ENDINGS, setUpEnding } from '../../src/learn/endings.ts'
import { cleanLearn, starsFor } from '../../src/learn/learn-store.ts'

describe('endings', () => {
  it('start from legal positions with something to play for', () => {
    for (const ending of ENDINGS) {
      for (let round = 0; round < (typeof ending.start === 'string' ? 1 : 40); round += 1) {
        const game = setUpEnding(ending)
        expect(() => Game.fromFen(game.fen), ending.id).not.toThrow()
        expect(game.outcome(), `${ending.id} ${game.fen}`).toBeNull()
        expect(game.legalMoves().length).toBeGreaterThan(0)
      }
    }
  })

  it('deal the two bishops onto different colors', () => {
    const bishops = ENDINGS.find((ending) => ending.id === 'two-bishops')!
    for (let round = 0; round < 30; round += 1) {
      const squares = [...setUpEnding(bishops).board()].filter(([, piece]) => piece.type === 'b').map(([square]) => ('abcdefgh'.indexOf(square[0]!) + Number(square[1])) % 2)
      expect(new Set(squares).size).toBe(2)
    }
  })
})

describe('what is kept about learning', () => {
  it('survives damaged saves', () => {
    expect(cleanLearn(null)).toEqual({ lessons: {}, lines: {}, endings: {}, squares: { w: 0, b: 0 } })
    expect(cleanLearn({ lessons: { rook: 9, king: 'x' }, endings: { queen: 4 }, squares: 'no', lines: [1] })).toEqual({
      lessons: { rook: 3, king: 0 },
      lines: {},
      endings: { queen: { won: 0, tried: 0, best: 0 } },
      squares: { w: 0, b: 0 },
    })
  })

  it('gives stars for clean work', () => {
    expect([0, 1, 2, 3, 9].map(starsFor)).toEqual([3, 2, 2, 1, 1])
  })
})
