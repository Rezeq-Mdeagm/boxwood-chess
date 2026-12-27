import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Refusal } from './core/online.ts'

const env = (name: string): string => Deno.env.get(name) ?? ''

const secretKey = (): string => {
  const legacy = env('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  // Newer projects list their secret keys as JSON.
  const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>
  return keys['default'] ?? Object.values(keys)[0] ?? ''
}

/** Has full access to the database. It never leaves the server. */
export const admin: SupabaseClient = createClient(env('SUPABASE_URL'), secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
})

/** A request the server turns down, with a reason the app can explain. */
export class Refused extends Error {
  readonly refusal: Refusal
  readonly status: number
  /** The current state of the game, so the app can correct itself. */
  readonly extra: Record<string, unknown>
  constructor(refusal: Refusal, status = 409, extra: Record<string, unknown> = {}) {
    super(refusal)
    this.refusal = refusal
    this.status = status
    this.extra = extra
  }
}

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
}

export const reply = (body: unknown, status = 200): Response => Response.json(body, { status, headers: HEADERS })

const tokenFrom = (request: Request) => /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1]

/** Who is asking. Checks the signature of their session. */
export const playerFrom = async (request: Request): Promise<string> => {
  const token = tokenFrom(request)
  if (!token) throw new Refused('signed-out', 401)
  const { data, error } = await admin.auth.getClaims(token)
  const claims = data?.claims
  if (error || !claims?.sub || claims.role !== 'authenticated') throw new Refused('signed-out', 401)
  return claims.sub
}

/** The same for changes to the account itself. Also makes sure the session hasn't been ended, which a signature can't tell. */
export const ownerFrom = async (request: Request): Promise<string> => {
  const player = await playerFrom(request)
  const { data, error } = await admin.auth.getUser(tokenFrom(request))
  if (error || data.user?.id !== player) throw new Refused('signed-out', 401)
  return player
}

/** Runs a database function and fails loudly, so an error is never mistaken for an answer. */
export const call = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await admin.rpc(name, args)
  if (error) throw new Error(`${name}: ${error.message}`)
  return data as T
}

/** Wraps a handler with the parts every function needs: preflight, JSON in and out, and errors. */
export const serve = (handle: (body: Record<string, unknown>, request: Request) => Promise<unknown>): void => {
  Deno.serve(async (request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: HEADERS })
    if (request.method !== 'POST') return reply({ refusal: 'bad-request' }, 405)
    try {
      if (Number(request.headers.get('content-length') ?? 0) > 4096) throw new Refused('bad-request', 413)
      const body: unknown = await request.json().catch(() => null)
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refused('bad-request', 400)
      return reply(await handle(body as Record<string, unknown>, request))
    } catch (error) {
      if (error instanceof Refused) return reply({ refusal: error.refusal, ...error.extra }, error.status)
      console.error(error)
      return reply({ refusal: 'server' }, 500)
    }
  })
}
