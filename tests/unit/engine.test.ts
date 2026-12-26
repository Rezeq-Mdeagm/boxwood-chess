import { afterAll, describe, expect, it } from 'vitest'
import { Game } from '../../src/core/index.ts'
import { Engine } from '../../src/engine/engine.ts'
import type { EnginePort } from '../../src/engine/engine.ts'
import { LEVELS, boundedScore, findLevel, goCommand, pickByScore } from '../../src/engine/levels.ts'
import { chooseMove, findHint } from '../../src/engine/think.ts'
import { LineCollector, parseBestMove, parseInfo } from '../../src/engine/uci.ts'
import type { EngineLine } from '../../src/engine/uci.ts'
import { nodeEngine } from './node-engine.ts'

const line = (move: string, cp: number | null, mate: number | null = null, rank = 1, depth = 1): EngineLine => ({
  depth,
  rank,
  cp,
  mate,
  moves: [move],
})

const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}

describe('level settings', () => {
  it('match the tested table', () => {
    expect(LEVELS.map((level) => [level.id, level.depth, level.cap, level.elo, level.spread, level.randomShare])).toEqual([
      [1, 1, 100, null, 220, 0.2],
      [2, 2, 100, null, 140, 0.1],
      [3, 3, 100, null, 90, 0.05],
      [4, 8, 300, 1320, null, 0],
      [5, 8, 300, 1600, null, 0],
      [6, 10, 300, 1900, null, 0],
      [7, 10, 300, 2300, null, 0],
      [8, null, 700, null, null, 0],
    ])
    expect(goCommand(findLevel(1))).toBe('go depth 1 movetime 100')
    expect(goCommand(findLevel(7))).toBe('go depth 10 movetime 300')
    expect(goCommand(findLevel(8))).toBe('go movetime 700')
  })

  it('limits scores to 1000 and counts a forced mate as the limit', () => {
    expect(boundedScore(line('a', 5000))).toBe(1000)
    expect(boundedScore(line('a', -5000))).toBe(-1000)
    expect(boundedScore(line('a', null, 3))).toBe(1000)
    expect(boundedScore(line('a', null, -2))).toBe(-1000)
    expect(boundedScore(line('a', 40))).toBe(40)
  })

  it('weights moves by exp(-(best - score) / spread)', () => {
    const lines = [line('best', 100), line('close', 10, null, 2), line('bad', -340, null, 3)]
    const random = seeded(11)
    const counts: Record<string, number> = { best: 0, close: 0, bad: 0 }
    const rounds = 40_000
    for (let index = 0; index < rounds; index += 1) {
      const move = pickByScore(lines, 90, random) as string
      counts[move] = (counts[move] ?? 0) + 1
    }
    const weights = [1, Math.exp(-1), Math.exp(-440 / 90)]
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    expect((counts['best'] ?? 0) / rounds).toBeCloseTo((weights[0] as number) / total, 1)
    expect((counts['close'] ?? 0) / rounds).toBeCloseTo((weights[1] as number) / total, 1)
    expect((counts['bad'] ?? 0) / rounds).toBeLessThan(0.02)
    expect(pickByScore([], 90)).toBeNull()
  })
})

describe('reading engine output', () => {
  it('reads scores, mates and best moves, and skips unfinished bounds', () => {
    expect(parseInfo('info depth 8 seldepth 13 multipv 2 score cp -23 nodes 4012 nps 2 hashfull 0 time 15 pv g1f3 b8c6')).toEqual({
      depth: 8,
      rank: 2,
      cp: -23,
      mate: null,
      moves: ['g1f3', 'b8c6'],
    })
    expect(parseInfo('info depth 3 seldepth 2 multipv 1 score mate -2 nodes 60 time 1 pv a1a8')?.mate).toBe(-2)
    expect(parseInfo('info depth 14 seldepth 18 multipv 1 score cp 26 upperbound nodes 38984 time 92 pv g1f3')).toBeNull()
    expect(parseInfo('info depth 0 score cp 0')).toBeNull()
    expect(parseInfo('info string Network replica 1')).toBeNull()
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4')
    expect(parseBestMove('bestmove (none)')).toBeNull()
    expect(parseBestMove('info depth 1')).toBeUndefined()
  })

  it('compares moves at the last depth that covered all of them', () => {
    const collector = new LineCollector()
    for (const [rank, move] of ['a', 'b', 'c'].entries()) collector.add(line(move, 10 - rank, null, rank + 1, 2))
    collector.add(line('b', 900, null, 1, 3))
    expect(collector.result().map((entry) => entry.moves[0])).toEqual(['a', 'b', 'c'])
  })
})

