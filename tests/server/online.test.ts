// Talks to a running local Supabase, the way a player's app does, and the way a cheat would.
// Start one with "supabase start" and "supabase functions serve", then run: npm run test:server
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { nextRating } from '../../src/core/index.ts'
import type { GameRow } from '../../src/core/index.ts'

const URL = process.env['SUPABASE_URL'] ?? 'http://127.0.0.1:54321'
const FUNCTIONS = process.env['FUNCTIONS_URL'] ?? `${URL}/functions/v1`
const KEY = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
const DB = process.env['DB_URL'] ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

interface Player {
  id: string
  token: string
  client: SupabaseClient
}
interface Answer {
  status: number
  refusal?: string
  game: GameRow
  now: number
  [key: string]: unknown
}

const sql = (query: string): string => execFileSync('psql', [DB, '-qtAc', query], { encoding: 'utf8' }).trim()

const players: Player[] = []
const newPlayer = async (): Promise<Player> => {
  const client = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInAnonymously()
  if (error || !data.session) throw error ?? new Error('No session')
  const player = { id: data.session.user.id, token: data.session.access_token, client }
  players.push(player)
  return player
}

const send = async (name: 'play' | 'account', token: string | null, body: unknown, headers: Record<string, string> = {}): Promise<Answer> => {
  const response = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: JSON.stringify(body),
  })
  return { status: response.status, ...((await response.json()) as object) } as Answer
}
const play = (player: Player, action: string, body: Record<string, unknown> = {}) => send('play', player.token, { action, ...body })

let names = 0
const register = (player: Player) =>
  send('account', player.token, {
    action: 'register',
    username: `player_${Date.now().toString(36)}_${(names += 1)}`.slice(0, 20),
    password: 'correct horse battery',
  })

const pair = async (control = '3+2'): Promise<{ white: Player; black: Player; game: GameRow }> => {
  const [white, black] = [await newPlayer(), await newPlayer()]
  const made = await play(white, 'create', { control, color: 'w' })
  const joined = await play(black, 'join', { code: made.game.code })
  return { white, black, game: joined.game }
}

const run = async (sides: { white: Player; black: Player }, game: GameRow, moves: string) => {
  let last: Answer | null = null
  let { ply } = game
  for (const move of moves.split(' ')) {
    last = await play(ply % 2 ? sides.black : sides.white, 'move', { game: game.id, ply, move })
    expect(last.status, `${move}: ${last.refusal}`).toBe(200)
    ply += 1
  }
  return last as Answer
}

beforeAll(async () => {
  const response = await fetch(`${URL}/auth/v1/health`, { headers: { apikey: KEY } }).catch(() => null)
  if (!response?.ok) throw new Error(`No Supabase at ${URL}. Start one with "supabase start".`)
})
afterAll(async () => {
  for (const player of players) await player.client.removeAllChannels()
})

