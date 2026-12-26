import { create } from 'zustand'
import { drawnImages, findSet } from '../pieces/sets.ts'
import type { PieceImages } from '../pieces/sets.ts'
import { DEFAULT_THEME, backgroundVars, boardVars, themePaint } from '../theme/theme.ts'
import type { Theme } from '../theme/theme.ts'
import { readJson, writeJson } from './storage.ts'
import { useSettings } from './settings.ts'

const KEY = 'boxwood.theme'

interface ThemeStore {
  theme: Theme
  images: PieceImages | null
  change: (changes: Partial<Theme>) => void
}

const imagesFor = (theme: Theme): PieceImages => drawnImages(findSet(theme.set).id, themePaint(theme))

const initial: Theme = { ...DEFAULT_THEME, ...(readJson<Partial<Theme>>(KEY) ?? {}) }

export const useTheme = create<ThemeStore>((set, get) => ({
  theme: initial,
  images: imagesFor(initial),
  change: (changes) => {
    const theme = { ...get().theme, ...changes }
    set({ theme, images: imagesFor(theme) })
    writeJson(KEY, theme)
  },
}))

/** Writes the look to the page. Every board and screen reads its colors from here. */
export const applyLook = (): void => {
  const root = document.documentElement
  const { theme, images } = useTheme.getState()
  const vars = { ...boardVars(theme, images), ...backgroundVars(theme.background) }
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
  const { look } = useSettings.getState()
  const dark = look === 'dark' || (look === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  root.dataset['look'] = dark ? 'dark' : 'light'
  const bar = getComputedStyle(root).getPropertyValue('--bg-solid').trim()
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar)
}

export const watchLook = (): void => {
  applyLook()
  useTheme.subscribe(applyLook)
  useSettings.subscribe((next, previous) => {
    if (next.look !== previous.look) applyLook()
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook)
}
