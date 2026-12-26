import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Game, PuzzleRun, turnFromFen } from '../../src/core/index.ts'
import type { Puzzle } from '../../src/core/index.ts'
import { CHOICES, choose, filesNear } from '../../src/puzzles/library.ts'
import type { PuzzleIndex } from '../../src/puzzles/library.ts'
import { currentStreak } from '../../src/puzzles/puzzle-store.ts'
import { THEMES, explain } from '../../src/puzzles/themes.ts'

type Row = [string, string, string, number, number[]]
const read = <T>(name: string): T => JSON.parse(readFileSync(`public/puzzle-files/${name}`, 'utf8')) as T
const index = read<PuzzleIndex>('index.json')
const load = (name: string): Puzzle[] =>
  read<Row[]>(name).map(([id, fen, moves, rating, themes]) => ({
    id,
    fen,
    moves: moves.split(' '),
    rating,
    themes: themes.map((theme) => index.themes[theme] as string),
  }))
const everything = () => [...index.files.map((file) => file.file), 'daily.json'].flatMap(load)

describe('the puzzle pack', () => {
  it('holds about 20,000 puzzles in files of 500, spread evenly from 400 to 2800', () => {
    expect(index.total).toBeGreaterThanOrEqual(19_500)
    expect(index.files.every((file) => file.count === 500)).toBe(true)
    const bands = new Map<number, number>()
    for (const file of index.files) for (const puzzle of load(file.file)) {
      expect(puzzle.rating).toBeGreaterThanOrEqual(400)
      expect(puzzle.rating).toBeLessThan(2800)
      const band = Math.floor(puzzle.rating / 100)
      bands.set(band, (bands.get(band) ?? 0) + 1)
    }
    expect(bands.size).toBe(24)
    expect(Math.min(...bands.values())).toBeGreaterThan(750)
    expect(Math.max(...bands.values())).toBeLessThan(900)
  })

  it('has no puzzle twice, and keeps the daily ones apart', () => {
    const ids = everything().map((puzzle) => puzzle.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has plenty of every theme a player can choose, and explains every tag it uses', () => {
    for (const theme of CHOICES) {
      const total = index.files.reduce((sum, file) => sum + (file.themes[theme] ?? 0), 0)
      expect(total, theme).toBeGreaterThan(1500)
    }
    for (const theme of index.themes) expect(THEMES[theme], theme).toBeDefined()
  })

  it('every puzzle plays through to the end, from the solving side, with the setup move first', () => {
    for (const puzzle of everything()) {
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
    for (const puzzle of everything().filter((entry) => entry.themes.some((theme) => theme.startsWith('mateIn')))) {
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
  expect(existsSync('public/puzzle-files/index.json')).toBe(true)
})