describe('playing a friend by link', () => {
  it('plays a whole game to checkmate, and both players see the same result', async () => {
    const sides = await pair()
    expect(sides.game).toMatchObject({ status: 'active', rated: false, white: sides.white.id, black: sides.black.id })
    const last = await run(sides, sides.game, 'f2f3 e7e5 g2g4 d8h4')
    expect(last.game).toMatchObject({ status: 'finished', winner: 'b', reason: 'checkmate', ply: 4, turn_started_at: null })
    for (const player of [sides.white, sides.black]) {
      const { data } = await player.client.from('games').select('*').eq('id', sides.game.id).single()
      expect(data).toMatchObject({ winner: 'b', moves: 'f2f3 e7e5 g2g4 d8h4' })
    }
    // Friend games are unrated.
    expect(sql(`select rating || ',' || rated_games from public.players where id = '${sides.white.id}'`)).toBe('1200,0')
  })

  it('lets only one friend in, and the host come back', async () => {
    const { white, black, game } = await pair()
    const third = await newPlayer()
    expect((await play(third, 'join', { code: game.code })).refusal).toBe('full')
    expect((await play(white, 'join', { code: game.code })).game.id).toBe(game.id)
    expect((await play(black, 'join', { code: game.code.toLowerCase() })).game.id).toBe(game.id)
    expect((await play(third, 'join', { code: 'NOSUCHCODE' })).refusal).toBe('missing')
  })

  it('shows who is inviting before the friend joins, and nothing more', async () => {
    const host = await newPlayer()
    await host.client.from('players').update({ name: 'Ada' }).eq('id', host.id)
    const { game } = await play(host, 'create', { control: '3+2', color: 'w' })
    const visitor = await send('play', null, { action: 'look', code: game.code })
    expect(visitor).toEqual({
      status: 200,
      now: visitor.now,
      invite: { open: true, from: 'Ada', color: 'b', initial_ms: 180_000, increment_ms: 2000 },
    })
    expect((await play(host, 'look', { code: game.code })).game.id).toBe(game.id)
    await play(await newPlayer(), 'join', { code: game.code })
    expect(await send('play', null, { action: 'look', code: game.code })).toMatchObject({ invite: { open: false } })
    expect((await send('play', null, { action: 'look', code: 'NOSUCHCODE' })).refusal).toBe('missing')
  })

  it('spots a threefold repetition, which needs the whole move list', async () => {
    const sides = await pair('untimed')
    const last = await run(sides, sides.game, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8')
    expect(last.game).toMatchObject({ status: 'finished', winner: null, reason: 'threefold' })
  })
})

describe('moves the server refuses', () => {
  it('illegal, out of turn, at the wrong moment, or badly formed', async () => {
    const { white, black, game } = await pair()
    const move = (player: Player, ply: unknown, uci: unknown) => play(player, 'move', { game: game.id, ply, move: uci })
    expect((await move(black, 0, 'e7e5')).refusal).toBe('out-of-turn')
    expect((await move(white, 0, 'e2e5')).refusal).toBe('illegal')
    expect((await move(white, 0, 'e7e5')).refusal).toBe('illegal')
    expect((await move(white, 1, 'e2e4')).refusal).toBe('wrong-ply')
    expect((await move(white, 0, 'e2e4; drop table games')).refusal).toBe('bad-request')
    expect((await move(white, -1, 'e2e4')).refusal).toBe('bad-request')
    expect((await move(white, '0', 'e2e4')).refusal).toBe('bad-request')
    expect(await move(white, 0, 'e2e4')).toMatchObject({ status: 200 })
    expect((await move(white, 1, 'd2d4')).refusal).toBe('out-of-turn')
    const { data } = await white.client.from('games').select('moves').eq('id', game.id).single()
    expect(data?.moves).toBe('e2e4')
  })

  it('a refused move comes with the real position, so the app can correct itself', async () => {
    const { white, game } = await pair()
    const refused = await play(white, 'move', { game: game.id, ply: 0, move: 'e2e5' })
    expect(refused.status).toBe(409)
    expect(refused.game).toMatchObject({ id: game.id, ply: 0 })
    expect(refused.now).toBeGreaterThan(1e12)
  })

  it('castling through check and a late en passant are refused here too', async () => {
    const sides = await pair('untimed')
    // White's bishop has left f1 and g1 is empty, but Black's rook covers f1.
    await run(sides, sides.game, 'e2e4 h7h5 g1h3 h8h6 f1a6 h6f6 f2f4 f6f4 a2a3 a7a6'.replace('f1a6', 'f1e2').replace('h6f6 f2f4 f6f4', 'h6f6 f2f4 f6f4'))
    const castle = await play(sides.white, 'move', { game: sides.game.id, ply: 10, move: 'e1g1' })
    expect(castle.refusal).toBe('illegal')
    const other = await pair('untimed')
    await run(other, other.game, 'e2e4 a7a6 e4e5 d7d5 h2h3 h7h6')
    expect((await play(other.white, 'move', { game: other.game.id, ply: 6, move: 'e5d6' })).refusal).toBe('illegal')
  })

  it('strangers, signed-out visitors and forged sessions get nothing', async () => {
    const { game } = await pair()
    const stranger = await newPlayer()
    expect(await play(stranger, 'move', { game: game.id, ply: 0, move: 'e2e4' })).toMatchObject({ status: 404, refusal: 'missing' })
    expect((await play(stranger, 'resign', { game: game.id })).refusal).toBe('missing')
    expect((await send('play', null, { action: 'move', game: game.id, ply: 0, move: 'e2e4' })).status).toBe(401)
    const [head, , signature] = stranger.token.split('.')
    const claims = Buffer.from(JSON.stringify({ sub: game.white, role: 'authenticated', exp: 4e9 })).toString('base64url')
    expect((await send('play', `${head}.${claims}.${signature}`, { action: 'resign', game: game.id })).status).toBe(401)
    expect((await play(stranger, 'constructor')).refusal).toBe('bad-request')
  })

  it('a move after the game has ended, or before the friend arrives', async () => {
    const host = await newPlayer()
    const { game } = await play(host, 'create', { control: '5+0', color: 'w' })
    expect((await play(host, 'move', { game: game.id, ply: 0, move: 'e2e4' })).refusal).toBe('not-started')
    const sides = await pair()
    await run(sides, sides.game, 'f2f3 e7e5 g2g4 d8h4')
    expect((await play(sides.white, 'move', { game: sides.game.id, ply: 4, move: 'a2a3' })).refusal).toBe('finished')
  })

  it('saves a repeated request once', async () => {
    const { white, game } = await pair()
    const first = await play(white, 'move', { game: game.id, ply: 0, move: 'e2e4' })
    const again = await play(white, 'move', { game: game.id, ply: 0, move: 'e2e4' })
    expect(first.status).toBe(200)
    expect(again).toMatchObject({ status: 200, game: { ply: 1, moves: 'e2e4' } })
    expect((await play(white, 'move', { game: game.id, ply: 0, move: 'd2d4' })).refusal).toBe('wrong-ply')
  })
})

describe('going around the server', () => {
  it('players cannot write to games, ratings or other people through the database', async () => {
    const { white, black, game } = await pair()
    const { client } = white
    expect((await client.from('games').update({ winner: 'w', status: 'finished' }).eq('id', game.id)).error).not.toBeNull()
    expect((await client.from('games').insert({ code: 'HACKHACK', white: white.id })).error).not.toBeNull()
    expect((await client.from('games').delete().eq('id', game.id)).error).not.toBeNull()
    expect((await client.from('players').update({ rating: 3000 }).eq('id', white.id)).error).not.toBeNull()
    await client.from('players').update({ name: 'Taken over' }).eq('id', black.id)
    expect(sql(`select name from public.players where id = '${black.id}'`)).not.toBe('Taken over')
    expect((await client.from('players').update({ name: 'Magnus' }).eq('id', white.id)).error).toBeNull()
    expect(sql(`select status || winner is null from public.games where id = '${game.id}'`)).toBe('t')
  })

  it('server-only functions and private tables are closed to players', async () => {
    const { white, game } = await pair()
    const calls: [string, Record<string, unknown>][] = [
      ['server_finish_game', { p_game: game.id, p_winner: 'w', p_reason: 'checkmate' }],
      ['server_make_move', { p_game: game.id, p_ply: 0, p_change: {} }],
      ['server_load_game', { p_game: game.id }],
      ['server_find_game', { p_code: game.code }],
      ['server_find_match', { p_player: white.id, p_control: '1+0', p_initial: 60000, p_increment: 0 }],
      ['server_join_game', { p_code: game.code, p_player: white.id }],
      ['server_allow_guest', { p_address: 'x' }],
    ]
    for (const [name, args] of calls) expect((await white.client.rpc(name, args)).error, name).not.toBeNull()
    expect((await white.client.schema('private').from('seeks').select('*')).error).not.toBeNull()
  })

  it('players can read their own games only', async () => {
    const { white, game } = await pair()
    const stranger = await newPlayer()
    expect((await white.client.from('games').select('id').eq('id', game.id)).data).toHaveLength(1)
    expect((await stranger.client.from('games').select('id').eq('id', game.id)).data).toHaveLength(0)
    const visitor = createClient(URL, KEY, { auth: { persistSession: false } })
    expect((await visitor.from('games').select('id')).data ?? []).toHaveLength(0)
  })

  it('saved settings belong to accounts, and are private to each one', async () => {
    const [a, b] = [await newPlayer(), await newPlayer()]
    expect((await a.client.from('player_data').insert({ player: a.id, key: 'theme', data: {} })).error).not.toBeNull()
    for (const player of [a, b]) await register(player)
    expect((await a.client.from('player_data').insert({ player: a.id, key: 'theme', data: { set: 'wood' } })).error).toBeNull()
    expect((await b.client.from('player_data').select('*').eq('player', a.id)).data).toHaveLength(0)
    expect((await b.client.from('player_data').insert({ player: a.id, key: 'x', data: {} })).error).not.toBeNull()
    // Nor can anyone look up other players.
    expect((await a.client.from('players').select('id')).data).toEqual([{ id: a.id }])
  })
})

describe('room for an account', () => {
  it('a full account can still save what it has, and only new entries are refused', async () => {
    const player = await newPlayer()
    await register(player)
    const table = () => player.client.from('player_data')
    const entries = Array.from({ length: 320 }, (_, index) => ({ player: player.id, key: `game:${index}`, data: { ply: index } }))
    expect((await table().insert(entries)).error).toBeNull()
    expect((await table().insert({ player: player.id, key: 'game:one-more', data: {} })).error?.code).toBe('P0001')
    const again = await table().upsert({ player: player.id, key: 'game:7', data: { ply: 99 } }, { onConflict: 'player,key' }).select('data')
    expect(again.error).toBeNull()
    expect(again.data).toEqual([{ data: { ply: 99 } }])
    expect((await table().upsert({ player: player.id, key: 'game:8', data: { much: 'x'.repeat(210_000) } }, { onConflict: 'player,key' })).error?.code).toBe('23514')
  })
})

describe('fair clocks', () => {
  it('charges the time the server saw, and adds the increment', async () => {
    const sides = await pair('3+2')
    const second = await run(sides, sides.game, 'e2e4 e7e5')
    // Neither first move costs time.
    expect(second.game).toMatchObject({ white_ms: 180_000, black_ms: 180_000 })
    sql(`update public.games set turn_started_at = now() - interval '10 seconds' where id = '${sides.game.id}'`)
    const third = await run(sides, second.game, 'g1f3')
    expect(third.game.white_ms).toBeGreaterThan(171_000)
    expect(third.game.white_ms).toBeLessThanOrEqual(172_000)
    expect(third.game.black_ms).toBe(180_000)
  })

  it('either player can call time, but only once the clock has really run out', async () => {
    const sides = await pair('1+0')
    await run(sides, sides.game, 'e2e4 e7e5')
    expect((await play(sides.black, 'flag', { game: sides.game.id })).refusal).toBe('still-running')
    sql(`update public.games set turn_started_at = now() - interval '61 seconds' where id = '${sides.game.id}'`)
    const flagged = await play(sides.black, 'flag', { game: sides.game.id })
    expect(flagged.game).toMatchObject({ status: 'finished', winner: 'b', reason: 'timeout', white_ms: 0 })
  })

  it('a move that arrives too late loses on time', async () => {
    const sides = await pair('1+0')
    await run(sides, sides.game, 'e2e4 e7e5')
    sql(`update public.games set turn_started_at = now() - interval '2 minutes' where id = '${sides.game.id}'`)
    const late = await play(sides.white, 'move', { game: sides.game.id, ply: 2, move: 'g1f3' })
    expect(late).toMatchObject({ status: 409, refusal: 'out-of-time', game: { status: 'finished', winner: 'b', reason: 'timeout' } })
  })

  it('running out of time is a draw when the other side cannot give checkmate', async () => {
    const sides = await pair('1+0')
    await run(sides, sides.game, 'e2e4 e7e5')
    sql(`update public.games set turn_started_at = now() - interval '61 seconds', fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 40' where id = '${sides.game.id}'`)
    expect((await play(sides.white, 'flag', { game: sides.game.id })).game).toMatchObject({ winner: null, reason: 'timeout-insufficient' })
  })
})

describe('draws, resigning, rematches and messages', () => {
  it('a draw offer can be accepted, declined or answered with a move', async () => {
    const sides = await pair()
    const { id } = sides.game
    expect((await play(sides.white, 'draw', { game: id, step: 'offer' })).refusal).toBe('too-soon')
    await run(sides, sides.game, 'e2e4 e7e5 g1f3')
    expect((await play(sides.white, 'draw', { game: id, step: 'offer' })).game.draw_offer).toBe('w')
    // Nobody can accept their own offer.
    expect((await play(sides.white, 'draw', { game: id, step: 'accept' })).game.status).toBe('active')
    const moved = await play(sides.black, 'move', { game: id, ply: 3, move: 'b8c6' })
    expect(moved.game.draw_offer).toBeNull()
    expect((await play(sides.white, 'draw', { game: id, step: 'offer' })).refusal).toBe('too-soon')
    expect((await play(sides.black, 'draw', { game: id, step: 'offer' })).game.draw_offer).toBe('b')
    expect((await play(sides.white, 'draw', { game: id, step: 'accept' })).game).toMatchObject({ status: 'finished', winner: null, reason: 'agreement' })
  })

  it('resigning loses, but leaving before the first moves only cancels', async () => {
    const early = await pair()
    expect((await play(early.white, 'resign', { game: early.game.id })).game).toMatchObject({ winner: null, reason: 'aborted' })
    const sides = await pair()
    await run(sides, sides.game, 'e2e4 e7e5')
    expect((await play(sides.white, 'resign', { game: sides.game.id })).game).toMatchObject({ winner: 'b', reason: 'resignation' })
    expect((await play(sides.black, 'resign', { game: sides.game.id })).refusal).toBe('finished')
  })

  it('a rematch needs both players, swaps the colors and keeps the clock', async () => {
    const sides = await pair('5+0')
    await run(sides, sides.game, 'f2f3 e7e5 g2g4 d8h4')
    const { id } = sides.game
    expect((await play(sides.white, 'rematch', { game: id })).game).toMatchObject({ rematch_offer: 'w', rematch_game: null })
    expect((await play(sides.white, 'rematch', { game: id })).game.rematch_game).toBeNull()
    const agreed = await play(sides.black, 'rematch', { game: id })
    expect(agreed.game.rematch_game).not.toBeNull()
    const { data } = await sides.white.client.from('games').select('*').eq('id', agreed.game.rematch_game).single()
    expect(data).toMatchObject({ white: sides.black.id, black: sides.white.id, initial_ms: 300_000, status: 'active' })
  })

  it('only preset messages get through, and not too many', async () => {
    const { white, game } = await pair()
    expect((await play(white, 'say', { game: game.id, message: 'buy my course' })).refusal).toBe('bad-request')
    expect((await play(white, 'say', { game: game.id, message: 'hello' })).status).toBe(200)
    expect((await play(white, 'say', { game: game.id, message: 'hello' })).refusal).toBe('too-soon')
  })
})

describe('players who disappear', () => {
  it('can be claimed against after a minute, and not before', async () => {
    const sides = await pair()
    await run(sides, sides.game, 'e2e4 e7e5')
    await sides.black.client.rpc('beat', { p_game: sides.game.id })
    expect((await play(sides.white, 'claim', { game: sides.game.id })).refusal).toBe('still-here')
    sql(`update private.presence set seen_at = now() - interval '61 seconds' where game = '${sides.game.id}' and player = '${sides.black.id}'`)
    expect((await play(sides.white, 'claim', { game: sides.game.id })).game).toMatchObject({ winner: 'w', reason: 'abandoned' })
  })

  it('a heartbeat reports the silence, and only for your own game', async () => {
    const { white, black, game } = await pair()
    sql(`update private.presence set seen_at = now() - interval '25 seconds' where game = '${game.id}' and player = '${black.id}'`)
    const beat = await white.client.rpc('beat', { p_game: game.id })
    expect(Math.round((beat.data as { silence: number }).silence)).toBe(25)
    const stranger = await newPlayer()
    expect((await stranger.client.rpc('beat', { p_game: game.id })).data).toBeNull()
  })

  it('the scheduled job closes games both players have left', async () => {
    const timed = await pair('1+0')
    await run(timed, timed.game, 'e2e4 e7e5')
    const unstarted = await pair('1+0')
    const slow = await pair('untimed')
    await run(slow, slow.game, 'e2e4 e7e5')
    const busy = await pair('10+0')
    await run(busy, busy.game, 'e2e4 e7e5')
    sql(`update public.games set turn_started_at = now() - interval '70 seconds' where id = '${timed.game.id}'`)
    sql(`alter table public.games disable trigger stamp_game;
         update public.games set updated_at = now() - interval '5 minutes' where id = '${unstarted.game.id}';
         update public.games set updated_at = now() - interval '2 days' where id = '${slow.game.id}';
         alter table public.games enable trigger stamp_game;
         update private.presence set seen_at = now() - interval '3 days' where game in ('${unstarted.game.id}', '${slow.game.id}');`)
    sql('select private.close_left_games()')
    const state = (id: string) => sql(`select status || ',' || coalesce(winner, '-') || ',' || coalesce(reason, '-') from public.games where id = '${id}'`)
    expect(state(timed.game.id)).toBe('finished,b,timeout')
    expect(state(unstarted.game.id)).toBe('finished,-,aborted')
    expect(state(slow.game.id)).toBe('finished,-,both-left')
    expect(state(busy.game.id)).toBe('active,-,-')
    expect(sql(`select schedule from cron.job where jobname = 'close-left-games'`)).toBe('* * * * *')
  })
})

describe('quick match and ratings', () => {
  it('pairs two people with the same clock, and nobody else', async () => {
    const [a, b, c] = [await newPlayer(), await newPlayer(), await newPlayer()]
    expect(await play(a, 'match', { control: '7+3' })).toMatchObject({ waiting: true })
    expect(await play(c, 'match', { control: '8+3' })).toMatchObject({ waiting: true })
    const found = await play(b, 'match', { control: '7+3' })
    expect(found.game).toMatchObject({ rated: true, status: 'active', initial_ms: 420_000, increment_ms: 3000 })
    const other = await play(a, 'match', { control: '7+3' })
    expect(other.game.id).toBe(found.game.id)
    expect([found.game.white, found.game.black].sort()).toEqual([a.id, b.id].sort())
    // Asking again returns to the same game instead of starting another.
    expect((await play(b, 'match', { control: '7+3' })).game.id).toBe(found.game.id)
    await play(c, 'leave')
    expect(sql(`select count(*) from private.seeks where player = '${c.id}'`)).toBe('0')
  })

  it('leaving right after being paired cancels the game, so nobody waits for a ghost', async () => {
    const [a, b] = [await newPlayer(), await newPlayer()]
    await play(a, 'match', { control: '13+1' })
    const { game } = await play(b, 'match', { control: '13+1' })
    await play(a, 'leave')
    const { data } = await b.client.from('games').select('status, reason').eq('id', game.id).single()
    expect(data).toEqual({ status: 'finished', reason: 'aborted' })
    expect(await play(b, 'match', { control: '13+1' })).toMatchObject({ waiting: true })
    await play(b, 'leave')
  })

  it('prefers the nearest rating and widens the range as people wait', async () => {
    const [low, near, far] = [await newPlayer(), await newPlayer(), await newPlayer()]
    sql(`update public.players set rating = 1290 where id = '${near.id}'; update public.players set rating = 1700 where id = '${far.id}'`)
    expect(await play(far, 'match', { control: '9+9' })).toMatchObject({ waiting: true })
    expect(await play(near, 'match', { control: '9+9' })).toMatchObject({ waiting: true })
    const found = await play(low, 'match', { control: '9+9' })
    expect([found.game.white, found.game.black]).toContain(near.id)
    const second = await newPlayer()
    expect(await play(second, 'match', { control: '9+9' })).toMatchObject({ waiting: true })
    sql(`update private.seeks set created_at = now() - interval '17 seconds', seen_at = now() where player = '${far.id}'`)
    expect((await play(second, 'match', { control: '9+9' })).game.rated).toBe(true)
  })

  it('moves ratings by the same formula the app uses', async () => {
    const [a, b] = [await newPlayer(), await newPlayer()]
    sql(`update public.players set rating = 1450, rated_games = 40 where id = '${a.id}'; update public.players set rating = 1390 where id = '${b.id}'`)
    await play(a, 'match', { control: '11+1' })
    const { game } = await play(b, 'match', { control: '11+1' })
    const sides = { white: game.white === a.id ? a : b, black: game.white === a.id ? b : a }
    await run(sides, game, 'f2f3 e7e5 g2g4 d8h4')
    const rating = (player: Player) => Number(sql(`select rating from public.players where id = '${player.id}'`))
    const won = sides.black
    expect(rating(a)).toBe(nextRating(1450, 1390, won === a ? 1 : 0, 40))
    expect(rating(b)).toBe(nextRating(1390, 1450, won === b ? 1 : 0, 0))
    const { data } = await a.client.from('games').select('white_change, black_change').eq('id', game.id).single()
    expect(data?.black_change).toBeGreaterThan(0)
    expect(data?.white_change).toBeLessThan(0)
  })

  it('canceled games never change a rating', async () => {
    const [a, b] = [await newPlayer(), await newPlayer()]
    await play(a, 'match', { control: '12+1' })
    const { game } = await play(b, 'match', { control: '12+1' })
    await play(a, 'resign', { game: game.id })
    expect(sql(`select string_agg(rating::text, ',') from public.players where id in ('${a.id}', '${b.id}')`)).toBe('1200,1200')
  })
})

describe('live updates', () => {
  const listen = async (player: Player, game: string) => {
    const events: { event: string; payload: Record<string, unknown> }[] = []
    await player.client.realtime.setAuth(player.token)
    const channel = player.client.channel(`game:${game}`, { config: { private: true } })
    for (const event of ['UPDATE', 'say', 'fake']) {
      channel.on('broadcast', { event }, (message) => events.push({ event, payload: message['payload'] as Record<string, unknown> }))
    }
    const status = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve('TIMEOUT'), 8000)
      channel.subscribe((state) => {
        if (state === 'SUBSCRIBED' || state === 'CHANNEL_ERROR') {
          clearTimeout(timer)
          resolve(state)
        }
      })
    })
    return { status, events, channel }
  }
  const until = async (check: () => boolean, ms = 4000) => {
    const start = Date.now()
    while (!check() && Date.now() - start < ms) await new Promise((resolve) => setTimeout(resolve, 10))
    return Date.now() - start
  }

  it('sends each saved move to both players on a private channel, with the server time', async () => {
    const sides = await pair()
    const [white, black] = [await listen(sides.white, sides.game.id), await listen(sides.black, sides.game.id)]
    expect([white.status, black.status]).toEqual(['SUBSCRIBED', 'SUBSCRIBED'])
    await run(sides, sides.game, 'e2e4')
    await until(() => white.events.length > 0 && black.events.length > 0)
    for (const { events } of [white, black]) {
      const record = events[0]?.payload['record'] as GameRow
      expect(record).toMatchObject({ moves: 'e2e4', ply: 1 })
      expect(Math.abs(Date.parse(record.updated_at) - Date.now())).toBeLessThan(5000)
    }
  })

  it('strangers cannot listen, and players cannot send fake moves', async () => {
    const sides = await pair()
    const stranger = await newPlayer()
    expect((await listen(stranger, sides.game.id)).status).not.toBe('SUBSCRIBED')
    const [white, black] = [await listen(sides.white, sides.game.id), await listen(sides.black, sides.game.id)]
    expect(white.status).toBe('SUBSCRIBED')
    await white.channel.send({ type: 'broadcast', event: 'fake', payload: { record: { moves: 'e2e4 e7e5 d1h5' } } })
    await white.channel.send({ type: 'broadcast', event: 'UPDATE', payload: { record: { status: 'finished', winner: 'w' } } })
    await new Promise((resolve) => setTimeout(resolve, 1200))
    expect(black.events).toEqual([])
    await play(sides.white, 'say', { game: sides.game.id, message: 'luck' })
    await until(() => black.events.length > 0)
    expect(black.events).toMatchObject([{ event: 'say', payload: { from: 'w', message: 'luck' } }])
  })
})

