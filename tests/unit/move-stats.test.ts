// @vitest-environment jsdom
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Game, MOVE_LABELS } from '../../src/core/index.ts'
import type { Judged } from '../../src/core/index.ts'
import type { SavedGame } from '../../src/state/archive.ts'

const saved = (id: string, moves: string, more: Partial<SavedGame> = {}): SavedGame => {
  const game = new Game()
  for (const move of moves.split(' ')) game.play(move)
  const outcome = { winner: 'w' as const, reason: 'resignation' as const }
  return { id, mode: 'computer', createdAt: 1, updatedAt: Date.now(), pgn: game.toPgn({ outcome }), ply: game.ply, players: { w: 'You', b: 'Level 1' }, control: null, clock: null, clockHistory: [], outcome, human: 'w', level: 1, ...more }
}
const even = (best: string): Judged => ({ score: { cp: 20, mate: null }, best, second: { cp: 10, mate: null } })

/** The engine finds every position even, and always likes e2e4 best. */
const answers: string[] = []
vi.mock('../../src/review/judge.ts', () => ({
  judgeEnd: () => null,
  judge: async (_game: unknown, ply: number, kind: string) => {
    answers.push(`${kind} ${ply}`)
    return answers.length % 5 === 0 ? null : even('e2e4')
  },
}))
vi.mock('../../src/ui/use-opening.ts', () => ({ loadBook: async () => null }))
vi.mock('../../src/progress/notice.ts', () => ({ noticeProgress: () => {} }))

beforeEach(() => {
  vi.resetModules()
  answers.length = 0
  localStorage.clear()
  vi.stubGlobal('indexedDB', new IDBFactory())
  history.replaceState(null, '', '/profile')
})
afterEach(() => vi.unstubAllGlobals())

const until = async (check: () => boolean | Promise<boolean>) => {
  for (let wait = 0; wait < 200; wait += 1) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('It never happened')
}

describe('counting every kind of move', () => {
  it('sorts the moves of each side by how good they were', async () => {
    const { summarize } = await import('../../src/review/summary.ts')
    const game = new Game()
    for (const move of ['e4', 'e5', 'Nf3', 'f6']) game.play(move)
    const score = (cp: number, best: string): Judged => ({ score: { cp, mate: null }, best, second: { cp: cp - 5, mate: null } })
    const summary = summarize(game, [score(20, 'e2e4'), score(20, 'c7c5'), score(22, 'd2d4'), score(25, 'b8c6'), score(190, 'f3e5')], null)
    expect(summary.labels).toEqual({ w: { best: 1, good: 1 }, b: { good: 1, mistake: 1 } })
    expect(summary.accuracy.w).toBeGreaterThan(summary.accuracy.b as number)
  })

  it('adds them up over all games, for the player only', async () => {
    const { allJudged, gameStats } = await import('../../src/progress/game-stats.ts')
    const summary = (brilliant: number) => ({ accuracy: { w: 80, b: 40 }, brilliant: { w: brilliant, b: 9 }, labels: { w: { brilliant, good: 3 }, b: { brilliant: 9, blunder: 9 } } })
    const stats = gameStats([
      saved('a', 'e4 e5', { summary: summary(1) }),
      saved('b', 'e4 e5', { summary: summary(2), mode: 'online' }),
      saved('c', 'e4 e5', { summary: summary(5), mode: 'import' }),
      saved('d', 'e4 e5', { summary: summary(5), outcome: { winner: null, reason: 'aborted' } }),
    ])
    expect(stats.judged.computer).toMatchObject({ games: 1, labels: { brilliant: 1, good: 3, blunder: 0 } })
    expect(allJudged(stats)).toMatchObject({ games: 2, labels: { brilliant: 3, good: 6, blunder: 0 } })
    expect(Object.keys(allJudged(stats).labels)).toEqual([...MOVE_LABELS])
  })
})

