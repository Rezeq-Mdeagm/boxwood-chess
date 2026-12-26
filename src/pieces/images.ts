import type { Color } from '../core/index.ts'
import { readJson, writeJson } from '../state/storage.ts'
import { PALE_OUTLINE, themePaint } from '../theme/theme.ts'
import type { Theme } from '../theme/theme.ts'
import type { ModelSet } from './models/materials.ts'
import type { PieceStudio } from './models/studio.ts'
import { drawnImages, findSet } from './sets.ts'
import type { PieceImages } from './sets.ts'
import { PIECE_CODES } from './types.ts'
import type { Paint, PieceCode } from './types.ts'

/** Pieces the home screen shows large. */
const HERO: readonly PieceCode[] = ['wn', 'wk', 'bk', 'bq']

export interface ImagePlan {
  /** Pictures that can be shown right away. */
  images: PieceImages
  /** Larger pictures for the home screen, where they exist. */
  large: Partial<PieceImages>
  /** Sides whose colors were changed, so their 3D pieces have to be photographed again. */
  redo: { side: Color; set: ModelSet; paint: Paint }[]
}

const codesOf = (side: Color) => PIECE_CODES.filter((code) => code[0] === side)
const file = (set: string, code: PieceCode, pale: boolean, size: 256 | 512) =>
  `/pieces/${set}/${code}${pale ? '-pale' : ''}-${size}.webp`

// ---- Pictures in custom colors, kept on the device so they are ready before the next first screen ----

const STORE = 'boxwood.pieces'
const KEEP = 8

interface Shot {
  key: string
  images: Partial<Record<PieceCode, string>>
  large: Partial<Record<PieceCode, string>>
}

let shots: Shot[] | null = null
const allShots = (): Shot[] => {
  if (!shots) {
    const saved = readJson<Shot[]>(STORE)
    shots = Array.isArray(saved) ? saved.filter((shot) => shot && typeof shot.key === 'string' && shot.images) : []
  }
  return shots
}
const shotKey = (set: string, side: Color, paint: Paint) => `${set}/${side}/${paint.fill}/${paint.outline}`.toLowerCase()

const keepShot = (shot: Shot) => {
  shots = [shot, ...allShots().filter((other) => other.key !== shot.key)].slice(0, KEEP)
  // If storage is full, keep fewer rather than none.
  while (shots.length && !writeJson(STORE, shots)) shots = shots.slice(0, -1)
}

export const planImages = (theme: Theme): ImagePlan => {
  const set = findSet(theme.set)
  const paint = themePaint(theme)
  if (set.kind === 'drawn') return { images: drawnImages(set.id, paint), large: {}, redo: [] }
  const images: Partial<PieceImages> = {}
  const large: Partial<PieceImages> = {}
  const redo: ImagePlan['redo'] = []
  for (const side of ['w', 'b'] as const) {
    const standard = set.paint[side]
    const own = paint[side]
    const sameFill = own.fill.toLowerCase() === standard.fill.toLowerCase()
    const pale = side === 'b' && own.outline.toLowerCase() === PALE_OUTLINE.toLowerCase()
    const ready = sameFill && (pale || own.outline.toLowerCase() === standard.outline.toLowerCase())
    const shot = ready ? null : allShots().find((entry) => entry.key === shotKey(set.id, side, own))
    for (const code of codesOf(side)) {
      images[code] = shot?.images[code] ?? file(set.id, code, pale, 256)
      if (HERO.includes(code)) large[code] = shot ? (shot.large[code] ?? shot.images[code] ?? '') : file(set.id, code, pale, 512)
    }
    if (!ready && !shot) redo.push({ side, set: set.id as ModelSet, paint: own })
  }
  return { images: images as PieceImages, large, redo }
}

// ---- The studio itself. Three.js is only downloaded when someone changes a 3D set's colors. ----

let studio: Promise<PieceStudio> | null = null
let closing: ReturnType<typeof setTimeout> | undefined

const openStudio = async () => {
  const module = await import('./models/studio.ts')
  clearTimeout(closing)
  studio ??= module.PieceStudio.open()
  studio.catch(() => {
    studio = null
  })
  return { room: await studio, module }
}

/** Frees the graphics memory once nobody has changed a color for a while. */
const closeLater = () => {
  clearTimeout(closing)
  closing = setTimeout(() => {
    void studio?.then((room) => room.close())
    studio = null
  }, 20_000)
}

const asDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The picture could not be read'))
    reader.readAsDataURL(blob)
  })

/** Photographs one side in its new colors. Stops early if `current` says the colors changed again. */
export const redoSide = async (
  { side, set, paint }: ImagePlan['redo'][number],
  current: () => boolean,
): Promise<boolean> => {
  const { room, module } = await openStudio()
  const shot: Shot = { key: shotKey(set, side, paint), images: {}, large: {} }
  try {
    for (const code of codesOf(side)) {
      if (!current()) return false
      shot.images[code] = await asDataUrl(await module.canvasBlob(room.shoot(code, set, paint, 256)))
    }
    for (const code of HERO.filter((entry) => entry[0] === side)) {
      if (!current()) return false
      shot.large[code] = await asDataUrl(await module.canvasBlob(room.shoot(code, set, paint, 512)))
    }
    keepShot(shot)
    return true
  } finally {
    closeLater()
  }
}

/** Decodes pictures before they are shown, so a new set never flickers in piece by piece. */
export const preload = async (images: PieceImages): Promise<void> => {
  await Promise.all(
    Object.values(images).map(async (url) => {
      const image = new Image()
      image.src = url
      await image.decode().catch(() => {})
    }),
  )
}
