import { create } from 'zustand'
import { useSettings } from '../state/settings.ts'
import { endAccount } from './account-state.ts'
import { OnlineError, currentPlayer, enter, hasSession, supabase } from './client.ts'

export interface Identity {
  id: string
  name: string
  avatar: string
  /** Null for guests. */
  username: string | null
  rating: number
  ratedGames: number
  /** When this player first went online. */
  joined: number
}

/** The player on this device as other people see them. Null until they go online. */
export const useIdentity = create<{ me: Identity | null }>(() => ({ me: null }))

export const NAME_LIMIT = 24

/** Tidies a name before it is shown to other people. */
export const cleanName = (text: string): string =>
  text
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_LIMIT)

export const loadIdentity = async (): Promise<Identity> => {
  const [api, { id }] = await Promise.all([supabase(), enter()])
  const { data, error } = await api.from('players').select('id, name, username, avatar, rating, rated_games, created_at').eq('id', id).maybeSingle()
  if (error) throw new OnlineError('offline')
  // Signed in as someone who isn't there any more: the account was deleted on another device.
  if (!data) throw new OnlineError('signed-out')
  const me: Identity = {
    id,
    name: data.name as string,
    avatar: data.avatar as string,
    username: data.username as string | null,
    rating: data.rating as number,
    ratedGames: data.rated_games as number,
    joined: Date.parse(data.created_at as string),
  }
  useIdentity.setState({ me })
  return me
}

/** The same for a page that only shows it. Doesn't make a guest of someone whose session has ended. */
export const peekIdentity = async (): Promise<void> => {
  if (!hasSession()) return
  if (await currentPlayer()) await loadIdentity()
  else endAccount()
}

/** Makes sure the name and picture chosen on this device are the ones others will see. Call it before starting a game. */
export const shareName = async (): Promise<void> => {
  const { name, avatar } = useSettings.getState()
  const me = useIdentity.getState().me ?? (await loadIdentity())
  const wanted = { name: cleanName(name) || me.name, avatar: /^[a-z]{2,16}$/.test(avatar) ? avatar : me.avatar }
  if (wanted.name === me.name && wanted.avatar === me.avatar) return
  const api = await supabase()
  const { error } = await api.from('players').update(wanted).eq('id', me.id)
  if (!error) useIdentity.setState({ me: { ...me, ...wanted } })
}