describe('closing the app at the wrong moment', () => {
  it('completes the list with the game that was on the board', async () => {
    const first = await import('../../src/state/archive.ts')
    // The save before the last move went through. The last one only reached localStorage.
    await first.saveToArchive(saved('last', 'e4 e5', { outcome: null, updatedAt: 100 }))
    localStorage.setItem('boxwood.current', JSON.stringify(saved('last', 'e4 e5 Qh5', { updatedAt: 200 })))
    vi.resetModules()
    const second = await import('../../src/state/archive.ts')
    expect(await second.listArchive()).toMatchObject([{ id: 'last', ply: 3, outcome: { reason: 'resignation' } }])
  })

  it('never puts an older copy over a newer one, and brings nothing back that was deleted', async () => {
    const first = await import('../../src/state/archive.ts')
    await first.saveToArchive(saved('last', 'e4 e5', { updatedAt: 200, review: [] }))
    localStorage.setItem('boxwood.current', JSON.stringify(saved('last', 'e4 e5', { updatedAt: 200 })))
    vi.resetModules()
    const second = await import('../../src/state/archive.ts')
    expect((await second.listArchive())[0]?.review).toEqual([])
    await second.deleteFromArchive('last')
    vi.resetModules()
    const third = await import('../../src/state/archive.ts')
    expect(await third.listArchive()).toEqual([])
  })
})

describe('reviewing games on the side', () => {
  const load = async () => ({ queue: await import('../../src/review/queue.ts'), archive: await import('../../src/state/archive.ts'), settings: await import('../../src/state/settings.ts') })

  it('goes through every game that needs it, and keeps what it finds', async () => {
    const { queue, archive } = await load()
    await archive.saveToArchive(saved('new', 'e4 e5 Nf3'))
    await archive.saveToArchive(saved('other', 'd4 d5'))
    await archive.saveToArchive(saved('two-players', 'd4 d5', { mode: 'local', human: undefined } as unknown as Partial<SavedGame>))
    await queue.reviewAll()
    expect(queue.useReviewQueue.getState().waiting).toHaveLength(2)
    await until(() => !queue.useReviewQueue.getState().waiting.length)
    const done = await archive.readFromArchive('new')
    expect(done?.review).toHaveLength(4)
    expect(done?.summary?.labels?.w).toEqual({ best: 1, good: 1 })
    expect((await archive.readFromArchive('two-players'))?.review).toBeUndefined()
    expect(queue.useReviewQueue.getState().done).toBe(2)
    expect(new Set(answers.map((answer) => answer.split(' ')[0]))).toEqual(new Set(['background']))
  })

  it('waits while a board needs the engine, and stops when asked', async () => {
    const { queue, archive } = await load()
    await archive.saveToArchive(saved('new', 'e4 e5 Nf3'))
    history.replaceState(null, '', '/puzzles/rated')
    await queue.reviewAll()
    await new Promise((resolve) => setTimeout(resolve, 120))
    expect(answers).toEqual([])
    queue.stopReviews()
    history.replaceState(null, '', '/')
    await until(async () => !queue.useReviewQueue.getState().waiting.length)
    await new Promise((resolve) => setTimeout(resolve, 1300))
    expect((await archive.readFromArchive('new'))?.review).toBeUndefined()
  })

  it('reviews a game that has just ended, unless that is switched off', async () => {
    const { queue, archive, settings } = await load()
    await archive.saveToArchive(saved('old', 'e4 e5', { updatedAt: Date.now() - 3_600_000 }))
    await queue.reviewLatest()
    expect(queue.useReviewQueue.getState().waiting).toEqual([])
    settings.useSettings.getState().set({ reviewGames: false })
    await archive.saveToArchive(saved('new', 'e4 e5'))
    await queue.reviewLatest()
    expect(queue.useReviewQueue.getState().waiting).toEqual([])
    settings.useSettings.getState().set({ reviewGames: true })
    await queue.reviewLatest()
    await until(async () => Boolean((await archive.readFromArchive('new'))?.review))
    expect((await archive.readFromArchive('old'))?.review).toBeUndefined()
  })
})
