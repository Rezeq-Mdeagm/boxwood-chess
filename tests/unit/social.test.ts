// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hasBoard } from '../../src/menu/places.ts'
import { gameStats } from '../../src/progress/game-stats.ts'
import { TROPHIES } from '../../src/progress/trophies.ts'
import { cleanPuzzleStats } from '../../src/puzzles/puzzle-store.ts'
import type { Friend, PastGame, Social } from '../../src/social/api.ts'
import { makePublicStats, openingNames, readPublicStats, thin } from '../../src/social/public-stats.ts'
import { lastRun, pointsOf, togetherStats } from '../../src/social/together.ts'
import { ago, challengeWords, hereWords } from '../../src/social/words.ts'
import type { SavedGame } from '../../src/state/archive.ts'

const NOW = Date.UTC(2026, 11, 27, 12)
const learn = { lessons: { rook: 3 }, lines: { 'italian/a': 2, 'italian/b': 0 }, endings: { queen: { won: 1, tried: 2, best: 9 } }, squares: { w: 0, b: 0 } }
const game = (id: string, more: Partial<SavedGame> = {}): SavedGame => ({
  id, mode: 'online', createdAt: NOW, updatedAt: NOW, pgn: '1. e4 e5 *', ply: 2, players: { w: 'a', b: 'b' }, control: null, clock: null, clockHistory: [],
  outcome: { winner: 'w', reason: 'resignation' }, human: 'w', digest: { v: 1, opening: 'Italian Game', feats: [] },
  summary: { accuracy: { w: 90, b: 70 }, brilliant: { w: 1, b: 0 }, labels: { w: { brilliant: 1, good: 2 }, b: { blunder: 1 } } }, ...more,
})

