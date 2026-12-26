import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkMove, clockOf, flagged, seatOf } from '../../src/core/index.ts'
import type { GameRow } from '../../src/core/index.ts'

const row = (changes: Partial<GameRow> = {}): GameRow => ({
  id: 'g', code: 'CODE', status: 'active', rated: false, white: 'ada', black: 'bo', white_name: 'Ada', black_name: 'Bo',
  white_rating: 1200, black_rating: 1200, initial_ms: 180_000, increment_ms: 2000, moves: '', ply: 0,
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', white_ms: 180_000, black_ms: 180_000, turn_started_at: null,
  white_can_mate: true, black_can_mate: true, draw_offer: null, winner: null, reason: null, white_change: null, black_change: null,
  rematch_offer: null, rematch_game: null, created_at: '', updated_at: '', finished_at: null, ...changes,
})

describe('the move check shared by the app and the server', () => {
  it('keeps the clock still for both first moves, then runs it', () => {
    const first = checkMove(row(), 'ada', 0, 'e2e4', 1000)
    expect(first).toMatchObject({ ok: true, change: { white_ms: 180_000, turn_started_at: null, mover: 'w' } })
    const second = checkMove(row({ moves: 'e2e4', ply: 1, fen: 'x b' }), 'bo', 1, 'e7e5', 5000)
    expect(second).toMatchObject({ ok: true, change: { black_ms: 180_000, turn_started_at: 5000 } })
  })

  it('stops the clock when a move ends the game', () => {
    const mate = checkMove(row({ moves: 'f2f3 e7e5 g2g4', ply: 3, turn_started_at: new Date(0).toISOString(), fen: 'x b' }), 'bo', 3, 'd8h4', 4000)
    expect(mate).toMatchObject({ ok: true, change: { winner: 'b', reason: 'checkmate', turn_started_at: null, black_ms: 178_000 } })
  })

  it('works out seats, clocks and flags from a stored game', () => {
    expect(seatOf(row(), 'bo')).toBe('b')
    expect(seatOf(row(), 'eve')).toBeNull()
    expect(clockOf(row({ white_ms: null }))).toBeNull()
    const running = row({ turn_started_at: new Date(10_000).toISOString(), white_ms: 5000 })
    expect(flagged(running, 14_000)).toBeNull()
    expect(flagged(running, 15_000)).toEqual({ winner: 'b', reason: 'timeout' })
  })
})

it('the server runs the same rules files as the app', () => {
  for (const name of ['types.ts', 'game.ts', 'material.ts', 'clock.ts', 'online.ts']) {
    const copy = readFileSync(`supabase/functions/_shared/core/${name}`, 'utf8').split('\n').slice(1).join('\n')
    expect(copy, `${name} changed: run npm run functions:core`).toBe(readFileSync(`src/core/${name}`, 'utf8'))
  }
})