describe('accounts', () => {
  it('turns a guest into an account, keeps its games, and signs in elsewhere', async () => {
    const sides = await pair()
    const name = `ada_${Date.now().toString(36)}`
    const made = await send('account', sides.white.token, { action: 'register', username: name, password: 'correct horse battery' })
    expect(made.status).toBe(200)
    const elsewhere = createClient(URL, KEY, { auth: { persistSession: false } })
    const { data, error } = await elsewhere.auth.signInWithPassword({ email: made['email'] as string, password: 'correct horse battery' })
    expect(error).toBeNull()
    expect(data.user?.id).toBe(sides.white.id)
    expect((await elsewhere.from('games').select('id')).data?.map((row) => row.id)).toContain(sides.game.id)
    const other = await newPlayer()
    expect((await send('account', other.token, { action: 'register', username: name.toUpperCase(), password: 'another password' })).refusal).toBe('taken')
    expect((await send('account', other.token, { action: 'register', username: 'x', password: 'another password' })).refusal).toBe('bad-request')
    expect((await send('account', other.token, { action: 'register', username: 'fine_name', password: 'short' })).refusal).toBe('bad-request')
  })

  it('a new password replaces the old one and ends every session, and guests have none to change', async () => {
    const player = await newPlayer()
    expect((await send('account', player.token, { action: 'password', password: 'brand new password' })).refusal).toBe('bad-request')
    const name = `key_${Date.now().toString(36)}`
    const { email } = (await send('account', player.token, { action: 'register', username: name, password: 'correct horse battery' })) as unknown as { email: string }
    const signIn = async (password: string) => {
      const client = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
      return (await client.auth.signInWithPassword({ email, password })).data.session
    }
    const [here, lost] = [await signIn('correct horse battery'), await signIn('correct horse battery')]
    expect((await send('account', here!.access_token, { action: 'password', password: 'short' })).refusal).toBe('bad-request')
    expect((await send('account', here!.access_token, { action: 'password', password: 'brand new password' })).status).toBe(200)
    expect(await signIn('correct horse battery')).toBeNull()
    expect(await signIn('brand new password')).not.toBeNull()
    // The lost phone can't touch the account any more, even while its old token looks valid.
    for (const action of ['password', 'delete']) expect((await send('account', lost!.access_token, { action, password: 'mine now, all mine' })).refusal).toBe('signed-out')
    expect(sql(`select count(*) from public.players where username = '${name}'`)).toBe('1')
  })

  it('creates a guest without anonymous sign-in, but only so many per address', async () => {
    const from = { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250)}, 1.1.1.1` }
    const guest = await send('account', null, { action: 'guest' }, from)
    const client = createClient(URL, KEY, { auth: { persistSession: false } })
    const { data } = await client.auth.signInWithPassword({ email: guest['email'] as string, password: guest['password'] as string })
    expect(data.user).not.toBeNull()
    expect((await client.from('players').select('name').eq('id', data.user!.id).single()).data?.name).toMatch(/^Guest \d{4}$/)
    sql(`update private.guest_limits set count = 30`)
    expect(await send('account', null, { action: 'guest' }, from)).toMatchObject({ status: 429, refusal: 'too-many' })
    sql('delete from private.guest_limits')
  })

  it('deleting an account removes its data and leaves the opponent their game', async () => {
    const sides = await pair()
    await run(sides, sides.game, 'f2f3 e7e5 g2g4 d8h4')
    // Registering ends the guest's session, so the account signs in like the app does.
    const { email } = (await register(sides.white)) as unknown as { email: string }
    const { data: opened } = await sides.white.client.auth.signInWithPassword({ email, password: 'correct horse battery' })
    expect((await sides.white.client.from('player_data').insert({ player: sides.white.id, key: 'theme', data: {} })).error).toBeNull()
    expect((await send('account', opened.session!.access_token, { action: 'delete' })).status).toBe(200)
    expect(sql(`select count(*) from public.players where id = '${sides.white.id}'`)).toBe('0')
    expect(sql(`select count(*) from public.player_data where player = '${sides.white.id}'`)).toBe('0')
    const { data } = await sides.black.client.from('games').select('white, moves').eq('id', sides.game.id).single()
    expect(data).toEqual({ white: null, moves: 'f2f3 e7e5 g2g4 d8h4' })
  })
})
