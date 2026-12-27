import { removeKey } from '../state/storage.ts'
import { useGame } from '../state/game-store.ts'
import { clearCurrent, dropFromArchive, readArchive } from '../state/archive.ts'
import { useSettings } from '../state/settings.ts'
import { keepPhoto } from '../social/photo.ts'
import { forgetAccount, rememberAccount, useAccount } from './account-state.ts'
import { OnlineError, account, forgetSession, supabase } from './client.ts'
import { loadIdentity, useIdentity } from './identity.ts'

export const USERNAME = /^[a-z0-9_]{3,20}$/
export const PASSWORD_MIN = 8

/** What is wrong with a password, or null. The server counts bytes, and Hebrew or Arabic letters take two. */
export const passwordProblem = (password: string): string | null =>
  password.length < PASSWORD_MIN
    ? `Passwords have at least ${PASSWORD_MIN} characters.`
    : new TextEncoder().encode(password).length > 72
      ? 'That password is too long. Try a shorter one.'
      : null

/** What someone types becomes a user name as far as possible: small letters, and no spaces. */
export const tidyUsername = (text: string): string => text.toLowerCase().replace(/\s+/g, '_')

const addressOf = (username: string) => `${username}@players.boxwood.invalid`

/** Signs in on the server. Resolves with the player, or null if the name and password don't match. */
const open = async (username: string, password: string): Promise<string | null> => {
  let error: { status?: number | undefined } | null
  let player: string | undefined
  try {
    const answer = await (await supabase()).auth.signInWithPassword({ email: addressOf(username), password })
    error = answer.error
    player = answer.data.user?.id
  } catch {
    throw new OnlineError('offline')
  }
  if (player && !error) return player
  if (error?.status === 400) return null
  if (error?.status === 429) throw new Error('Too many tries. Wait a minute, then try again.')
  throw new OnlineError('offline')
}

/** Turns this device's guest into an account. Its online games and rating come along. */
export const register = async (username: string, password: string): Promise<'created' | 'signed-in'> => {
  const name = username.trim().toLowerCase()
  try {
    await account('register', { username: name, password })
  } catch (error) {
    // It may be taken by this very person: an earlier try went through, but its answer got lost on the way.
    const mine = error instanceof OnlineError && error.refusal === 'taken' ? await open(name, password) : null
    if (!mine) throw error
    await finish(name, mine)
    return 'signed-in'
  }
  // The guest's session ends when its sign-in details change, so sign in again with the new ones.
  const player = await open(name, password)
  if (!player) throw new OnlineError('server')
  await finish(name, player)
  return 'created'
}

export const signIn = async (username: string, password: string): Promise<void> => {
  const name = username.trim().toLowerCase()
  const player = await open(name, password)
  if (!player) throw new Error("That user name and password don't match.")
  await finish(name, player)
}

/** From here on the sign-in has worked. If the connection drops now, the rest catches up by itself. */
const finish = async (username: string, player: string) => {
  rememberAccount(username)
  useIdentity.setState({ me: null })
  const settle = async () => {
    await loadIdentity().catch(() => {})
    const { startSync } = await import('./sync.ts')
    await startSync(player)
  }
  // Usually the games are here before the window closes. On a slow connection they arrive a little later.
  await Promise.race([settle().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 8000))])
}

/** Other devices have to sign in again with the new password. */
export const changePassword = async (password: string): Promise<void> => {
  const { username } = useAccount.getState()
  if (!username) return
  await account('password', { password })
  if (!(await open(username, password))) throw new OnlineError('server')
}

const PRIVATE = ['stats', 'puzzles', 'learn', 'days', 'trophies', 'fixed', 'online', 'deleted', 'shared'].map((name) => `boxwood.${name}`)

/**
 * Signs out. The account's games, progress, name and picture leave this device once they are safe on the server, so the
 * next person starts fresh. Resolves with false if the server can't be reached: then nothing has happened yet.
 * With `keep`, everything stays here.
 */
export const signOut = async (keep = false): Promise<boolean> => {
  const { saveEverything, stopSync } = await import('./sync.ts')
  const safe = keep ? null : await saveEverything()
  if (!keep && !safe) return false
  stopSync()
  await forgetSession()
  if (safe) {
    useGame.setState({ live: null, viewPly: null })
    clearCurrent()
    for (const key of PRIVATE) removeKey(key)
    useSettings.getState().set({ name: '', avatar: 'pawn' })
    keepPhoto(null)
    for (const game of (await readArchive()) ?? []) if (game.mode === 'online' || !game.ply || safe.has(game.id)) await dropFromArchive(game.id)
  }
  // Last, because other open tabs start again when they see this.
  forgetAccount()
  useIdentity.setState({ me: null })
  return true
}

/** Deletes the account and everything stored with it on the server. What is on this device stays. */
export const deleteAccount = async (): Promise<void> => {
  await account('delete')
  const { stopSync } = await import('./sync.ts')
  stopSync()
  await forgetSession()
  forgetAccount()
  useIdentity.setState({ me: null })
}
