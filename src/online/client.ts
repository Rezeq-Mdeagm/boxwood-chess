import type { Session, SupabaseClient } from '@supabase/supabase-js'
import type { Color, GameRow, Refusal } from '../core/index.ts'
import { removeKey } from '../state/storage.ts'
import { endAccount } from './account-state.ts'

const URL = import.meta.env['VITE_SUPABASE_URL'] as string | undefined
const KEY = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] as string | undefined
export const FUNCTIONS = (import.meta.env['VITE_FUNCTIONS_URL'] as string | undefined) ?? `${URL}/functions/v1`

/** False when the app was built without a server. Everything else still works. */
export const hasServer = Boolean(URL && KEY)

export const SESSION_KEY = 'boxwood.session'

let client: Promise<SupabaseClient> | null = null

/** The Supabase library is only downloaded when someone goes online or has signed in before. */
export const supabase = (): Promise<SupabaseClient> => {
  client ??= import('@supabase/supabase-js')
    .then(({ createClient }) =>
      createClient(URL as string, KEY as string, {
        auth: { storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        // The worker keeps the connection alive while the tab is in the background, where normal timers slow down.
        realtime: { worker: true, heartbeatIntervalMs: 15_000 },
      }),
    )
    .catch((error: unknown) => {
      client = null
      throw error
    })
  return client
}

/** Whether this device has a guest or an account, without loading anything. */
export const hasSession = (): boolean => {
  try {
    return Boolean(localStorage.getItem(SESSION_KEY))
  } catch {
    return false
  }
}

export class OnlineError extends Error {
  override name = 'OnlineError'
  readonly refusal: Refusal | 'offline'
  /** The game as the server has it, when the server sent it along. */
  readonly timed: Timed | null
  constructor(refusal: Refusal | 'offline', timed: Timed | null = null) {
    super(MESSAGES[refusal])
    this.refusal = refusal
    this.timed = timed
  }
}

const MESSAGES: Record<Refusal | 'offline', string> = {
  offline: "Can't reach the server. Check your connection.",
  'bad-request': "The server didn't understand that. Reload the page and try again.",
  'signed-out': 'Your session has ended. Reload the page to continue.',
  missing: "This game doesn't exist. The link may have expired.",
  full: 'This game already has two players.',
  'not-playing': "You aren't playing in this game.",
  'not-started': "Your friend hasn't joined yet.",
  finished: 'This game is over.',
  'out-of-turn': "It isn't your turn.",
  'wrong-ply': 'The game has moved on.',
  illegal: "That move isn't legal.",
  'out-of-time': 'Your time ran out.',
  'still-running': 'The clock is still running.',
  'still-here': 'The other player is still here.',
  'too-soon': 'Give it a moment, then try again.',
  taken: 'That name is taken. Try another one.',
  'too-many': 'Too many new players from your network. Try again in an hour.',
  server: 'Something went wrong on the server. Try again.',
}

export interface Timed {
  game: GameRow
  /** The server's clock, in milliseconds. */
  now: number
}

export interface Me {
  id: string
  token: string
}

/** Whether the project lets people in without an account by itself. Asking first keeps a refused sign-in out of the way. */
const letsGuestsIn = async (): Promise<boolean> => {
  try {
    const response = await fetch(`${URL}/auth/v1/settings`, { headers: { apikey: KEY as string }, signal: AbortSignal.timeout(6000) })
    const settings = (await response.json()) as { external?: { anonymous_users?: boolean } }
    return Boolean(settings.external?.anonymous_users)
  } catch {
    return false
  }
}

/** Who this device is signed in as, or null when nobody is. Fails without a connection, because then there is no telling. */
export const currentPlayer = async (): Promise<Me | null> => {
  let session: Session | null = null
  try {
    session = (await (await supabase()).auth.getSession()).data.session
  } catch {
    throw new OnlineError('offline')
  }
  if (session) return { id: session.user.id, token: session.access_token }
  // It is still stored, so it couldn't be renewed right now. That is a bad connection, not the end of the session.
  if (hasSession()) throw new OnlineError('offline')
  return null
}

let entering: Promise<Me> | null = null

/** The player on this device. Creates a guest the first time, with nothing to fill in. */
export const enter = (): Promise<Me> => {
  entering ??= (async () => {
    const known = await currentPlayer()
    if (known) return known
    // If this device had an account, its session is over. The player hears about it, and can still play as a guest.
    endAccount()
    const api = await supabase()
    let session = (await letsGuestsIn()) ? (await api.auth.signInAnonymously()).data.session : null
    if (!session) {
      // Anonymous sign-in is switched off in this project, so the server function makes the guest.
      const made = await post<{ email: string; password: string }>('account', null, { action: 'guest' })
      session = (await api.auth.signInWithPassword(made)).data.session
    }
    if (!session) throw new OnlineError('offline')
    return { id: session.user.id, token: session.access_token }
  })()
    .catch((error: unknown) => {
      throw error instanceof OnlineError ? error : new OnlineError('offline')
    })
    .finally(() => {
      entering = null
    })
  return entering
}

/** Signs out on this device only. */
export const forgetSession = async (): Promise<void> => {
  try {
    await (await supabase()).auth.signOut({ scope: 'local' })
  } catch {
    // Without a connection the server can't be told.
  }
  // The library keeps the session if the server didn't answer. On this device it is over either way.
  removeKey(SESSION_KEY)
}

const TIMEOUT = 9000

const post = async <T>(
  name: 'play' | 'account',
  token: string | null,
  body: Record<string, unknown>,
  keepalive = false,
): Promise<T> => {
  let response: Response
  try {
    response = await fetch(`${FUNCTIONS}/${name}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: KEY as string,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      keepalive,
      signal: AbortSignal.timeout(TIMEOUT),
    })
  } catch {
    throw new OnlineError('offline')
  }
  const answer = (await response.json().catch(() => null)) as (Partial<Timed> & { refusal?: Refusal }) | null
  if (response.ok && answer) return answer as T
  const timed = answer?.game && answer.now ? { game: answer.game, now: answer.now } : null
  // The account was deleted, or the session can't be renewed. Forget it, so the next try starts fresh.
  if (answer?.refusal === 'signed-out' && token) await forgetSession()
  throw new OnlineError(answer?.refusal ?? (response.status >= 500 ? 'server' : 'bad-request'), timed)
}

// ---- The server's clock ----

let offset = 0
let bestTrip = Infinity
let measuredAt = 0

/** Compares the server's clock with this device's. The quickest round trip gives the best estimate. */
const learnTime = (serverNow: number, sent: number, received: number) => {
  const trip = received - sent
  if (trip > bestTrip * 1.5 && received - measuredAt < 120_000) return
  bestTrip = Math.min(trip, bestTrip)
  measuredAt = received
  offset = serverNow + trip / 2 - received
}

/** Server time minus device time, in milliseconds. */
export const clockOffset = (): number => offset

/** Asks the server to do something with an online game. */
export const play = async <T = Timed>(action: string, body: Record<string, unknown> = {}): Promise<T> => {
  const me = await enter()
  const sent = Date.now()
  try {
    const answer = await post<T>('play', me.token, { action, ...body })
    const { now } = answer as { now?: number }
    if (now) learnTime(now, sent, Date.now())
    return answer
  } catch (error) {
    if (error instanceof OnlineError && error.timed) learnTime(error.timed.now, sent, Date.now())
    throw error
  }
}

export interface Invite {
  open: boolean
  from: string | null
  color: Color
  initial_ms: number | null
  increment_ms: number | null
}

/** Opens a friend link. Players of the game get the game, everyone else gets the invitation. */
export const look = async (code: string): Promise<{ invite: Invite } | Timed> => {
  const token = hasSession() ? (await enter()).token : null
  return post<{ invite: Invite } | Timed>('play', token, { action: 'look', code })
}

/** Stops looking for an opponent, even while the page is closing. */
export const leaveQueue = async (): Promise<void> => {
  if (!hasSession()) return
  const me = await enter()
  await post('play', me.token, { action: 'leave' }, true).catch(() => {})
}

export const account = async <T>(action: string, body: Record<string, unknown> = {}): Promise<T> => {
  const me = await enter()
  return post<T>('account', me.token, { action, ...body })
}

/** "I'm still here". Also says how long the other player has been silent, in seconds. */
export const beat = async (game: string): Promise<number | null> => {
  const api = await supabase()
  const sent = Date.now()
  const { data, error } = await api.rpc('beat', { p_game: game })
  if (error || !data) return null
  const { now, silence } = data as { now: number; silence: number | null }
  learnTime(now, sent, Date.now())
  return silence
}

export const fetchGame = async (id: string): Promise<GameRow | null> => {
  const api = await supabase()
  await enter()
  const { data, error } = await api.from('games').select('*').eq('id', id).maybeSingle()
  if (error) throw new OnlineError('offline')
  return data as GameRow | null
}
