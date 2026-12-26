import { create } from 'zustand'
import { planImages, preload, redoSide } from '../pieces/images.ts'
import type { PieceImages } from '../pieces/sets.ts'
import { toOklab } from '../theme/color.ts'
import { DEFAULT_THEME, backgroundVars, boardVars, cleanTheme } from '../theme/theme.ts'
import type { Theme } from '../theme/theme.ts'
import { newId, readJson, writeJson } from './storage.ts'
import { useSettings } from './settings.ts'

const KEY = 'boxwood.theme'
const SAVED = 'boxwood.themes'

export interface SavedTheme {
  id: string
  name: string
  theme: Theme
}

interface ThemeStore {
  theme: Theme
  images: PieceImages
  large: Partial<PieceImages>
  /** True while 3D pieces are being photographed in new colors. */
  painting: boolean
  problem: string | null
  saved: SavedTheme[]
}

const readSaved = (): SavedTheme[] => {
  const list = readJson<unknown[]>(SAVED)
  if (!Array.isArray(list)) return []
  return list.flatMap((entry) => {
    const { id, name, theme } = (entry ?? {}) as Record<string, unknown>
    return typeof id === 'string' && typeof name === 'string' ? [{ id, name, theme: cleanTheme(theme) }] : []
  })
}

const initial = cleanTheme(readJson(KEY) ?? DEFAULT_THEME)
const first = planImages(initial)

export const useTheme = create<ThemeStore>(() => ({
  theme: initial,
  images: first.images,
  large: first.large,
  painting: first.redo.length > 0,
  problem: null,
  saved: readSaved(),
}))

let version = 0

/** Shows the new look at once. If 3D pieces need new colors, they follow as soon as they are ready. */
const show = async (theme: Theme): Promise<void> => {
  const id = ++version
  const current = () => id === version
  const before = useTheme.getState()
  const plan = planImages(theme)
  const newSet = before.theme.set !== theme.set
  if (newSet && !plan.redo.length) {
    // Load the new set before swapping it in, so pieces never vanish for a moment.
    useTheme.setState({ theme, problem: null })
    await preload(plan.images)
    if (current()) useTheme.setState({ images: plan.images, large: plan.large, painting: false })
    return
  }
  useTheme.setState({
    theme,
    problem: null,
    painting: plan.redo.length > 0,
    // Keep showing the last colors while the new ones are photographed.
    ...(plan.redo.length && !newSet ? {} : { images: plan.images, large: plan.large }),
  })
  if (!plan.redo.length) return
  // Color pickers send a stream of changes. Only the last one is worth photographing.
  await new Promise((resolve) => setTimeout(resolve, 60))
  if (!current()) return
  try {
    for (const job of plan.redo) if (!(await redoSide(job, current))) return
    if (!current()) return
    const done = planImages(theme)
    await preload(done.images)
    if (current()) useTheme.setState({ images: done.images, large: done.large, painting: false })
  } catch {
    if (current()) {
      useTheme.setState({
        painting: false,
        problem: "This device can't redraw the 3D pieces in new colors. The Tournament and Minimal sets can use any color.",
      })
    }
  }
}

export const changeTheme = (changes: Partial<Theme>): void => {
  const theme = { ...useTheme.getState().theme, ...changes }
  writeJson(KEY, theme)
  void show(theme)
}

export const applyTheme = (theme: Theme): void => changeTheme(cleanTheme(theme))

const setSaved = (saved: SavedTheme[]) => {
  useTheme.setState({ saved })
  writeJson(SAVED, saved)
}

export const saveTheme = (name: string): void => {
  const { theme, saved } = useTheme.getState()
  const existing = saved.find((entry) => entry.name.toLowerCase() === name.toLowerCase())
  setSaved(
    existing
      ? saved.map((entry) => (entry === existing ? { ...entry, name, theme } : entry))
      : [...saved, { id: newId(), name, theme }],
  )
}

export const deleteTheme = (id: string): void => setSaved(useTheme.getState().saved.filter((entry) => entry.id !== id))

/** Replaces everything at once, when an account's copy is newer than this device's. */
export const loadThemes = (theme: unknown, saved: unknown): void => {
  if (Array.isArray(saved)) {
    writeJson(SAVED, saved)
    useTheme.setState({ saved: readSaved() })
  }
  if (theme) applyTheme(cleanTheme(theme))
}

/** Whether the dark look is on right now, for the pictures that come in a day and a night version. */
export const useDark = create<{ dark: boolean }>(() => ({
  dark: typeof document !== 'undefined' && document.documentElement.dataset['look'] === 'dark',
}))

/** Gives the browser's own bars the color at the top of the page. */
export const tintBrowser = (): void => {
  const color = getComputedStyle(document.documentElement).backgroundColor
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

/** Writes the look to the page. Every board and screen reads its colors from here. */
export const applyLook = (): void => {
  const root = document.documentElement
  const { theme, images, large } = useTheme.getState()
  const vars = { ...boardVars(theme, images, large), ...backgroundVars(theme.background) }
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
  const { look } = useSettings.getState()
  const dark = look === 'dark' || (look === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  root.dataset['look'] = dark ? 'dark' : 'light'
  if (useDark.getState().dark !== dark) useDark.setState({ dark })
  tintBrowser()
}

export const watchLook = (): void => {
  applyLook()
  useTheme.subscribe(applyLook)
  useSettings.subscribe((next, previous) => {
    if (next.look !== previous.look) applyLook()
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook)
  if (useTheme.getState().painting) void show(initial)
}

/** True for colors light enough to need dark text. */
export const isPale = (hex: string): boolean => toOklab(hex)[0] > 0.68
