import { useEffect, useState } from 'react'
import { MOVE_LABELS, opposite } from '../core/index.ts'
import type { Color, MoveLabel } from '../core/index.ts'
import { gameStats } from '../progress/game-stats.ts'
import { digestedGames, useTrophies } from '../progress/trophy-store.ts'
import { usePuzzles } from '../puzzles/puzzle-store.ts'
import { useLearn } from '../learn/learn-store.ts'
import { needsReview } from '../review/queue.ts'
import { onArchiveChange } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { useStats } from '../state/stats.ts'
import { average } from '../stats/numbers.ts'
import type { PastGame, Tally } from './api.ts'
import { makePublicStats, readPublicStats } from './public-stats.ts'
import type { PublicStats } from './public-stats.ts'

// How you and another player do against each other.

/** The games saved on this device, as they change. Null while they load. */
export const useSavedGames = (): SavedGame[] | null => {
  const [games, setGames] = useState<SavedGame[] | null>(null)
  useEffect(() => {
    let current = true
    const load = () =>
      void digestedGames().then((list) => {
        if (current) setGames(list)
      })
    load()
    const stop = onArchiveChange(load)
    return () => {
      current = false
      stop()
    }
  }, [])
  return games
}

/** Your own numbers in the same form as everyone else's, so they can stand side by side. */
export const ownStats = (games: readonly SavedGame[]): PublicStats | null =>
  readPublicStats(
    makePublicStats({ games: gameStats(games), puzzles: usePuzzles.getState(), levels: useStats.getState().levels, learn: useLearn.getState(), won: useTrophies.getState().won }),
    null,
  )

/** Half points are written the way chess players do: 2½. */
export const pointsOf = ({ win, draw }: Tally): string => {
  const halves = win * 2 + draw
  return halves === 1 ? '½' : `${Math.floor(halves / 2)}${halves % 2 ? '½' : ''}`
}

/** What the latest games have in common. Null unless the last two ended alike. */
export const lastRun = (games: readonly PastGame[]): { result: 'win' | 'draw' | 'loss'; count: number } | null => {
  const resultOf = (game: PastGame) => (game.winner === null ? 'draw' : game.winner === game.color ? 'win' : 'loss')
  const [first] = games
  if (!first) return null
  const result = resultOf(first)
  const end = games.findIndex((game) => resultOf(game) !== result)
  const count = end < 0 ? games.length : end
  return count > 1 ? { result, count } : null
}

export interface SideStats {
  accuracy: number | null
  labels: Record<MoveLabel, number>
}

export interface TogetherStats {
  /** Games that have been reviewed. */
  reviewed: number
  /** Ids of those that could be. */
  open: string[]
  mine: SideStats
  theirs: SideStats
}

/** What the engine says about the games two players had, from the reviews on this device. */
export const togetherStats = (saved: readonly SavedGame[], games: readonly PastGame[]): TogetherStats => {
  const ids = new Set(games.map((game) => game.id))
  const list = saved.filter((game) => ids.has(game.id) && game.human)
  const counted = list.filter((game) => game.summary?.labels)
  const side = (pick: (me: Color) => Color): SideStats => {
    const values = counted.flatMap((game) => {
      const accuracy = game.summary?.accuracy[pick(game.human as Color)]
      return typeof accuracy === 'number' ? [accuracy] : []
    })
    return {
      accuracy: values.length ? Math.round(average(values)) : null,
      labels: Object.fromEntries(MOVE_LABELS.map((label) => [label, counted.reduce((sum, game) => sum + (game.summary?.labels?.[pick(game.human as Color)][label] ?? 0), 0)])) as Record<MoveLabel, number>,
    }
  }
  return { reviewed: counted.length, open: list.filter(needsReview).map((game) => game.id), mine: side((me) => me), theirs: side(opposite) }
}
