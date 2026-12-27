import { create } from 'zustand'
import { showToast } from '../state/announce.ts'
import { readJson, removeKey, writeJson } from '../state/storage.ts'

// Which account this device belongs to. Known right away, before anything online has loaded.

const KEY = 'boxwood.account'

interface AccountState {
  username: string | null
  /** The server doesn't accept this device's sign-in any more, for example after a new password. */
  ended: boolean
}

const read = (): AccountState => {
  const saved = readJson<Partial<AccountState>>(KEY)
  return typeof saved?.username === 'string' ? { username: saved.username, ended: Boolean(saved.ended) } : { username: null, ended: false }
}

export const useAccount = create<AccountState>(read)

const change = (next: AccountState) => {
  if (next.username) writeJson(KEY, next)
  else removeKey(KEY)
  useAccount.setState(next)
}

export const rememberAccount = (username: string): void => change({ username, ended: false })

export const forgetAccount = (): void => change({ username: null, ended: false })

/** The sign-in is over without the player asking for it. Nothing on the device is lost, but they should know. */
export const endAccount = (): void => {
  const { username, ended } = read()
  // Signed out on purpose, in another tab.
  if (!username) return useAccount.setState({ username: null, ended: false })
  if (ended) return
  change({ username, ended: true })
  showToast(`You've been signed out of ${username}. Sign in again on your profile.`)
}

/** Whether everything on this device has reached the account. */
export const useSaved = create<{ state: 'unknown' | 'saved' | 'waiting' }>(() => ({ state: 'unknown' }))

// Another tab signed in or out. What this one still holds in memory belongs to someone else now, so it starts again.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return
    const [before, now] = [useAccount.getState(), read()]
    if (before.username !== now.username) location.reload()
    else useAccount.setState(now)
  })
