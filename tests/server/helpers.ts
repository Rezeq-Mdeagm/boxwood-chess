// What the tests that talk to a running Supabase have in common.
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { GameRow } from '../../src/core/index.ts'

export const URL = process.env['SUPABASE_URL'] ?? 'http://127.0.0.1:54321'
const FUNCTIONS = process.env['FUNCTIONS_URL'] ?? `${URL}/functions/v1`
export const KEY = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
const DB = process.env['DB_URL'] ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

export interface Player {
  id: string
  token: string
  client: SupabaseClient
}
export interface Answer {
  status: number
  refusal?: string
  game: GameRow
  now: number
  [key: string]: unknown
}

export const sql = (query: string): string => execFileSync('psql', [DB, '-qtAc', query], { encoding: 'utf8' }).trim()

/** Everyone made by a test, so they can be removed again. */
export const players: Player[] = []
export const newPlayer = async (): Promise<Player> => {
  const client = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInAnonymously()
  if (error || !data.session) throw error ?? new Error('No session')
  const player = { id: data.session.user.id, token: data.session.access_token, client }
  players.push(player)
  return player
}

export const send = async (name: 'play' | 'account', token: string | null, body: unknown, headers: Record<string, string> = {}): Promise<Answer> => {
  const response = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: JSON.stringify(body),
  })
  return { status: response.status, ...((await response.json()) as object) } as Answer
}
export const play = (player: Player, action: string, body: Record<string, unknown> = {}) => send('play', player.token, { action, ...body })

let names = 0
export const register = (player: Player) =>
  send('account', player.token, {
    action: 'register',
    username: `player_${Date.now().toString(36)}_${(names += 1)}`.slice(0, 20),
    password: 'correct horse battery',
  })
