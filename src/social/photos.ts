import { useEffect } from 'react'
import { create } from 'zustand'
import { supabase } from '../online/client.ts'
import type { Card } from './api.ts'
import { isPhoto, usePhoto } from './photo.ts'
import { useSocial } from './social-store.ts'

// Photos of friends. They are loaded once, when a page shows them, and only the server decides who gets to see one.

const usePhotos = create<Record<string, { at: number; image: string | null }>>(() => ({}))

let wanted = new Map<string, number>()
let timer = 0

const load = async () => {
  const list = wanted
  wanted = new Map()
  try {
    const { data, error } = await (await supabase()).from('photos').select('player, image').in('player', [...list.keys()])
    if (error) return
    const found = new Map((data as { player: string; image: string }[]).map((row) => [row.player, row.image]))
    usePhotos.setState(Object.fromEntries([...list].map(([id, at]) => [id, { at, image: isPhoto(found.get(id)) ? (found.get(id) as string) : null }])))
  } catch {
    // The picture that comes with the app is there already.
  }
}

const want = (id: string, at: number) => {
  wanted.set(id, at)
  clearTimeout(timer)
  timer = window.setTimeout(() => void load(), 20)
}

/** A friend's photo, or your own. Null while it isn't here, and for everyone who has none. */
export const usePhotoOf = (card: Pick<Card, 'id' | 'photo'> | null | undefined): string | null => {
  const id = card?.id ?? null
  const at = card?.photo ?? null
  const mine = useSocial((state) => id !== null && state.data?.me.id === id)
  const own = usePhoto((state) => state.photo)
  const known = usePhotos((state) => (id ? state[id] : undefined))
  const missing = !mine && id !== null && at !== null && known?.at !== at
  useEffect(() => {
    if (missing) want(id, at)
  }, [missing, id, at])
  if (mine) return own?.image ?? null
  return at === null ? null : (known?.image ?? null)
}
