import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import { readJson, writeJson } from './storage.ts'

export type Look = 'auto' | 'light' | 'dark'
export type Pace = 'natural' | 'instant'
export type SideChoice = 'white' | 'black' | 'random'

export interface Settings {
  look: Look
  volume: number
  muted: boolean
  vibration: boolean
  pace: Pace
  evalBar: boolean
  turnBoard: boolean
  autoLevel: boolean
  /** The coach watches games against the computer. */
  coach: boolean
  view3d: boolean
  /** Finished games are reviewed by themselves, for the statistics. */
  reviewGames: boolean
  /** One of the pictures that come with the app. */
  avatar: string
  name: string
  level: number
  side: SideChoice
  control: string
}

export const DEFAULT_SETTINGS: Settings = {
  look: 'auto',
  volume: 0.7,
  muted: false,
  vibration: true,
  pace: 'natural',
  evalBar: false,
  turnBoard: false,
  autoLevel: false,
  coach: false,
  view3d: false,
  reviewGames: true,
  avatar: 'pawn',
  name: '',
  level: 1,
  side: 'white',
  control: 'untimed',
}

/** Keeps only known fields of the right type, so old or damaged saves can't break the app. */
export const cleanSettings = (saved: unknown): Settings => {
  const result = { ...DEFAULT_SETTINGS }
  if (!saved || typeof saved !== 'object') return result
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const value = (saved as Record<string, unknown>)[key]
    if (typeof value === typeof DEFAULT_SETTINGS[key]) Object.assign(result, { [key]: value })
  }
  if (!['auto', 'light', 'dark'].includes(result.look)) result.look = 'auto'
  if (!['white', 'black', 'random'].includes(result.side)) result.side = 'white'
  if (!['natural', 'instant'].includes(result.pace)) result.pace = 'natural'
  result.level = Math.min(8, Math.max(1, Math.round(result.level) || 1))
  result.volume = Math.min(1, Math.max(0, result.volume))
  return result
}

const KEY = 'boxwood.settings'

interface SettingsStore extends Settings {
  set: (changes: Partial<Settings>) => void
}

export const useSettings: UseBoundStore<StoreApi<SettingsStore>> = create<SettingsStore>((set, get) => ({
  ...cleanSettings(readJson(KEY)),
  set: (changes) => {
    set(changes)
    const { set: _omit, ...settings } = get()
    writeJson(KEY, settings)
  },
}))

export const settingsSnapshot = (): Settings => {
  const { set: _omit, ...settings } = useSettings.getState()
  return settings
}
