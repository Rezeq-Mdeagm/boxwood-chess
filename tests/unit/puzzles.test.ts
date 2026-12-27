import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Game, PuzzleRun, positionKey, turnFromFen } from '../../src/core/index.ts'
import type { OpeningBook, Puzzle } from '../../src/core/index.ts'
import { CATEGORIES, GROUPS, medalOnce, medalSteps, progressOf } from '../../src/puzzles/categories.ts'
import { PACK, choose, countKinds, dailyPlace, filesNear } from '../../src/puzzles/library.ts'
import type { PuzzleIndex } from '../../src/puzzles/library.ts'
import {
  cleanPuzzleStats,
  currentStreak,
  finishRush,
  finishStreak,
  recordPuzzle,
  setPuzzleStats,
  solveDaily,
  successRate,
  usePuzzles,
  weakestCategory,
} from '../../src/puzzles/puzzle-store.ts'
import { PLAYED_FROM, THEMES, explain, openingOf } from '../../src/puzzles/themes.ts'
import { mergePuzzles } from '../../src/online/sync.ts'
import { cornerOf } from '../../src/ui/CornerBoard.tsx'

type Row = [string, string, string, number, number[]]
const read = <T>(name: string): T => JSON.parse(readFileSync(`public/puzzle-files/${PACK}/${name}`, 'utf8')) as T
const index = read<PuzzleIndex>('index.json')
const load = (name: string): Puzzle[] =>
  read<Row[]>(name).map(([id, fen, moves, rating, themes]) => ({
    id,
    fen,
    moves: moves.split(' '),
    rating,
    themes: themes.map((theme) => index.themes[theme] as string),
  }))
const files = new Map(index.files.map((file) => [file.file, load(file.file)]))
const pack = [...files.values()].flat()
const daily = load('daily.json')
/** Playing through every puzzle takes minutes, and the script that builds the pack has done it. A part of each file will do. */
const some = [...pack.filter((_, position) => position % 9 === 0), ...daily.filter((_, position) => position % 5 === 0)]