describe('statistics that others can see', () => {
  const history = Array.from({ length: 400 }, (_, index) => ({ at: NOW - (400 - index) * 3_600_000, rating: 1200 + index }))
  const stats = makePublicStats({
    games: gameStats([game('1'), game('2', { mode: 'computer', human: 'b' }), game('3', { outcome: { winner: null, reason: 'agreement' } })]),
    puzzles: { ...cleanPuzzleStats(null), rating: 1580, rated: 400, solved: 300, failed: 100, history, rushBest: 12, rushLongBest: 21, brilliant: 4 },
    levels: { 1: { win: 2, draw: 0, loss: 1 } },
    learn,
    won: { winner: { step: 2 }, rush: { step: 1 } },
  })

  it('say the same after a trip to the server, and fit in there', () => {
    const text = JSON.stringify(stats)
    expect(new TextEncoder().encode(text).length).toBeLessThan(9000)
    const read = readPublicStats(JSON.parse(text), new Set(['Italian Game']))
    expect(read?.games).toEqual({ all: { win: 1, draw: 1, loss: 1 }, white: { win: 1, draw: 1, loss: 0 }, black: { win: 0, draw: 0, loss: 1 }, computer: 1, online: 2, bestRun: 1 })
    expect(read?.moves).toMatchObject({ games: 3, accuracy: 83, white: 90, black: 70, labels: { brilliant: 2, good: 4, blunder: 1, great: 0 } })
    expect(read?.puzzles).toMatchObject({ rating: 1580, best: 1599, solved: 300, rush: 21, brilliant: 4 })
    expect(read?.puzzles.history).toHaveLength(60)
    expect(read?.puzzles.history.at(-1)).toEqual(history.at(-1))
    expect(read?.openings.w).toEqual([{ name: 'Italian Game', win: 1, draw: 1, loss: 0 }])
    expect(read?.trophies).toEqual({ steps: 3, won: { winner: 2, rush: 1 } })
    expect(read?.learn).toEqual({ lessons: 1, lines: 1, endings: 1 })
    expect(read?.levels['1']).toEqual({ win: 2, draw: 0, loss: 1 })
  })

  it('leave out whatever someone else may have put there', () => {
    const nasty = {
      v: 1,
      games: { all: { win: -5, draw: '7', loss: Infinity }, bestRun: 1e20 },
      moves: { labels: { brilliant: '<script>', good: 3.7, rude: 9 }, accuracy: 4000, lately: [[NOW, 80], ['x', 1], [1, 50], [NOW - 1000, 900], null] },
      puzzles: { rating: 99_999, history: 'no' },
      openings: { w: [['Buy my shoes', 1, 1, 1], ['Italian Game', 1, 0, 0], 7] },
      levels: { 1: null, 9: { win: 3 } },
      trophies: { won: { winner: 99, invented: 3 }, steps: 1e9 },
    }
    const read = readPublicStats(nasty, new Set(['Italian Game']))
    expect(read?.games.all).toEqual({ win: 0, draw: 0, loss: 0 })
    expect(read?.games.bestRun).toBe(1_000_000)
    expect(read?.moves.labels).toMatchObject({ brilliant: 0, good: 4 })
    expect(read?.moves.labels).not.toHaveProperty('rude')
    expect(read?.moves.accuracy).toBeNull()
    expect(read?.moves.lately).toEqual([{ at: NOW - 1000, rating: 100 }, { at: NOW, rating: 80 }])
    expect(read?.puzzles).toMatchObject({ rating: 4000, history: [] })
    expect(read?.openings.w.map((row) => row.name)).toEqual(['Italian Game'])
    expect(Object.keys(read?.levels ?? {})).toHaveLength(8)
    expect(read?.trophies).toEqual({ steps: TROPHIES.find((trophy) => trophy.id === 'winner')?.goals.length, won: { winner: 4 } })
    for (const nothing of [null, undefined, 'text', 5, {}, []]) expect(readPublicStats(nothing, null)).toBeNull()
    // Without the list of openings, no names are shown at all.
    expect(readPublicStats(nasty, null)?.openings.w).toEqual([])
  })

  it('knows openings by their family, and thins out long rows evenly', () => {
    expect(openingNames({ a: ['A00', 'Sicilian Defense: Najdorf Variation'], b: ['A01', 'Ruy Lopez'] })).toEqual(new Set(['Sicilian Defense', 'Ruy Lopez']))
    expect(thin([1, 2, 3], 5)).toEqual([1, 2, 3])
    expect(thin(Array.from({ length: 101 }, (_, index) => index), 5)).toEqual([0, 25, 50, 75, 100])
  })
})

describe('two players against each other', () => {
  const past = (id: string, color: 'w' | 'b', winner: 'w' | 'b' | null): PastGame => ({ id, color, winner, reason: 'resignation', ply: 30, rated: true, at: NOW, initial_ms: null, increment_ms: null })

  it('counts points the way chess players do', () => {
    expect(pointsOf({ win: 3, draw: 1, loss: 2 })).toBe('3½')
    expect(pointsOf({ win: 0, draw: 1, loss: 4 })).toBe('½')
    expect(pointsOf({ win: 2, draw: 2, loss: 0 })).toBe('3')
    expect(pointsOf({ win: 0, draw: 0, loss: 1 })).toBe('0')
  })

  it('notices a run', () => {
    expect(lastRun([past('1', 'w', 'w'), past('2', 'b', 'b'), past('3', 'w', 'b')])).toEqual({ result: 'win', count: 2 })
    expect(lastRun([past('1', 'w', 'b'), past('2', 'b', 'b')])).toBeNull()
    expect(lastRun([past('1', 'w', null), past('2', 'b', null)])).toEqual({ result: 'draw', count: 2 })
    expect(lastRun([])).toBeNull()
  })

  it('compares the moves of both sides in their own games only', () => {
    const { summary: _none, ...open } = game('4', { ply: 6 })
    const together = togetherStats([game('1'), game('2', { human: 'b' }), game('3'), open], [past('1', 'w', 'w'), past('2', 'b', 'w'), past('4', 'w', 'w')])
    expect(together.reviewed).toBe(2)
    expect(together.open).toEqual(expect.arrayContaining(['4']))
    expect(together.mine).toMatchObject({ accuracy: 80, labels: { brilliant: 1, good: 2, blunder: 1 } })
    expect(together.theirs).toMatchObject({ accuracy: 80, labels: { brilliant: 1, good: 2, blunder: 1 } })
  })
})

