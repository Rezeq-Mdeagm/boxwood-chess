// Copied from src/core/online.ts by scripts/sync-core.mjs. Change the original.
import { pressClock } from './clock.ts'
import type { ClockState, TimeControl } from './clock.ts'
import { Game, parseUci, turnFromFen } from './game.ts'
import { canStillMate, timeoutOutcome } from './material.ts'
import type { Color, EndReason, Outcome } from './types.ts'

/** An online game exactly as the database stores it. Times are milliseconds, dates are ISO text. */
export interface GameRow {
  id: string
  code: string
  status: 'waiting' | 'active' | 'finished'
  rated: boolean
  white: string | null
  black: string | null
  white_name: string | null
  black_name: string | null
  /** Their pictures when the game began. */
  white_avatar?: string | null
  black_avatar?: string | null
  white_rating: number | null
  black_rating: number | null
  initial_ms: number | null
  increment_ms: number | null
  moves: string
  ply: number
  fen: string
  white_ms: number | null
  black_ms: number | null
  turn_started_at: string | null
  white_can_mate: boolean
  black_can_mate: boolean
  draw_offer: Color | null
  winner: Color | null
  reason: EndReason | null
  white_change: number | null
  black_change: number | null
  rematch_offer: Color | null
  rematch_game: string | null
  created_at: string
  updated_at: string
  finished_at: string | null
}

export type Refusal =
  | 'bad-request'
  | 'signed-out'
  | 'missing'
  | 'full'
  | 'not-playing'
  | 'not-started'
  | 'finished'
  | 'out-of-turn'
  | 'wrong-ply'
  | 'illegal'
  | 'out-of-time'
  | 'still-running'
  | 'still-here'
  | 'too-soon'
  | 'taken'
  | 'too-many'
  | 'server'

/** What the server saves after a move. */
export interface MoveChange {
  mover: Color
  moves: string
  fen: string
  white_ms: number | null
  black_ms: number | null
  /** Server time in milliseconds, or null while no clock runs. */
  turn_started_at: number | null
  white_can_mate: boolean
  black_can_mate: boolean
  winner: Color | null
  reason: EndReason | null
}

export type MoveCheck =
  | { ok: true; change: MoveChange }
  /** The same move was already saved, so a retry after a lost reply is harmless. */
  | { ok: true; already: true }
  | { ok: false; refusal: Refusal }

export const seatOf = (row: Pick<GameRow, 'white' | 'black'>, player: string): Color | null =>
  row.white === player ? 'w' : row.black === player ? 'b' : null

export const moveList = (row: Pick<GameRow, 'moves'>): string[] => row.moves.split(' ').filter(Boolean)

export const controlOf = (row: Pick<GameRow, 'initial_ms' | 'increment_ms'>): TimeControl | null =>
  row.initial_ms === null ? null : { initial: row.initial_ms, increment: row.increment_ms ?? 0 }

export const clockOf = (row: GameRow): ClockState | null => {
  if (row.white_ms === null || row.black_ms === null) return null
  const since = row.turn_started_at ? Date.parse(row.turn_started_at) : 0
  return {
    w: row.white_ms,
    b: row.black_ms,
    running: row.turn_started_at && row.status === 'active' ? turnFromFen(row.fen) : null,
    since,
  }
}

export const outcomeOf = (row: Pick<GameRow, 'status' | 'winner' | 'reason'>): Outcome | null =>
  row.status === 'finished' && row.reason ? { winner: row.winner, reason: row.reason } : null

/** The result if the side to move has run out of time, by the server's clock. */
export const flagged = (row: GameRow, now: number): Outcome | null => {
  const clock = clockOf(row)
  if (!clock?.running || row.status !== 'active') return null
  const left = clock[clock.running] - (now - clock.since)
  return left <= 0 ? timeoutOutcome(row.fen, clock.running) : null
}

/**
 * Checks a move the way the server must: right player, right turn, right move number, legal by the full rules.
 * The game is rebuilt from its moves every time, so repetitions count.
 */
export const checkMove = (row: GameRow, player: string, ply: number, uci: string, now: number): MoveCheck => {
  const color = seatOf(row, player)
  if (!color) return { ok: false, refusal: 'not-playing' }
  const moves = moveList(row)
  if (ply < row.ply && moves[ply] === uci && (ply % 2 === 0 ? 'w' : 'b') === color) return { ok: true, already: true }
  if (row.status === 'waiting') return { ok: false, refusal: 'not-started' }
  if (row.status === 'finished') return { ok: false, refusal: 'finished' }
  if (ply !== row.ply) return { ok: false, refusal: 'wrong-ply' }
  const game = Game.fromUci(moves)
  if (game.turn !== color) return { ok: false, refusal: 'out-of-turn' }
  if (flagged(row, now)) return { ok: false, refusal: 'out-of-time' }
  const input = parseUci(uci)
  if (!input || !game.play(input)) return { ok: false, refusal: 'illegal' }
  const outcome = game.outcome()
  const control = controlOf(row)
  const before = clockOf(row)
  const clock = before && control ? pressClock(before, control, color, game.ply, now) : null
  return {
    ok: true,
    change: {
      mover: color,
      moves: game.uciMoves.join(' '),
      fen: game.fen,
      white_ms: clock ? Math.round(clock.w) : null,
      black_ms: clock ? Math.round(clock.b) : null,
      turn_started_at: clock?.running && !outcome ? now : null,
      white_can_mate: canStillMate(game.fen, 'w'),
      black_can_mate: canStillMate(game.fen, 'b'),
      winner: outcome?.winner ?? null,
      reason: outcome?.reason ?? null,
    },
  }
}

/** Seconds without a sign of life before the other player may claim the game. */
export const ABSENCE_LIMIT = 60

/** Without a clock, people come back when they have time. They get a week. */
export const absenceLimit = (row: Pick<GameRow, 'initial_ms'>): number => (row.initial_ms === null ? 7 * 86_400 : ABSENCE_LIMIT)

/** Preset messages, so there is no open chat to moderate. */
export const MESSAGES: Record<string, string> = {
  hello: 'Hello!',
  luck: 'Good luck!',
  nice: 'Nice move',
  thanks: 'Thank you',
  sorry: 'One moment, please',
  oops: 'Oops',
  game: 'Good game',
  leave: 'I have to go. Thanks!',
}

export const cleanCode = (text: string): string => text.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)
