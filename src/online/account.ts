import { readJson, removeKey, writeJson } from '../state/storage.ts'
import { OnlineError, account, forgetSession, supabase } from './client.ts'
import { loadIdentity, useIdentity } from './identity.ts'

const KEY = 'boxwood.account'

/** The user name signed in on this device, known before anything online has loaded. */
export const savedAccount = (): string | null => readJson<{ username: string }>(KEY)?.username ?? null

export const USERNAME = /^[a-z0-9_]{3,20}$/
export const PASSWORD_MIN = 8

const addressOf = (username: string) => `${username}@players.boxwood.invalid`

/** Turns this device's guest into an account. Its online games and rating come along. */
export const register = async (username: string, password: string): Promise<void> => {
  const name = username.trim().toLowerCase()
  const { email } = await account<{ email: string }>('register', { username: name, password })
  const api = await supabase()
  // The guest's session ends when its sign-in details change, so sign in again with the new ones.
  const { error } = await api.auth.signInWithPassword({ email, password })
  if (error) throw new OnlineError('server')
  await finish(name)
}

export const signIn = async (username: string, password: string): Promise<void> => {
  const name = username.trim().toLowerCase()
  const api = await supabase()
  const { error } = await api.auth.signInWithPassword({ email: addressOf(name), password })
  if (error) throw new Error(error.status === 400 ? "That user name and password don't match." : "Can't reach the server. Check your connection.")
  await finish(name)
}

const finish = async (username: string) => {
  writeJson(KEY, { username })
  useIdentity.setState({ me: null })
  await loadIdentity()
  const { startSync } = await import('./sync.ts')
  await startSync(true)
}

/** Signs out here. Games and settings stay on this device. */
export const signOut = async (): Promise<void> => {
  const { pushNow, stopSync } = await import('./sync.ts')
  await pushNow().catch(() => {})
  stopSync()
  await forgetSession()
  removeKey(KEY)
  useIdentity.setState({ me: null })
}

/** Deletes the account and everything stored with it on the server. */
export const deleteAccount = async (): Promise<void> => {
  await account('delete')
  const { stopSync } = await import('./sync.ts')
  stopSync()
  await forgetSession()
  removeKey(KEY)
  useIdentity.setState({ me: null })
}
