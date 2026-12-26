// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mergeLevels, mergePuzzles } from '../../src/online/sync.ts'
import { cleanPuzzleStats } from '../../src/puzzles/puzzle-store.ts'

describe('joining two devices', () => {
  const phone = cleanPuzzleStats({
    rating: 1510, rated: 12, solved: 9, failed: 3, seen: ['a', 'b'], dailyDay: 100, streak: 3, bestStreak: 5, rushBest: 11,
    history: [{ at: 1, rating: 1500 }, { at: 5, rating: 1510 }],
  })
  const laptop = cleanPuzzleStats({
    rating: 1570, rated: 20, solved: 15, failed: 5, seen: ['b', 'c'], dailyDay: 98, streak: 7, bestStreak: 7, rushBest: 8,
    history: [{ at: 1, rating: 1500 }, { at: 9, rating: 1570 }],
  })

  it('keeps the newest puzzle rating, every solved puzzle and the best results', () => {
    for (const merged of [mergePuzzles(phone, laptop), mergePuzzles(laptop, phone)]) {
      expect(merged).toMatchObject({ rating: 1570, rated: 20, dailyDay: 100, streak: 3, bestStreak: 7, rushBest: 11 })
      expect(merged.history.map((entry) => entry.at)).toEqual([1, 5, 9])
      expect([...merged.seen].sort()).toEqual(['a', 'b', 'c'])
    }
  })

  it('changes nothing when both are the same', () => {
    expect(mergePuzzles(phone, phone)).toEqual(phone)
  })

  it('never lowers a count against the computer', () => {
    expect(mergeLevels({ 1: { win: 3, draw: 0, loss: 1 } }, { 1: { win: 2, draw: 1, loss: 1 }, 2: { win: 0, draw: 0, loss: 4 } })).toEqual({
      1: { win: 3, draw: 1, loss: 1 },
      2: { win: 0, draw: 0, loss: 4 },
    })
  })
})
