import { create } from 'zustand'
import { useLearn } from '../learn/learn-store.ts'
import { kindTotals } from '../puzzles/library.ts'
import { TIER_NAMES } from '../puzzles/categories.ts'
import { usePuzzles } from '../puzzles/puzzle-store.ts'
import { signal } from '../sound/play.ts'
import { showToast } from '../state/announce.ts'
import { listArchive, saveToArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { useStats } from '../state/stats.ts'
import { readJson, writeJson } from '../state/storage.ts'
import { Game } from '../core/index.ts'
import { summarize } from '../review/summary.ts'
import { loadBook } from '../ui/use-opening.ts'
import { digestOf } from './digest.ts'
import { gameStats } from './game-stats.ts'
import type { GameStats } from './game-stats.ts'
import { TROPHIES, progressTo } from './trophies.ts'
import type { TrophyGroup, TrophyState } from './trophies.ts'

export interface Won {
  step: number
  at: number
}

const KEY = 'boxwood.trophies'

const clean = (saved: unknown): Record<string, Won> => {
  if (!saved || typeof saved !== 'object') return {}
  return Object.fromEntries(
    Object.entries(saved as Record<string, Partial<Won> | null>).flatMap(([id, entry]) => {
      const trophy = TROPHIES.find((candidate) => candidate.id === id)
      if (!trophy || typeof entry?.step !== 'number' || typeof entry.at !== 'number') return []
      return [[id, { step: Math.max(0, Math.min(trophy.goals.length, Math.floor(entry.step))), at: entry.at }]]
    }),
  )
}

export const useTrophies = create<{ won: Record<string, Won> }>(() => ({ won: clean(readJson(KEY)) }))

/** Brings trophies from an account and from this device together. */
export const mergeTrophies = (other: unknown): void => {
  const won = { ...useTrophies.getState().won }
  for (const [id, entry] of Object.entries(clean(other))) if (entry.step > (won[id]?.step ?? 0)) won[id] = entry
  useTrophies.setState({ won })
  writeJson(KEY, won)
}

const breathe = () => new Promise((resolve) => setTimeout(resolve, 0))

/** All saved games. Those that haven't been read for the statistics yet are read now, a few at a time. */
export const digestedGames = async (onProgress?: (done: number, all: number) => void): Promise<SavedGame[]> => {
  const games = await listArchive()
  // Reviews from older versions didn't count every kind of move yet.
  const uncounted = (game: SavedGame) => Boolean(game.review && !game.summary?.labels)
  const open = games.filter((game) => game.outcome && (!game.digest || uncounted(game)))
  if (!open.length) return games
  const book = await loadBook()
  // Without the list of openings, for example offline, nothing is stored, so it can be done properly later.
  const found = new Map<string, SavedGame>()
  let since = performance.now()
  for (const [index, game] of open.entries()) {
    try {
      const summary = game.review && uncounted(game) ? { summary: summarize(Game.fromPgn(game.pgn), game.review, book) } : {}
      const digested = { ...game, digest: game.digest ?? digestOf(game, book), ...summary }
      found.set(game.id, digested)
      if (book) await saveToArchive(digested, true)
    } catch {
      // A game that can't be read says nothing. It stays in the list as it is.
    }
    if (performance.now() - since > 24) {
      onProgress?.(index + 1, open.length)
      await breathe()
      since = performance.now()
    }
  }
  return games.map((game) => found.get(game.id) ?? game)
}

const NO_GAMES = gameStats([])

export const trophyState = (games: GameStats = NO_GAMES): TrophyState => ({
  puzzles: usePuzzles.getState(),
  totals: kindTotals(),
  levels: useStats.getState().levels,
  learn: useLearn.getState(),
  games,
})

/** Notes every trophy that has been reached since the last look. Returns the new ones. */
export const settleTrophies = (state: TrophyState, groups: readonly TrophyGroup[] = ['games', 'puzzles', 'learn'], now = Date.now()) => {
  const won = { ...useTrophies.getState().won }
  const fresh = TROPHIES.filter((trophy) => groups.includes(trophy.group)).flatMap((trophy) => {
    const kept = won[trophy.id]?.step ?? 0
    const progress = progressTo(trophy, state, kept)
    if (progress.step <= kept) return []
    won[trophy.id] = { step: progress.step, at: now }
    return [progress]
  })
  if (fresh.length) {
    useTrophies.setState({ won })
    writeJson(KEY, won)
  }
  return fresh
}

/** Looks for new trophies in one part of the app, and celebrates them. */
export const checkTrophies = async (group: TrophyGroup, wait = 900): Promise<void> => {
  const games = group === 'games' ? gameStats(await digestedGames()) : NO_GAMES
  const fresh = settleTrophies(trophyState(games), [group])
  if (!fresh.length) return
  window.setTimeout(() => {
    signal('medal')
    showToast(fresh.length === 1 && fresh[0] ? `${TIER_NAMES[fresh[0].tier]} trophy: ${fresh[0].trophy.name}` : `${fresh.length} new trophies`)
  }, wait)
}
