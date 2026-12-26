import { useEffect, useMemo, useState } from 'react'
import { findOpening } from '../core/index.ts'
import type { Game, Opening, OpeningBook } from '../core/index.ts'

let book: OpeningBook | null = null
let loading: Promise<OpeningBook | null> | null = null

export const loadBook = (): Promise<OpeningBook | null> => {
  loading ??= fetch('/openings.json')
    .then((response) => (response.ok ? (response.json() as Promise<OpeningBook>) : null))
    .then((loaded) => (book = loaded))
    .catch(() => {
      // Offline before the list was saved. Try again next time.
      loading = null
      return null
    })
  return loading
}

/** The list of openings, once something needs it. */
export const useBook = (needed = true): OpeningBook | null => {
  const [ready, setReady] = useState(book)
  useEffect(() => {
    if (!needed || ready) return
    let current = true
    void loadBook().then((loaded) => {
      if (current && loaded) setReady(loaded)
    })
    return () => {
      current = false
    }
  }, [needed, ready])
  return ready
}

/** The name of the opening on the board. The list loads after the first move, so it never slows a game down. */
export const useOpening = (game: Game, ply: number): Opening | null => {
  const ready = useBook(ply > 0)
  const key = game.fenAt(ply)
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (ready && ply > 0 ? findOpening(ready, game, ply) : null), [ready, key, ply])
}
