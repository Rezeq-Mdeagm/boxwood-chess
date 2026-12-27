import { useLearn } from '../learn/learn-store.ts'
import { useSaved } from '../online/account-state.ts'
import { OnlineError, supabase } from '../online/client.ts'
import { shareName } from '../online/identity.ts'
import { gameStats } from '../progress/game-stats.ts'
import { digestedGames, useTrophies } from '../progress/trophy-store.ts'
import { usePuzzles } from '../puzzles/puzzle-store.ts'
import { onArchiveChange } from '../state/archive.ts'
import { useSettings } from '../state/settings.ts'
import { useStats } from '../state/stats.ts'
import { readJson, writeJson } from '../state/storage.ts'
import type { Social } from './api.ts'
import { isPhoto, keepPhoto, usePhoto } from './photo.ts'
import { makePublicStats } from './public-stats.ts'

// Tells the server what others may see of an account: name, picture, photo and statistics. Only what changed is sent.

const KEY = 'boxwood.shared'
const NOTHING = 'nothing'

interface Shared {
  player: string
  /** A fingerprint of the statistics as they were last sent. */
  print: string
  /** Something has changed since. */
  open: boolean
}

let changes = 0
const change = () => {
  changes += 1
  const saved = readJson<Shared>(KEY)
  if (saved && !saved.open) writeJson(KEY, { ...saved, open: true })
}

/** Notes everything that could change the statistics. Returns a way to stop. */
export const watchStats = (): (() => void) => {
  const stops = [usePuzzles.subscribe(change), useStats.subscribe(change), useTrophies.subscribe(change), useLearn.subscribe(change), onArchiveChange(change)]
  return () => stops.forEach((stop) => stop())
}

const print = (text: string): string => {
  let hash = 5381
  for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0
  return `${text.length}.${hash}`
}

const update = async (id: string, values: Record<string, unknown>) => {
  const { error } = await (await supabase()).from('players').update(values).eq('id', id)
  if (error) throw new OnlineError('offline')
}

const shareStats = async (me: Social['me'], id: string) => {
  const saved = readJson<Shared>(KEY)
  const mine = saved?.player === id ? saved : null
  if (me.visibility === 'nobody') {
    // Nobody may see them, so the server doesn't need them.
    if (mine?.print === NOTHING) return
    await update(id, { stats: {} })
    writeJson(KEY, { player: id, print: NOTHING, open: true })
    return
  }
  if (mine && !mine.open) return
  const before = changes
  const stats = makePublicStats({
    games: gameStats(await digestedGames()),
    puzzles: usePuzzles.getState(),
    levels: useStats.getState().levels,
    learn: useLearn.getState(),
    won: useTrophies.getState().won,
  })
  const next = print(JSON.stringify(stats))
  if (mine?.print !== next) await update(id, { stats })
  writeJson(KEY, { player: id, print: next, open: changes !== before })
}

/** The server rounds to whole milliseconds, and so does the browser, but not always the same way. */
const sameTime = (a: number, b: number) => Math.abs(a - b) <= 2

/** Keeps the photo the same on every device. Returns when the server saved it, or null when it has none. */
const sharePhoto = async ({ me, now }: Pick<Social, 'me' | 'now'>, id: string): Promise<number | null> => {
  // Right after signing in, the account's photo wins over one that a guest has left here.
  if (me.photo && readJson<Shared>(KEY)?.player !== id && !usePhoto.getState().photo?.at) keepPhoto(null)
  const { photo, gone } = usePhoto.getState()
  const photos = async () => (await supabase()).from('photos')
  if (gone || (photo && !photo.at)) {
    if (photo) {
      const { data, error } = await (await photos()).upsert({ player: id, image: photo.image }).select('updated_at').single()
      if (error) throw new OnlineError('offline')
      const at = Date.parse((data as { updated_at: string }).updated_at)
      if (usePhoto.getState().photo?.image === photo.image) keepPhoto({ image: photo.image, at })
      return at
    }
    if (me.photo) {
      const { error } = await (await photos()).delete().eq('player', id)
      if (error) throw new OnlineError('offline')
    }
    if (usePhoto.getState().gone) keepPhoto(null)
    return null
  }
  // The answer may be from before this device's own change.
  if (photo && now < photo.at) return photo.at
  if (!me.photo) {
    if (photo) keepPhoto(null)
    return null
  }
  if (photo && sameTime(photo.at, me.photo)) return me.photo
  const { data } = await (await photos()).select('image').eq('player', id).maybeSingle()
  const image = (data as { image: string } | null)?.image
  if (isPhoto(image) && usePhoto.getState().photo === photo) keepPhoto({ image, at: me.photo })
  return me.photo
}

let line: Promise<unknown> = Promise.resolve()

/**
 * Sends what others don't know yet. Waits until this device and the account agree, so a fresh device doesn't
 * replace a picture or statistics with its own empty ones. Resolves with what the server has now, if that changed.
 */
export const share = (social: Pick<Social, 'me' | 'now'>): Promise<Partial<Social['me']> | null> => {
  const next = line.then(() => shareOnce(social))
  line = next
  return next
}

const shareOnce = async (social: Pick<Social, 'me' | 'now'>): Promise<Partial<Social['me']> | null> => {
  const { me } = social
  if (!me.id || useSaved.getState().state !== 'saved') return null
  try {
    await shareName()
    const photo = await sharePhoto(social, me.id)
    await shareStats(me, me.id)
    const { avatar } = useSettings.getState()
    return avatar === me.avatar && photo === me.photo ? null : { avatar, photo }
  } catch {
    // It goes along next time.
    return null
  }
}