describe('words about players', () => {
  it('say when someone was here', () => {
    const minutes = (count: number) => ago(NOW - count * 60_000, NOW)
    expect([0, 1, 5, 60, 119, 60 * 30, 60 * 24 * 5].map(minutes)).toEqual(['a moment ago', 'a moment ago', '5 minutes ago', '1 hour ago', '1 hour ago', 'yesterday', '5 days ago'])
    expect(hereWords({ online: true, playing: true, seen: NOW }, NOW)).toBe('Playing a game')
    expect(hereWords({ online: true, playing: false, seen: NOW }, NOW)).toBe('Here now')
    expect(hereWords({ online: null, playing: null, seen: null }, NOW)).toBeNull()
  })

  it('describe a challenge from the side of whoever reads it', () => {
    const challenge = { initial_ms: 300_000, increment_ms: 3000, rated: true, color: 'w' as const }
    expect(challengeWords({ ...challenge, mine: true })).toBe('5+3, rated. You play White.')
    expect(challengeWords({ ...challenge, mine: false })).toBe('5+3, rated. You play Black.')
    expect(challengeWords({ initial_ms: null, increment_ms: null, rated: false, color: 'random', mine: false })).toBe('No clock, friendly. The sides are drawn.')
  })

  it('know which pages have a board', () => {
    for (const path of ['/game', '/play/ABC', '/match', '/review/x', '/puzzles/rush', '/learn/lesson/rook', '/board']) expect(hasBoard(path), path).toBe(true)
    for (const path of ['/', '/player/anna', '/player/anna/moves', '/friends', '/puzzles', '/learn', '/learn/openings', '/profile/games']) expect(hasBoard(path), path).toBe(false)
  })
})

describe('your own photo', () => {
  const PHOTO = `data:image/jpeg;base64,${'A'.repeat(400)}`
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
  })

  it('stays after a reload, and leaves a note for the server when it is removed', async () => {
    const first = await import('../../src/social/photo.ts')
    first.choosePhoto(PHOTO)
    expect(first.usePhoto.getState()).toEqual({ photo: { image: PHOTO, at: 0 }, gone: false })
    // Never sent, so there is nothing to remove elsewhere.
    first.choosePhoto(null)
    expect(localStorage.getItem('boxwood.photo')).toBeNull()
    first.keepPhoto({ image: PHOTO, at: 5 })
    first.choosePhoto(null)
    vi.resetModules()
    const second = await import('../../src/social/photo.ts')
    expect(second.usePhoto.getState()).toEqual({ photo: null, gone: true })
    expect(second.isPhoto('data:image/svg+xml;base64,AAAA')).toBe(false)
    expect(second.isPhoto(`${PHOTO}" onerror="alert(1)`)).toBe(false)
  })
})

