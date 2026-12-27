// Guests, accounts and deleting an account. Accounts use a user name and a password, with no email,
// so the game stores nothing that identifies a person.
import { Refused, admin, call, ownerFrom, playerFrom, serve } from '../_shared/server.ts'

/** Accounts need an address inside Supabase. Nothing is ever sent to it. */
const addressOf = (username: string) => `${username}@players.boxwood.invalid`

const readPassword = (value: unknown): string => {
  if (typeof value !== 'string' || value.length < 8 || new TextEncoder().encode(value).length > 72) throw new Refused('bad-request', 400)
  return value
}

const readName = (value: unknown): string => {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!/^[a-z0-9_]{3,20}$/.test(name)) throw new Refused('bad-request', 400)
  return name
}

/** The visitor's address, scrambled, because it is only used for counting. */
const visitor = async (request: Request): Promise<string> => {
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`boxwood:${address}`))
  return [...new Uint8Array(digest)].slice(0, 12).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const actions: Record<string, (body: Record<string, unknown>, request: Request) => Promise<unknown>> = {
  /**
   * Makes a guest for projects where Supabase's own anonymous sign-in is switched off.
   * The app checks that first and only comes here if it has to.
   */
  async guest(_body, request) {
    if (!(await call<boolean>('server_allow_guest', { p_address: await visitor(request) }))) throw new Refused('too-many', 429)
    const email = `guest-${crypto.randomUUID()}@guests.boxwood.invalid`
    const password = `${crypto.randomUUID()}${crypto.randomUUID()}`
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { guest: true } })
    if (error) throw error
    return { email, password }
  },

  /** Turns the guest who is asking into an account. Their games and rating come along. */
  async register(body, request) {
    const player = await playerFrom(request)
    const username = readName(body['username'])
    const password = readPassword(body['password'])
    const { data: current } = await admin.from('players').select('username').eq('id', player).single()
    if (current?.username) throw new Refused('taken', 409)
    // The unique user name is claimed first, so two people can't register it at once.
    const { error: claimed } = await admin.from('players').update({ username, name: username }).eq('id', player)
    if (claimed) throw new Refused('taken', 409)
    const { error } = await admin.auth.admin.updateUserById(player, {
      email: addressOf(username),
      password,
      email_confirm: true,
      app_metadata: { guest: false },
    })
    if (error) {
      await admin.from('players').update({ username: null }).eq('id', player)
      if (error.code === 'email_exists') throw new Refused('taken', 409)
      throw error
    }
    return { email: addressOf(username) }
  },

  /** Sets a new password. Every device has to sign in again with it, so a lost phone can be shut out. */
  async password(body, request) {
    const player = await ownerFrom(request)
    const password = readPassword(body['password'])
    const { data: current } = await admin.from('players').select('username').eq('id', player).single()
    if (!current?.username) throw new Refused('bad-request', 400)
    const { error } = await admin.auth.admin.updateUserById(player, { password })
    if (error) throw error
    return { ok: true }
  },

  /** Deletes the account and everything stored with it. Opponents keep their games, without the link to this player. */
  async delete(_body, request) {
    const player = await ownerFrom(request)
    const { error } = await admin.auth.admin.deleteUser(player)
    if (error) throw error
    return { ok: true }
  },
}

serve(async (body, request) => {
  const action = body['action']
  if (typeof action !== 'string' || !Object.hasOwn(actions, action)) throw new Refused('bad-request', 400)
  return await (actions[action] as (typeof actions)[string])(body, request)
})
