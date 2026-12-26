import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Game } from '../../src/core/index.ts'
import type { Color, OpeningBook, Outcome } from '../../src/core/index.ts'
import { mergeLearn } from '../../src/learn/learn-store.ts'
import { digestOf } from '../../src/progress/digest.ts'
import { gameStats, winShare } from '../../src/progress/game-stats.ts'
import { activeDays, goalsFor, mergeDays } from '../../src/progress/today.ts'
import { TROPHIES, progressTo } from '../../src/progress/trophies.ts'
import type { TrophyState } from '../../src/progress/trophies.ts'
import { cleanPuzzleStats } from '../../src/puzzles/puzzle-store.ts'
import type { SavedGame } from '../../src/state/archive.ts'

const book = JSON.parse(readFileSync('public/openings.json', 'utf8')) as OpeningBook

let at = 1_700_000_000_000
const saved = (moves: string, human: Color, winner: Color | null, reason: Outcome['reason'] = 'checkmate', more: Partial<SavedGame> = {}): SavedGame => {
  const game = Game.fromPgn(moves)
  at += 1000
  const outcome = { winner, reason }
  const plain: SavedGame = {
    id: `g${at}`, mode: 'computer', createdAt: at, updatedAt: at, pgn: game.toPgn({ outcome }), ply: game.ply, players: { w: 'A', b: 'B' },
    control: null, clock: null, clockHistory: [], outcome, human, level: 2, ...more,
  }
  return { ...plain, digest: digestOf(plain, book) }
}

const SCHOLAR = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#'
const FOOL = '1. f3 e5 2. g4 Qh4#'
const OPERA =
  '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#'

describe('what a game leaves behind', () => {
  it('knows the opening and the special things in it', () => {
    expect(saved(SCHOLAR, 'w', 'w').digest).toEqual({ v: 1, opening: "Bishop's Opening", feats: ['quick-win'] })
    // Morphy castled long, gave up his queen and mated on the back row.
    expect(new Set(saved(OPERA, 'w', 'w').digest?.feats)).toEqual(new Set(['quick-win', 'long-castle', 'comeback', 'back-row-mate']))
    expect(saved(OPERA, 'b', 'w').digest?.feats).toEqual([])
  })

  it('recognizes mates by knights and pawns, en passant and small promotions', () => {
    const from = (fen: string, move: string) => {
      const game = new Game(fen)
      game.play(move)
      const outcome = game.outcome() ?? { winner: 'w' as const, reason: 'resignation' as const }
      const plain: SavedGame = { id: 'x', mode: 'computer', createdAt: 1, updatedAt: 1, pgn: game.toPgn({ outcome }), ply: 1, players: { w: '', b: '' }, control: null, clock: null, clockHistory: [], outcome, human: 'w' }
      return digestOf(plain, null).feats
    }
    expect(from('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', 'Nf7#')).toContain('knight-mate')
    expect(from('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6')).toContain('en-passant')
    expect(from('8/3q1P1k/8/8/8/8/8/6K1 w - - 0 1', 'f8=N+')).toContain('small-promotion')
    expect(from('7k/5K2/6P1/7P/8/8/8/8 w - - 0 1', 'g7+')).not.toContain('pawn-mate')
    expect(from('7k/7p/5K1P/6P1/8/8/8/6R1 w - - 0 1', 'g6')).not.toContain('pawn-mate')
    expect(from('6bk/7p/5PPK/8/8/8/8/8 w - - 0 1', 'g7#')).toContain('pawn-mate')
  })

  it('leaves out practice, imports and games between two people', () => {
    const games = [
      saved(SCHOLAR, 'w', 'w'),
      saved(SCHOLAR, 'w', 'w', 'checkmate', { practice: true }),
      saved(SCHOLAR, 'w', 'w', 'checkmate', { mode: 'import' }),
      saved(FOOL, 'b', 'b', 'checkmate', { mode: 'local' }),
      saved(FOOL, 'w', null, 'aborted', { mode: 'online' }),
    ]
    expect(gameStats(games).played).toBe(1)
    expect(games[1]?.digest?.feats).toEqual([])
  })
})

describe('statistics', () => {
  it('add up', () => {
    const games = [
      saved(SCHOLAR, 'w', 'w'),
      saved(FOOL, 'b', 'b'),
      saved(OPERA, 'w', 'w', 'checkmate', { summary: { accuracy: { w: 96.6, b: 80 }, brilliant: { w: 2, b: 0 } } }),
      saved('1. d4 d5 2. c4 e6', 'w', 'b', 'resignation'),
      saved('1. e4 c5 2. Nf3 d6', 'b', null, 'agreement'),
    ]
    const stats = gameStats(games.reverse())
    expect(stats).toMatchObject({ played: 5, win: 3, draw: 1, loss: 1, bestRun: 3, run: 0, brilliant: 2, sharp: 1, computer: 5, online: 0 })
    expect(stats.white).toEqual({ win: 2, draw: 0, loss: 1 })
    expect(stats.black).toEqual({ win: 1, draw: 1, loss: 0 })
    expect(stats.accuracy.map((point) => point.rating)).toEqual([97])
    expect(stats.endings[0]).toEqual({ reason: 'checkmate', win: 3, draw: 0, loss: 0 })
    expect(stats.openings.w.map((row) => row.name).sort()).toEqual(["Bishop's Opening", 'Philidor Defense', "Queen's Gambit Declined"])
    expect(stats.openings.b.map((row) => row.name)).toContain('Sicilian Defense')
    expect(winShare(stats)).toBeCloseTo(0.7)
    // Own moves only: 4, 2, 17, 2 and 2.
    expect(stats.moves).toBe(27)
  })
})

