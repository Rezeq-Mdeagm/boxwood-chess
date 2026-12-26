import { create } from 'zustand'
import type { Color, Outcome } from '../core/index.ts'
import { LEVELS } from '../engine/levels.ts'
import { useSettings } from './settings.ts'
import { readJson, writeJson } from './storage.ts'

export type Result = 'win' | 'draw' | 'loss'

export interface LevelRecord {
  win: number
  draw: number
  loss: number
}

export interface Stats {
  /** Results against each computer level. */
  levels: Record<string, LevelRecord>
  /** Wins (positive) or losses (negative) in a row at the current level, for the auto level. */
  run: number
  /** The last game counted, so undoing its final move can take the result back. */
  counted: { game: string; level: number; result: Result; run: number; autoLevel: number } | null
}

const KEY = 'boxwood.stats'
const EMPTY: Stats = { levels: {}, run: 0, counted: null }

export const emptyRecord = (): LevelRecord => ({ win: 0, draw: 0, loss: 0 })

const load = (): Stats => {
  const saved = readJson<Partial<Stats>>(KEY)
  return {
    levels: saved?.levels && typeof saved.levels === 'object' ? saved.levels : {},
    run: typeof saved?.run === 'number' ? saved.run : 0,
    counted: saved?.counted ?? null,
  }
}

export const useStats = create<Stats>(() => (typeof localStorage === 'undefined' ? EMPTY : load()))

export const setStats = (next: Partial<Stats>): void => {
  useStats.setState(next)
  const { levels, run, counted } = useStats.getState()
  writeJson(KEY, { levels, run, counted })
}

export const resultFor = (outcome: Outcome, color: Color): Result =>
  outcome.winner === null ? 'draw' : outcome.winner === color ? 'win' : 'loss'

/** Two wins in a row move the player up a level, and two losses in a row move them down. */
export const nextAutoLevel = (level: number, run: number, result: Result): { level: number; run: number } => {
  const next = result === 'win' ? Math.max(run, 0) + 1 : result === 'loss' ? Math.min(run, 0) - 1 : 0
  if (next >= 2) return { level: Math.min(level + 1, LEVELS.length), run: 0 }
  if (next <= -2) return { level: Math.max(level - 1, 1), run: 0 }
  return { level, run: next }
}

/** Adds a finished game. Returns the level to play next. */
export const countGame = (game: string, level: number, result: Result, helped: boolean): number => {
  const { levels, run } = useStats.getState()
  const settings = useSettings.getState()
  const record = { ...emptyRecord(), ...levels[level] }
  record[result] += 1
  const auto = settings.autoLevel && !helped ? nextAutoLevel(level, run, result) : { level, run: helped ? run : 0 }
  setStats({
    levels: { ...levels, [level]: record },
    run: settings.autoLevel ? auto.run : 0,
    counted: { game, level, result, run, autoLevel: auto.level },
  })
  if (settings.autoLevel) settings.set({ level: auto.level })
  return auto.level
}

/** Takes back a result when the player undoes the move that ended the game. */
export const uncountGame = (game: string): void => {
  const { levels, counted } = useStats.getState()
  if (!counted || counted.game !== game) return
  const record = { ...emptyRecord(), ...levels[counted.level] }
  record[counted.result] = Math.max(0, record[counted.result] - 1)
  setStats({ levels: { ...levels, [counted.level]: record }, run: counted.run, counted: null })
  const settings = useSettings.getState()
  if (settings.autoLevel) settings.set({ level: counted.level })
}