describe('news about friends', () => {
  const card = (username: string) => ({ id: `id-${username}`, username, avatar: 'pawn', photo: null, rating: 1200, rated_games: 0, online: true, seen: NOW, playing: false })
  const me = { ...card('me'), visibility: 'everyone' as const, show_online: true }
  const social = (more: Partial<Social> = {}): Social => ({ now: NOW, me, friends: [], asks: [], asked: [], blocked: [], challenges: [], games: [], rivals: [], ...more })
  let answers: (Social | Error)[] = []

  const load = async () => {
    vi.doMock('../../src/social/api.ts', async (original) => ({
      ...(await original<typeof import('../../src/social/api.ts')>()),
      fetchSocial: async () => {
        const next = answers.length > 1 ? answers.shift() : answers[0]
        if (next instanceof Error) throw next
        return next
      },
    }))
    vi.doMock('../../src/social/publish.ts', () => ({ share: async () => null, watchStats: () => () => {} }))
    vi.doMock('../../src/online/client.ts', async (original) => ({
      ...(await original<typeof import('../../src/online/client.ts')>()),
      supabase: async () => {
        throw new Error('no live channel in this test')
      },
      currentPlayer: async () => ({ id: 'id-me', token: '' }),
    }))
    const store = await import('../../src/social/social-store.ts')
    const { useNews } = await import('../../src/social/news.ts')
    const { useToasts } = await import('../../src/state/announce.ts')
    return { ...store, useNews, toast: () => useToasts.getState().toast?.text ?? null }
  }

  beforeEach(() => {
    vi.resetModules()
    sessionStorage.clear()
    history.replaceState(null, '', '/profile')
  })

  it('counts what waits for an answer, and says what is new, once', async () => {
    const { startSocial, refreshSocial, useNews, toast } = await load()
    const slow = { code: 'SLOW', color: 'w' as const, rival: 'bob', username: 'bob', avatar: 'cat', my_turn: true, ply: 4, initial_ms: null, increment_ms: null, rated: false, at: NOW }
    answers = [social({ asked: [{ ...card('bob'), at: NOW }] })]
    const stop = startSocial()
    await refreshSocial()
    expect(useNews.getState().count).toBe(0)
    expect(toast()).toBeNull()
    answers = [social({ friends: [{ ...card('bob'), since: NOW } as Friend], asks: [{ ...card('eve'), at: NOW }], games: [slow, { ...slow, code: 'FAST', initial_ms: 60_000, increment_ms: 0 }] })]
    await refreshSocial()
    // The game with a clock has its own place on the menu.
    expect(useNews.getState()).toEqual({ count: 2, words: '2 things are waiting for you' })
    expect(toast()).toBe('bob is your friend now')
    stop()
    expect(useNews.getState().count).toBe(0)
  })

  it('goes to an accepted game with a clock, but only offers it where a board is in use', async () => {
    const challenge = { id: 'c1', mine: true, who: card('bob'), initial_ms: 300_000, increment_ms: 0, color: 'w' as const, rated: false, at: NOW, game: 'CODE1' }
    const { startSocial, refreshSocial, useSocial } = await load()
    const game1 = { code: 'CODE1', color: 'w' as const, rival: 'bob', username: 'bob', avatar: 'cat', my_turn: true, ply: 0, initial_ms: 300_000, increment_ms: 0, rated: false, at: NOW }
    answers = [social({ challenges: [challenge], games: [game1] })]
    const stop = startSocial()
    await refreshSocial()
    expect(location.pathname).toBe('/play/CODE1')
    // The same game doesn't call again after going somewhere else.
    history.replaceState(null, '', '/puzzles/rated')
    await refreshSocial()
    expect(location.pathname).toBe('/puzzles/rated')
    expect(useSocial.getState().ready).toBeNull()
    answers = [social({ challenges: [{ ...challenge, id: 'c2', game: 'CODE2' }], games: [{ ...game1, code: 'CODE2' }] })]
    await refreshSocial()
    expect(location.pathname).toBe('/puzzles/rated')
    expect(useSocial.getState().ready).toMatchObject({ code: 'CODE2' })
    // It was canceled in the meantime.
    answers = [social()]
    await refreshSocial()
    expect(useSocial.getState().ready).toBeNull()
    stop()
  })

  it('keeps showing what it had when the server stops answering', async () => {
    const { startSocial, refreshSocial, useSocial } = await load()
    answers = [social({ friends: [{ ...card('bob'), since: NOW } as Friend] })]
    const stop = startSocial()
    await refreshSocial()
    answers = [new Error('offline')]
    await refreshSocial()
    expect(useSocial.getState()).toMatchObject({ offline: true, data: { friends: [{ username: 'bob' }] } })
    answers = [social()]
    await refreshSocial()
    expect(useSocial.getState()).toMatchObject({ offline: false, data: { friends: [] } })
    stop()
  })
})
