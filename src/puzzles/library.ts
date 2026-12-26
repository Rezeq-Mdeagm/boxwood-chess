import type { Puzzle } from '../core/index.ts'

type Row = [id: string, fen: string, moves: string, rating: number, themes: number[]]

export interface PuzzleFile {
  file: string
  from: number
  to: number
  count: number
  themes: Record<string, number>
}

export interface PuzzleIndex {
  total: number
  daily: number
  themes: string[]
  files: PuzzleFile[]
}

/** One kind of puzzle, or any of several. Leave it out for every kind. */
export type Kind = string | readonly string[]
const kindsOf = (kind: Kind | undefined): readonly string[] | null => (kind === undefined ? null : typeof kind === 'string' ? [kind] : kind)

export class PuzzleLoadError extends Error {
  override name = 'PuzzleLoadError'
}

const getJson = async <T>(name: string): Promise<T> => {
  let response: Response
  try {
    response = await fetch(address(name))
  } catch {
    throw new PuzzleLoadError("These puzzles aren't on this device yet. Connect to the internet to download them.")
  }
  if (!response.ok) throw new PuzzleLoadError("The puzzles couldn't be downloaded. Try again in a moment.")
  return (await response.json()) as T
}

/** Downloads each file at most once per visit. The service worker keeps it for offline use. */
const once = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let result: Promise<T> | null = null
  return () => {
    result ??= load().catch((error: unknown) => {
      result = null
      throw error
    })
    return result
  }
}

/** How many puzzles there are of each kind, once the index is here. */
let totals: Record<string, number> | null = null

export const loadIndex = once(async () => {
  const index = await getJson<PuzzleIndex>('index.json')
  totals = countKinds(index)
  return index
})

/** The totals if they are known already, without waiting. */
export const kindTotals = (): Readonly<Record<string, number>> | null => totals

const files = new Map<string, () => Promise<Puzzle[]>>()
export const loadFile = (name: string): Promise<Puzzle[]> => {
  let load = files.get(name)
  if (!load) {
    load = once(async () => {
      const [index, rows] = await Promise.all([loadIndex(), getJson<Row[]>(name)])
      return rows.map(([id, fen, moves, rating, themes]) => ({
        id,
        fen,
        moves: moves.split(' '),
        rating,
        themes: themes.map((theme) => index.themes[theme] as string),
      }))
    })
    files.set(name, load)
  }
  return load()
}

/** Files ordered by how close their ratings are to the one wanted. */
export const filesNear = (index: PuzzleIndex, rating: number, kind?: Kind): PuzzleFile[] =>
  index.files
    .filter((file) => kindsOf(kind)?.some((theme) => (file.themes[theme] ?? 0) > 0) ?? true)
    .map((file) => ({ file, distance: rating < file.from ? file.from - rating : rating > file.to ? rating - file.to : 0 }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ file }) => file)

/** Picks an unseen puzzle close to a rating, a little at random so that no two players get the same run. */
export const choose = (
  puzzles: readonly Puzzle[],
  rating: number,
  seen: ReadonlySet<string>,
  kind?: Kind,
  random: () => number = Math.random,
): Puzzle | null => {
  const kinds = kindsOf(kind)
  const fresh = puzzles.filter((puzzle) => !seen.has(puzzle.id) && (!kinds || kinds.some((theme) => puzzle.themes.includes(theme))))
  if (!fresh.length) return null
  const nearest = [...fresh].sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 14)
  return nearest[Math.floor(random() * nearest.length)] ?? null
}

export const findPuzzle = async (rating: number, seen: ReadonlySet<string>, kind?: Kind): Promise<Puzzle> => {
  const index = await loadIndex()
  const near = filesNear(index, rating, kind)
  for (const file of near) {
    const puzzle = choose(await loadFile(file.file), rating, seen, kind)
    if (puzzle) return puzzle
  }
  // Every puzzle of this kind has been seen, so start again.
  const first = near[0]
  const again = first && choose(await loadFile(first.file), rating, new Set(), kind)
  if (!again) throw new PuzzleLoadError('There are no puzzles of this kind.')
  return again
}

/** How many puzzles there are of each kind. */
export const countKinds = (index: PuzzleIndex): Record<string, number> => {
  const counts: Record<string, number> = {}
  for (const file of index.files) for (const [theme, count] of Object.entries(file.themes)) counts[theme] = (counts[theme] ?? 0) + count
  return counts
}

/** The day number, the same everywhere in the world. */
export const dayNumber = (now = Date.now()): number => Math.floor(now / 86_400_000)

export const loadDaily = async (day = dayNumber()): Promise<Puzzle> => {
  const puzzles = await loadFile('daily.json')
  const puzzle = puzzles[day % puzzles.length]
  if (!puzzle) throw new PuzzleLoadError("Today's puzzle couldn't be found.")
  return puzzle
}

/** The service worker looks here too, so everything saved works without internet. */
const PUZZLE_CACHE = 'boxwood-puzzles'
const address = (name: string) => `/puzzle-files/${name}`

const everyFile = async (): Promise<string[]> => {
  const index = await loadIndex()
  return ['index.json', 'daily.json', ...index.files.map((file) => file.file)].map(address)
}

/** How much of the puzzle pack is on this device, from 0 to 1. Null where a browser can't store it. */
export const savedShare = async (): Promise<number | null> => {
  if (!('caches' in globalThis)) return null
  try {
    const cache = await caches.open(PUZZLE_CACHE)
    const files = await everyFile()
    const found = await Promise.all(files.map((file) => cache.match(file)))
    return found.filter(Boolean).length / files.length
  } catch {
    return null
  }
}

/** Saves every puzzle on the device. Reports progress from 0 to 1. */
export const downloadAll = async (progress: (share: number) => void): Promise<void> => {
  const cache = await caches.open(PUZZLE_CACHE)
  const files = await everyFile()
  let done = 0
  for (const file of files) {
    if (!(await cache.match(file))) await cache.add(file)
    done += 1
    progress(done / files.length)
  }
}