describe('the puzzle pack', () => {
  it('holds more than 130,000 puzzles in files of 500, with plenty at every level', () => {
    expect(index.total).toBeGreaterThan(130_000)
    expect(pack).toHaveLength(index.total)
    expect(daily).toHaveLength(index.daily)
    expect([...files.values()].every((puzzles) => puzzles.length === 500)).toBe(true)
    const bands = new Map<number, number>()
    for (const puzzle of pack) bands.set(Math.floor(puzzle.rating / 100), (bands.get(Math.floor(puzzle.rating / 100)) ?? 0) + 1)
    expect([...bands.keys()].sort((a, b) => a - b)).toEqual(Array.from({ length: 26 }, (_, position) => position + 4))
    expect(Math.min(...bands.values())).toBeGreaterThan(1400)
    for (const { from, to, file } of index.files) {
      const ratings = (files.get(file) as Puzzle[]).map((puzzle) => puzzle.rating)
      expect([Math.min(...ratings), Math.max(...ratings)]).toEqual([from, to])
    }
  })

  it('has no puzzle twice, and keeps the daily ones apart', () => {
    const ids = [...pack, ...daily].map((puzzle) => puzzle.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has more than a thousand puzzles in every category, counts them right, and has words for every tag', () => {
    const totals = countKinds(index)
    expect(new Set(CATEGORIES.map((category) => category.id)).size).toBe(CATEGORIES.length)
    const counted = new Map<string, number>()
    const levels = new Map<string, Set<number>>()
    for (const { themes, rating } of pack) {
      for (const theme of themes) {
        counted.set(theme, (counted.get(theme) ?? 0) + 1)
        levels.set(theme, (levels.get(theme) ?? new Set()).add(Math.floor(rating / 200)))
      }
    }
    for (const { id } of CATEGORIES) {
      expect(totals[id], id).toBeGreaterThan(1000)
      expect(totals[id], id).toBe(counted.get(id))
      // Not all of them for beginners, or all for experts.
      expect(levels.get(id)?.size, id).toBeGreaterThanOrEqual(6)
    }
    for (const theme of index.themes) expect(THEMES[theme] ?? PLAYED_FROM[theme], theme).toBeDefined()
  })

  it('stays varied at every level, with no more mates than other puzzles', () => {
    for (const puzzles of files.values()) expect(puzzles.filter((puzzle) => puzzle.themes.some((theme) => theme.startsWith('mateIn'))).length).toBeLessThan(290)
  })

  it('leaves past daily puzzles where they were when the list grows', () => {
    const before = JSON.parse(readFileSync('public/puzzle-files/daily.json', 'utf8')) as Row[]
    for (const day of [20_500, 20_813, 20_814, 20_999]) expect(daily[dailyPlace(day, daily.length)]?.id).toBe(before[day % before.length]?.[0])
    expect(dailyPlace(21_000, 1500)).toBe(500)
    expect(dailyPlace(22_000, 1500)).toBe(0)
    expect(dailyPlace(20_499, 1500)).toBe(1499)
  })

  it('every puzzle plays through to the end, from the solving side, with the setup move first', () => {
    for (const puzzle of some) {
      const run = new PuzzleRun(puzzle)
      // The side to move in the file is the opponent. The player gets the other one.
      expect(run.solver, puzzle.id).not.toBe(turnFromFen(puzzle.fen))
      expect(run.game.turn, puzzle.id).toBe(run.solver)
      let guard = 0
      while (!run.solved && guard < 60) {
        guard += 1
        const move = run.expected
        expect(move, puzzle.id).not.toBeNull()
        expect(run.attempt(move!), puzzle.id).toMatch(/right|solved/)
        if (!run.solved) expect(run.reply(), puzzle.id).not.toBeNull()
      }
      expect(run.solved, puzzle.id).toBe(true)
    }
  }, 300_000)

  it('accepts every checkmating move, even when the file lists another one', () => {
    let others = 0
    for (const puzzle of some.filter((entry) => entry.themes.some((theme) => theme.startsWith('mateIn')))) {
      // Go to the last move of the puzzle, then try every mate in that position.
      const last = puzzle.moves.length - 1
      const before = Game.fromUci(puzzle.moves.slice(0, last), puzzle.fen)
      const mates = before.legalMoves().filter((move) => move.mate)
      for (const mate of mates.filter((move) => move.uci !== puzzle.moves[last])) {
        const run = new PuzzleRun(puzzle)
        while (run.game.ply < last) {
          run.attempt(run.expected!)
          run.reply()
        }
        expect(run.attempt(mate), `${puzzle.id} ${mate.san}`).toBe('solved')
        others += 1
      }
    }
    // The pack really does contain such cases, so this test means something.
    expect(others).toBeGreaterThan(50)
  }, 300_000)
})

describe('solving', () => {
  const puzzle: Puzzle = {
    id: 'test',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 5 4',
    moves: ['a7a6', 'h5f7'],
    rating: 600,
    themes: ['mateIn1', 'attackingF2F7'],
  }

  it('refuses wrong moves without changing the position', () => {
    const run = new PuzzleRun(puzzle)
    const { fen } = run.game
    expect(run.attempt({ from: 'h5', to: 'e5' })).toBe('wrong')
    expect(run.attempt({ from: 'h5', to: 'h1' })).toBe('illegal')
    expect(run.game.fen).toBe(fen)
    expect(run.attempt({ from: 'h5', to: 'f7' })).toBe('solved')
    expect(run.expected).toBeNull()
    expect(run.attempt({ from: 'e1', to: 'e2' })).toBe('illegal')
  })

  it('asks for the exact promotion piece', () => {
    const run = new PuzzleRun({
      id: 'promote',
      fen: '6k1/P4ppp/8/8/8/8/5PPP/6K1 b - - 0 1',
      moves: ['h7h6', 'a7a8q', 'g8h7', 'a8e4'],
      rating: 700,
      themes: ['promotion'],
    })
    expect(run.attempt({ from: 'a7', to: 'a8', promotion: 'n' })).toBe('wrong')
    expect(run.attempt({ from: 'a7', to: 'a8', promotion: 'q' })).toBe('right')
    expect(run.waitingForReply).toBe(true)
    expect(run.reply()?.san).toBe('Kh7')
  })

  it('explains the idea before the setting', () => {
    expect(explain(['endgame', 'fork', 'advantage']).map((idea) => idea.name)).toEqual(['Fork', 'Endgame', 'Gaining the upper hand'])
    expect(explain(['unknownTag'])).toEqual([])
  })
})

describe('choosing puzzles', () => {
  it('stays close to the rating, avoids seen puzzles and respects the theme', () => {
    const file = filesNear(index, 1500)[0]!
    expect(file.from).toBeLessThanOrEqual(1500)
    expect(file.to).toBeGreaterThanOrEqual(1500)
    const puzzles = load(file.file)
    const seen = new Set<string>()
    for (let round = 0; round < 40; round += 1) {
      const puzzle = choose(puzzles, 1500, seen)!
      expect(Math.abs(puzzle.rating - 1500)).toBeLessThan(80)
      expect(seen.has(puzzle.id)).toBe(false)
      seen.add(puzzle.id)
    }
    expect(choose(puzzles, 1500, new Set(), 'skewer')?.themes).toContain('skewer')
    expect(choose(puzzles, 1500, new Set(puzzles.map((puzzle) => puzzle.id)))).toBeNull()
    expect(filesNear(index, 9999)[0]).toBe(index.files.at(-1))
  })

  it('counts a streak by days and drops it after a missed day', () => {
    expect(currentStreak({ dailyDay: 100, streak: 4 }, 100)).toBe(4)
    expect(currentStreak({ dailyDay: 100, streak: 4 }, 101)).toBe(4)
    expect(currentStreak({ dailyDay: 100, streak: 4 }, 102)).toBe(0)
    expect(currentStreak({ dailyDay: null, streak: 0 }, 5)).toBe(0)
  })
})

it('ships the pack with the app', () => {
  expect(existsSync(`public/puzzle-files/${PACK}/index.json`)).toBe(true)
})

describe('keeping track of every category', () => {
  const puzzle = (id: string, themes: string[]): Puzzle => ({ id, fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', moves: ['e1e2', 'e8e7'], rating: 1200, themes })
  const reset = () => setPuzzleStats(cleanPuzzleStats(null))

  it('counts the first try in every category of a puzzle, and in the day', () => {
    reset()
    recordPuzzle(puzzle('a', ['fork', 'crushing', 'endgame']), true, { today: 100 })
    recordPuzzle(puzzle('b', ['fork']), false, { today: 100 })
    recordPuzzle(puzzle('c', ['fork']), true, { today: 101 })
    const { categories, days, solved, failed } = usePuzzles.getState()
    expect(categories['fork']).toEqual({ won: 2, tried: 3, run: 1, best: 1, medal: 0 })
    expect(categories['endgame']).toMatchObject({ won: 1, tried: 1 })
    // Tags that aren't categories, such as "crushing", leave no trace.
    expect(categories['crushing']).toBeUndefined()
    expect(days).toEqual({ 100: [1, 2], 101: [1, 1] })
    expect([solved, failed]).toEqual([2, 1])
    expect(successRate(categories['fork'] as { won: number; tried: number })).toBeCloseTo(2 / 3)
  })

  it('keeps mistakes until they are solved, without counting them twice', () => {
    reset()
    recordPuzzle(puzzle('a', ['pin']), false)
    recordPuzzle(puzzle('b', ['pin']), false)
    expect(usePuzzles.getState().mistakes.map((entry) => entry.id)).toEqual(['a', 'b'])
    recordPuzzle(puzzle('a', ['pin']), false, { again: true })
    expect(usePuzzles.getState().mistakes.map((entry) => entry.id)).toEqual(['b', 'a'])
    recordPuzzle(puzzle('b', ['pin']), true, { again: true })
    expect(usePuzzles.getState().mistakes.map((entry) => entry.id)).toEqual(['a'])
    expect(usePuzzles.getState().categories['pin']).toMatchObject({ won: 0, tried: 2 })
  })

  it('suggests the category that is going worst, once there is enough to go on', () => {
    const record = (won: number, tried: number) => ({ won, tried, run: 0, best: 0, medal: 0 })
    expect(weakestCategory({ categories: { fork: record(0, 4), pin: record(9, 10) } })).toBeNull()
    expect(weakestCategory({ categories: { fork: record(3, 6), pin: record(2, 8), skewer: record(9, 10) } })).toBe('pin')
  })

  it('gives medals in order, and asks less of small categories', () => {
    expect(medalSteps(3000)).toEqual([5, 20, 50, 120])
    for (const total of [9, 10, 26, 33, 57, 70, 101]) {
      const steps = medalSteps(total)
      expect(steps.every((step, index) => index === 0 || step > (steps[index - 1] as number)), `${total}`).toBe(true)
      expect(steps.at(-1)).toBeLessThanOrEqual(total)
    }
    expect(progressOf(0, 3000)).toEqual({ tier: 'none', medal: 0, next: 'bronze', goal: 5, share: 0 })
    expect(progressOf(5, 3000)).toEqual({ tier: 'bronze', medal: 1, next: 'silver', goal: 20, share: 0 })
    expect(progressOf(35, 3000)).toMatchObject({ tier: 'silver', next: 'gold', share: 0.5 })
    expect(progressOf(400, 3000)).toMatchObject({ tier: 'crystal', next: null, share: 1 })
  })

  it('never takes a medal back, although a bigger pack asks for more', () => {
    reset()
    // Gold for seven of nine, in the first pack.
    expect(medalOnce('zugzwang', 7)).toBe(3)
    const saved = cleanPuzzleStats({ categories: { zugzwang: { won: 7, tried: 9, run: 0, best: 4 }, fork: { won: 7, tried: 9, run: 0, best: 4 } } })
    expect([saved.categories['zugzwang']?.medal, saved.categories['fork']?.medal]).toEqual([3, 1])
    expect(progressOf(7, 3128, 3)).toMatchObject({ tier: 'gold', next: 'crystal', goal: 120, share: 0 })
    // Another device with fewer solves doesn't take it away either.
    const other = cleanPuzzleStats({ categories: { zugzwang: { won: 8, tried: 30, run: 0, best: 2, medal: 1 } } })
    expect(mergePuzzles(saved, other).categories['zugzwang']).toEqual({ won: 8, tried: 30, run: 0, best: 4, medal: 3 })
    // A new one is announced once.
    setPuzzleStats(cleanPuzzleStats({ categories: { fork: { won: 4, tried: 4, run: 4, best: 4 } } }))
    expect(usePuzzles.getState().categories['fork']?.medal).toBe(0)
  })

  it('fills in earlier days without touching the streak', () => {
    reset()
    solveDaily(50, 50)
    solveDaily(51, 51)
    solveDaily(40, 51)
    expect(usePuzzles.getState()).toMatchObject({ dailyDay: 51, streak: 2, dailyDone: [40, 50, 51] })
    solveDaily(51, 51)
    expect(usePuzzles.getState().streak).toBe(2)
  })

  it('keeps separate bests for short, long and endless runs', () => {
    reset()
    expect(finishRush(12)).toBe(true)
    expect(finishRush(20, 5)).toBe(true)
    expect(finishRush(11)).toBe(false)
    expect(finishStreak(7)).toBe(true)
    expect(usePuzzles.getState()).toMatchObject({ rushBest: 12, rushLongBest: 20, streakBest: 7 })
  })

  it('reads old and damaged records without losing what is good', () => {
    const clean = cleanPuzzleStats({
      rating: 1400,
      solved: 9,
      categories: { fork: { won: 3, tried: 4, run: 1, best: 2 }, nonsense: { won: 1, tried: 1, run: 1, best: 1 }, pin: { won: 'x' }, skewer: null },
      mistakes: [{ id: 'a' }, { ...puzzle('b', ['fork']), at: 5 }, null],
      days: { 100: [1, 2], 101: 'no', 102: [1] },
      dailyDone: [1, 'x', 2],
      push: 'sideways',
    })
    expect(clean).toMatchObject({ rating: 1400, solved: 9, categories: { fork: { won: 3 } }, days: { 100: [1, 2] }, dailyDone: [1, 2], push: 'level' })
    expect(Object.keys(clean.categories)).toEqual(['fork'])
    expect(clean.mistakes.map((entry) => entry.id)).toEqual(['b'])
    expect(cleanPuzzleStats(null)).toMatchObject({ rating: 1200, categories: {}, mistakes: [] })
  })
})

describe('the pictures of the categories', () => {
  it('shows a real checkmate for every named mate', () => {
    const pictures = CATEGORIES.flatMap(({ id, mate }) => (mate ? [[id, mate] as const] : []))
    expect(pictures).toHaveLength(GROUPS.find((group) => group.id === 'patterns')?.items.length ?? 0)
    for (const [id, pieces] of pictures) {
      const { placed, size, left, top } = cornerOf(pieces)
      expect(size, id).toBeLessThanOrEqual(4)
      const board = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ''))
      for (const { piece, x, y } of placed) {
        expect(x >= left && x < left + size && y <= top && y > top - size, id).toBe(true)
        const [color, kind = ''] = piece
        ;(board[7 - y] as string[])[x] = color === 'w' ? kind.toUpperCase() : kind
      }
      // The white king isn't in most of the pictures. Here it stands far away.
      if (!pieces.includes('K')) (board[7] as string[])[0] = 'K'
      const fen = `${board.map((row) => row.map((square) => square || '1').join('').replace(/1+/g, (gap) => String(gap.length))).join('/')} b - - 0 1`
      expect(Game.fromFen(fen).outcome()?.reason, `${id} ${fen}`).toBe('checkmate')
    }
  })

  it('shows every opening after its first moves, under its own name', () => {
    const book = JSON.parse(readFileSync('public/openings.json', 'utf8')) as OpeningBook
    const items = CATEGORIES.flatMap(({ id, opening }) => (opening ? [[id, opening.fen] as const] : []))
    expect(items.map(([id]) => id).sort()).toEqual(Object.keys(PLAYED_FROM).sort())
    for (const [id, fen] of items) {
      // The name doesn't depend on whose move it is in the list, so both are tried.
      const names = ['w', 'b'].flatMap((turn) => {
        const entry = book[positionKey(`${fen} ${turn} KQkq - 0 1`)]
        return entry ? [entry[1]] : []
      })
      const name = (PLAYED_FROM[id] as string).replace('Four Knights Game', 'Four Knights').replace("Petrov's Defense", 'Petrov|Russian Game').replace('London System', 'London')
      expect(names.some((entry) => new RegExp(name).test(entry)), `${id}: ${names.join(', ')}`).toBe(true)
    }
    expect(openingOf(['pin', 'sicilian'])).toBe('Sicilian Defense')
    expect(openingOf(['pin'])).toBeNull()
  })
})
