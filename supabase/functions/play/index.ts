// Every change to an online game goes through here. The app says what the player wants, and this
// function decides whether it is allowed, using the same rules code as the app.
import { CUSTOM_LIMITS } from '../_shared/core/clock.ts'
import { MESSAGES, absenceLimit, checkMove, cleanCode, flagged, seatOf } from '../_shared/core/online.ts'
import type { GameRow } from '../_shared/core/online.ts'
import { opposite } from '../_shared/core/types.ts'
import type { Color, Outcome } from '../_shared/core/types.ts'
import { Refused, call, playerFrom, serve } from '../_shared/server.ts'

interface Timed {
  game: GameRow
  /** The server's clock, in milliseconds. */
  now: number
}
type Body = Record<string, unknown>
type Answer<T> = (T & { problem?: undefined }) | { problem: string }

const text = (value: unknown, pattern: RegExp): string => {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Refused('bad-request', 400)
  return value
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const load = async (body: Body, player: string): Promise<Timed & { color: Color }> => {
  const found = await call<Timed | null>('server_load_game', { p_game: text(body['game'], UUID) })
  if (!found) throw new Refused('missing', 404)
  const color = seatOf(found.game, player)
  // Don't even confirm that someone else's game exists.
  if (!color) throw new Refused('missing', 404)
  return { ...found, color }
}

const finish = (game: string, { winner, reason }: Outcome) =>
  call<Timed>('server_finish_game', { p_game: game, p_winner: winner, p_reason: reason })

const unwrap = (answer: Answer<Timed>): Timed => {
  if (answer.problem !== undefined) throw new Refused(answer.problem === 'full' ? 'full' : answer.problem === 'too-soon' ? 'too-soon' : 'missing', answer.problem === 'missing' ? 404 : 409)
  return answer
}

/** "3+2" as minutes and seconds, or null for no clock. */
const readControl = (value: unknown): { label: string; initial: number | null; increment: number | null } => {
  if (value === 'untimed') return { label: 'untimed', initial: null, increment: null }
  const match = /^(\d{1,3})\+(\d{1,3})$/.exec(typeof value === 'string' ? value : '')
  const minutes = Number(match?.[1])
  const seconds = Number(match?.[2])
  const { minutes: m, increment: s } = CUSTOM_LIMITS
  if (!match || minutes < m.min || minutes > m.max || seconds < s.min || seconds > s.max) throw new Refused('bad-request', 400)
  return { label: `${minutes}+${seconds}`, initial: minutes * 60_000, increment: seconds * 1000 }
}

const readCode = (value: unknown): string => {
  const code = cleanCode(typeof value === 'string' ? value : '')
  if (code.length < 6) throw new Refused('missing', 404)
  return code
}

/** What a friend link shows before joining. A game's own players get the whole game. */
const look = async (body: Body, player: string | null): Promise<unknown> => {
  const found = await call<Timed | null>('server_find_game', { p_code: readCode(body['code']) })
  if (!found) throw new Refused('missing', 404)
  const { game, now } = found
  if (player && seatOf(game, player)) return found
  const host: Color = game.white ? 'w' : 'b'
  const invite = {
    open: game.status === 'waiting',
    from: host === 'w' ? game.white_name : game.black_name,
    color: opposite(host),
    initial_ms: game.initial_ms,
    increment_ms: game.increment_ms,
  }
  return { invite, now }
}

const actions: Record<string, (body: Body, player: string) => Promise<unknown>> = {
  async move(body, player) {
    const { game, now } = await load(body, player)
    const ply = body['ply']
    if (typeof ply !== 'number' || !Number.isInteger(ply) || ply < 0) throw new Refused('bad-request', 400)
    const uci = text(body['move'], /^[a-h][1-8][a-h][1-8][qrbn]?$/)
    const check = checkMove(game, player, ply, uci, now)
    if (!check.ok) {
      if (check.refusal === 'out-of-time') {
        const outcome = flagged(game, now)
        if (outcome) throw new Refused('out-of-time', 409, await finish(game.id, outcome) as unknown as Body)
      }
      throw new Refused(check.refusal, 409, { game, now })
    }
    if ('already' in check) return { game, now }
    const saved = await call<Timed | null>('server_make_move', { p_game: game.id, p_ply: ply, p_change: check.change })
    if (saved) return saved
    // Something else changed the game a moment earlier. Send back what it looks like now.
    const latest = await call<Timed>('server_load_game', { p_game: game.id })
    throw new Refused(latest.game.status === 'finished' ? 'finished' : 'wrong-ply', 409, latest as unknown as Body)
  },

  async create(body, player) {
    const control = readControl(body['control'])
    const wanted = body['color']
    const color = wanted === 'w' || wanted === 'b' ? wanted : Math.random() < 0.5 ? 'w' : 'b'
    return await call('server_create_game', { p_player: player, p_color: color, p_initial: control.initial, p_increment: control.increment })
  },

  async join(body, player) {
    return unwrap(await call<Answer<Timed>>('server_join_game', { p_code: readCode(body['code']), p_player: player }))
  },

  async match(body, player) {
    const control = readControl(body['control'])
    if (control.initial === null) throw new Refused('bad-request', 400)
    return await call('server_find_match', { p_player: player, p_control: control.label, p_initial: control.initial, p_increment: control.increment })
  },

  async leave(_body, player) {
    await call('server_leave_queue', { p_player: player })
    return { ok: true }
  },

  async cancel(body, player) {
    return { ok: await call('server_cancel_game', { p_game: text(body['game'], UUID), p_player: player }) }
  },

  async resign(body, player) {
    const { game, now, color } = await load(body, player)
    if (game.status !== 'active') throw new Refused('finished', 409, { game, now })
    // Leaving before both sides have moved cancels the game instead of losing it.
    return await finish(game.id, game.ply < 2 ? { winner: null, reason: 'aborted' } : { winner: opposite(color), reason: 'resignation' })
  },

  async draw(body, player) {
    const { game, color } = await load(body, player)
    const step = text(body['step'], /^(offer|accept|decline)$/)
    return unwrap(await call<Answer<Timed>>('server_draw', { p_game: game.id, p_color: color, p_step: step }))
  },

  /** Either player may ask. The server's own clock decides. */
  async flag(body, player) {
    const { game, now } = await load(body, player)
    if (game.status !== 'active') return { game, now }
    const outcome = flagged(game, now)
    if (!outcome) throw new Refused('still-running', 409, { game, now })
    return await finish(game.id, outcome)
  },

  /** Win a game whose other player has been gone for a minute, or for a week if there is no clock. */
  async claim(body, player) {
    const { game, now, color } = await load(body, player)
    if (game.status !== 'active') return { game, now }
    const silence = Number(await call<number>('server_silence', { p_game: game.id, p_player: player }))
    if (silence < absenceLimit(game)) throw new Refused('still-here', 409, { game, now })
    return await finish(game.id, game.ply < 2 ? { winner: null, reason: 'aborted' } : { winner: color, reason: 'abandoned' })
  },

  async rematch(body, player) {
    const { game, color } = await load(body, player)
    return await call('server_rematch', { p_game: game.id, p_color: color })
  },

  async say(body, player) {
    const { game, color } = await load(body, player)
    const message = typeof body['message'] === 'string' ? body['message'] : ''
    if (!Object.hasOwn(MESSAGES, message)) throw new Refused('bad-request', 400)
    const sent = await call<boolean>('server_say', { p_game: game.id, p_player: player, p_color: color, p_message: message })
    if (!sent) throw new Refused('too-soon', 429)
    return { ok: true }
  },
}

serve(async (body, request) => {
  const action = body['action']
  // Opening a friend link needs no player yet. Everything else does.
  if (action === 'look') return await look(body, request.headers.has('Authorization') ? await playerFrom(request) : null)
  if (typeof action !== 'string' || !Object.hasOwn(actions, action)) throw new Refused('bad-request', 400)
  return await (actions[action] as (typeof actions)[string])(body, await playerFrom(request))
})
