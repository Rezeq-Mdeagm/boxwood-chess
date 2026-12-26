import type { Color, Outcome } from '../core/index.ts'
import type { SavedGame } from '../state/archive.ts'
import { counts } from './digest.ts'
import type { Feat } from './digest.ts'

export interface Tally {
  win: number
  draw: number
  loss: number
}

export interface OpeningRow extends Tally {
  name: string
}

export interface GameStats extends Tally {
  played: number
  white: Tally
  black: Tally
  computer: number
  online: number
  /** Wins in a row, now and at best. */
  run: number
  bestRun: number
  /** Own moves, over all games. */
  moves: number
  /** From games that have been reviewed, oldest first. */
  accuracy: { at: number; rating: number }[]
  /** Reviewed games of at least 15 moves with 90 or more. */
  sharp: number
  brilliant: number
  endings: { reason: Outcome['reason']; win: number; draw: number; loss: number }[]
  openings: Record<Color, OpeningRow[]>
  feats: Partial<Record<Feat, number>>
}

const tally = (): Tally => ({ win: 0, draw: 0, loss: 0 })
export const total = ({ win, draw, loss }: Tally): number => win + draw + loss

/** Everything the saved games say about how someone plays. */
export const gameStats = (games: readonly SavedGame[]): GameStats => {
  const stats: GameStats = {
    ...tally(),
    played: 0,
    white: tally(),
    black: tally(),
    computer: 0,
    online: 0,
    run: 0,
    bestRun: 0,
    moves: 0,
    accuracy: [],
    sharp: 0,
    brilliant: 0,
    endings: [],
    openings: { w: [], b: [] },
    feats: {},
  }
  const oldestFirst = [...games].filter(counts).sort((a, b) => a.createdAt - b.createdAt)
  const endings = new Map<Outcome['reason'], Tally>()
  const openings: Record<Color, Map<string, Tally>> = { w: new Map(), b: new Map() }
  for (const game of oldestFirst) {
    const me = game.human as Color
    const outcome = game.outcome as Outcome
    const result = outcome.winner === null ? 'draw' : outcome.winner === me ? 'win' : 'loss'
    const mine = Math.ceil((game.ply - (me === 'b' ? 1 : 0)) / 2)
    stats.played += 1
    stats[result] += 1
    stats[me === 'w' ? 'white' : 'black'][result] += 1
    stats[game.mode === 'online' ? 'online' : 'computer'] += 1
    stats.run = result === 'win' ? stats.run + 1 : 0
    stats.bestRun = Math.max(stats.bestRun, stats.run)
    stats.moves += mine
    const ending = endings.get(outcome.reason) ?? tally()
    ending[result] += 1
    endings.set(outcome.reason, ending)
    const { digest, summary, coach } = game
    if (digest?.opening) {
      const row = openings[me].get(digest.opening) ?? tally()
      row[result] += 1
      openings[me].set(digest.opening, row)
    }
    for (const feat of digest?.feats ?? []) stats.feats[feat] = (stats.feats[feat] ?? 0) + 1
    const accuracy = summary?.accuracy[me]
    if (typeof accuracy === 'number') {
      stats.accuracy.push({ at: game.updatedAt, rating: Math.round(accuracy) })
      if (accuracy >= 90 && mine >= 15) stats.sharp += 1
    }
    stats.brilliant += Math.max(summary?.brilliant[me] ?? 0, coach?.filter((label) => label === 'brilliant').length ?? 0)
  }
  stats.endings = [...endings].map(([reason, entry]) => ({ reason, ...entry })).sort((a, b) => total(b) - total(a))
  for (const color of ['w', 'b'] as const) {
    stats.openings[color] = [...openings[color]].map(([name, entry]) => ({ name, ...entry })).sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name))
  }
  return stats
}

export const winShare = (entry: Tally): number => (total(entry) ? (entry.win + entry.draw / 2) / total(entry) : 0)