describe('trophies', () => {
  const state = (changes: Partial<TrophyState> = {}): TrophyState => ({
    puzzles: cleanPuzzleStats(null),
    totals: null,
    levels: {},
    learn: { lessons: {}, lines: {}, endings: {}, squares: { w: 0, b: 0 } },
    games: gameStats([]),
    ...changes,
  })

  it('are all still to be won at the start', () => {
    expect(new Set(TROPHIES.map((trophy) => trophy.id)).size).toBe(TROPHIES.length)
    for (const trophy of TROPHIES) {
      const progress = progressTo(trophy, state())
      expect(progress, trophy.id).toMatchObject({ step: 0, tier: 'none', share: 0 })
      expect([...trophy.goals]).toEqual([...trophy.goals].sort((a, b) => a - b))
      for (const goal of trophy.goals) expect(trophy.text(goal).length).toBeGreaterThan(8)
    }
  })

  it('go up in steps and never down', () => {
    const winner = TROPHIES.find((trophy) => trophy.id === 'winner')!
    const wins = (count: number) => state({ games: { ...gameStats([]), win: count } })
    expect(progressTo(winner, wins(1))).toMatchObject({ step: 1, tier: 'bronze', next: 'silver', goal: 10 })
    expect(progressTo(winner, wins(60))).toMatchObject({ step: 3, tier: 'gold', next: 'crystal', goal: 200 })
    expect(progressTo(winner, wins(200))).toMatchObject({ step: 4, tier: 'crystal', next: null, share: 1 })
    expect(progressTo(winner, wins(0), 3)).toMatchObject({ step: 3, tier: 'gold' })
  })

  it('read every part of the app', () => {
    const value = (id: string, from: TrophyState) => TROPHIES.find((trophy) => trophy.id === id)!.value(from)
    expect(value('crowns', state({ levels: { 1: { win: 2, draw: 0, loss: 0 }, 2: { win: 0, draw: 1, loss: 4 }, 5: { win: 1, draw: 0, loss: 0 } } }))).toBe(2)
    expect(value('finisher', state({ learn: { lessons: {}, lines: {}, endings: { queen: { won: 1, tried: 2, best: 9 }, rook: { won: 0, tried: 1, best: 0 } }, squares: { w: 0, b: 0 } } }))).toBe(1)
    // A rating that was never earned in a rated puzzle doesn't count.
    expect(value('climber', state({ puzzles: { ...cleanPuzzleStats(null), rating: 1900 } }))).toBe(0)
    expect(value('climber', state({ puzzles: { ...cleanPuzzleStats(null), rated: 3, rating: 1400, history: [{ at: 1, rating: 1550 }] } }))).toBe(1550)
  })
})

describe('goals of the day', () => {
  const puzzles = cleanPuzzleStats({ days: { 100: [5, 6], 99: [1, 1], 97: [2, 2] }, dailyDone: [99, 100] })
  it('are ticked off by what really happened', () => {
    expect(goalsFor(puzzles, {}, 100).map((goal) => goal.done)).toEqual([true, false, true])
    expect(goalsFor(puzzles, { 100: { games: 1, lessons: 0 } }, 100).map((goal) => goal.done)).toEqual([true, true, true])
    expect(goalsFor(puzzles, {}, 99)[2]).toMatchObject({ done: false, count: '1 of 5' })
    expect(goalsFor(puzzles, { 99: { games: 0, lessons: 1 } }, 99)[2]?.done).toBe(true)
  })

  it('count the days in a row', () => {
    expect(activeDays(puzzles, {}, 100)).toBe(2)
    expect(activeDays(puzzles, { 98: { games: 1, lessons: 0 } }, 100)).toBe(4)
    // The day isn't over yet, so the row still stands.
    expect(activeDays(puzzles, {}, 101)).toBe(2)
    expect(activeDays(puzzles, {}, 102)).toBe(0)
  })
})

describe('two devices of one account', () => {
  it('keep the better of both', () => {
    const a = { lessons: { rook: 1 }, lines: {}, endings: { queen: { won: 1, tried: 1, best: 20 } }, squares: { w: 5, b: 9 } }
    const b = { lessons: { rook: 3, king: 2 }, lines: { 'x/y': 2 }, endings: { queen: { won: 2, tried: 4, best: 12 }, rook: { won: 0, tried: 1, best: 0 } }, squares: { w: 8, b: 0 } }
    expect(mergeLearn(a, b)).toEqual({
      lessons: { rook: 3, king: 2 },
      lines: { 'x/y': 2 },
      endings: { queen: { won: 2, tried: 4, best: 12 }, rook: { won: 0, tried: 1, best: 0 } },
      squares: { w: 8, b: 9 },
    })
    expect(mergeDays({ 5: { games: 1, lessons: 0 } }, { 5: { games: 0, lessons: 2 }, 6: { games: 3, lessons: 0 } })).toEqual({ 5: { games: 1, lessons: 2 }, 6: { games: 3, lessons: 0 } })
  })
})