describe('one search at a time', () => {
  const fake = () => {
    const sent: string[] = []
    let port: EnginePort | null = null
    const engine = new Engine(() => {
      port = {
        postMessage: (command) => {
          sent.push(command)
          if (command === 'uci') queueMicrotask(() => port?.onmessage?.({ data: 'uciok' }))
          if (command === 'isready') queueMicrotask(() => port?.onmessage?.({ data: 'readyok' }))
        },
        terminate: () => sent.push('(terminated)'),
        onmessage: null,
        onerror: null,
      }
      return port
    })
    return { engine, sent, say: (text: string) => port?.onmessage?.({ data: text }), fail: () => port?.onerror?.({}) }
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('stops the old search and waits for its bestmove before starting the next', async () => {
    const { engine, sent, say } = fake()
    const first = engine.search({ kind: 'move', moves: ['e2e4'], go: 'go depth 8' })
    await settle()
    const second = engine.search({ kind: 'move', moves: ['d2d4'], go: 'go depth 8' })
    await settle()
    expect(await first).toBeNull()
    expect(sent.at(-1)).toBe('stop')
    expect(sent.filter((command) => command.startsWith('go'))).toHaveLength(1)
    say('bestmove e7e5')
    await settle()
    expect(sent).toContain('position startpos moves d2d4')
    say('info depth 1 seldepth 1 multipv 1 score cp 5 nodes 1 pv d7d5')
    say('bestmove d7d5')
    expect((await second)?.best).toBe('d7d5')
  })

  it('sets every option before every search', async () => {
    const { engine, sent, say } = fake()
    void engine.search({ kind: 'move', moves: [], go: 'go depth 8', elo: 1320 })
    await settle()
    say('bestmove e2e4')
    void engine.search({ kind: 'hint', moves: [], go: 'go movetime 300' })
    await settle()
    const options = sent.filter((command) => command.startsWith('setoption'))
    expect(options).toEqual([
      'setoption name MultiPV value 1',
      'setoption name UCI_LimitStrength value true',
      'setoption name UCI_Elo value 1320',
      'setoption name MultiPV value 1',
      'setoption name UCI_LimitStrength value false',
    ])
  })

  it('lets a move interrupt analysis, but not the other way round', async () => {
    const { engine, sent, say } = fake()
    const analysis = engine.search({ kind: 'analysis', moves: [], go: 'go depth 20' })
    await settle()
    const move = engine.search({ kind: 'move', moves: ['e2e4'], go: 'go depth 1' })
    expect(await analysis).toBeNull()
    say('bestmove a2a3')
    await settle()
    const later = engine.search({ kind: 'analysis', moves: ['e2e4', 'e7e5'], go: 'go depth 12' })
    await settle()
    expect(sent.filter((command) => command === 'stop')).toHaveLength(1)
    say('bestmove e7e5')
    expect((await move)?.best).toBe('e7e5')
    await settle()
    expect(sent.at(-1)).toBe('go depth 12')
    say('bestmove g1f3')
    expect((await later)?.best).toBe('g1f3')
  })

  it('recovers when the engine crashes', async () => {
    const { engine, sent, say, fail } = fake()
    const lost = engine.search({ kind: 'move', moves: [], go: 'go depth 1' })
    await settle()
    fail()
    await expect(lost).rejects.toThrow('stopped working')
    const again = engine.search({ kind: 'move', moves: [], go: 'go depth 1' })
    await settle()
    expect(sent).toContain('(terminated)')
    say('bestmove e2e4')
    expect((await again)?.best).toBe('e2e4')
  })
})

describe('the real engine', () => {
  const { engine, sent } = nodeEngine()
  afterAll(() => engine.close())

  it.each(LEVELS.map((level) => [level.id, level.name] as const))(
    'level %i (%s) finishes a full game against itself without an illegal move',
    async (id) => {
      const random = seeded(100 + id)
      const game = new Game()
      await engine.newGame()
      // Level 8 thinks for longer, so a shorter game is enough to show it works.
      const limit = id === 8 ? 24 : 200
      while (!game.outcome() && game.ply < limit) {
        const move = await chooseMove(engine, game, id, random)
        expect(move).not.toBeNull()
        const played = game.play({
          from: move!.slice(0, 2) as never,
          to: move!.slice(2, 4) as never,
          ...(move![4] ? { promotion: move![4] as never } : {}),
        })
        expect(played, `${move} in ${game.fen}`).not.toBeNull()
      }
      expect(game.ply).toBeGreaterThan(8)
    },
    180_000,
  )

  it('finds a mate in one as a hint, at full strength even after a weak level', async () => {
    const game = new Game('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1')
    await chooseMove(engine, game, 4)
    sent.length = 0
    expect(await findHint(engine, game)).toBe('a1a8')
    expect(sent).toContain('setoption name UCI_LimitStrength value false')
    expect(sent).toContain('go movetime 300')
  })

  it('has no move to give when the game is over', async () => {
    const mated = Game.fromPgn('1. f3 e5 2. g4 Qh4#')
    expect(await findHint(engine, mated)).toBeNull()
  })
})
