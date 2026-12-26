import { boardFromFen } from '../core/index.ts'
import type { Color, Square } from '../core/index.ts'
import { cellOf, isLight } from '../board/geometry.ts'

// Draws positions the way they look on this device: with the player's own board, pieces and colors.

export interface PictureOptions {
  fen: string
  orientation: Color
  last?: { from: Square; to: Square } | null
  title: string
  subtitle?: string
}

const loaded = new Map<string, Promise<HTMLImageElement | null>>()

const load = (url: string): Promise<HTMLImageElement | null> => {
  const known = loaded.get(url)
  if (known) return known
  const image = new Image()
  const ready = new Promise<HTMLImageElement | null>((resolve) => {
    image.onload = () => resolve(image)
    image.onerror = () => {
      loaded.delete(url)
      resolve(null)
    }
  })
  image.src = url
  loaded.set(url, ready)
  return ready
}

const urlIn = (value: string): string | null => /url\((['"]?)(.*?)\1\)/.exec(value)?.[2] ?? null

const PIECES = ['wk', 'wq', 'wr', 'wb', 'wn', 'wp', 'bk', 'bq', 'br', 'bb', 'bn', 'bp'] as const

export interface Look {
  light: string
  dark: string
  frame: string
  back: string
  ink: string
  quiet: string
  display: string
  texture: HTMLImageElement | null
  /** How much of the board one copy of the texture covers. */
  tile: number
  pieces: Map<string, HTMLImageElement>
  /** How much of its square a piece fills. */
  size: number
  smooth: boolean
}

/** Reads the player's look from the page, so a picture always matches what they see. */
export const readLook = async (): Promise<Look> => {
  const css = getComputedStyle(document.documentElement)
  const value = (name: string) => css.getPropertyValue(name).trim()
  // A hidden element turns variables and mixed colors into plain ones.
  const probe = document.createElement('div')
  probe.className = 'pc-still'
  probe.style.cssText = 'position:absolute;visibility:hidden;width:100px;height:100px'
  document.body.append(probe)
  const plain = (color: string): string => {
    probe.style.color = color
    return getComputedStyle(probe).color
  }
  const urls = PIECES.map((name) => {
    probe.dataset['p'] = name
    return [name, urlIn(getComputedStyle(probe).backgroundImage)] as const
  })
  const [width] = getComputedStyle(probe).backgroundSize.split(' ')
  const smooth = getComputedStyle(probe).imageRendering !== 'pixelated'
  probe.style.background = value('--sq-texture')
  const texture = urlIn(getComputedStyle(probe).backgroundImage)
  const [spread] = getComputedStyle(probe).backgroundSize.split(' ')
  const look = { light: plain('var(--sq-light)'), dark: plain('var(--sq-dark)'), frame: plain('var(--frame)'), back: plain('var(--bg)'), ink: plain('var(--ink)'), quiet: plain('var(--ink-2)') }
  const display = getComputedStyle(probe).getPropertyValue('--display')
  probe.remove()
  const pieces = new Map<string, HTMLImageElement>()
  await Promise.all(
    urls.map(async ([name, url]) => {
      const image = url ? await load(url) : null
      if (image) pieces.set(name, image)
    }),
  )
  if (pieces.size < PIECES.length) throw new Error('The pieces could not be loaded')
  return { ...look, display, texture: texture ? await load(texture) : null, tile: spread?.endsWith('%') ? Number.parseFloat(spread) / 100 : 1, pieces, size: width?.endsWith('%') ? Number.parseFloat(width) / 100 : 1, smooth }
}

type Canvas = CanvasRenderingContext2D

/** Draws the board, or only the given squares of it. */
export const drawBoard = (context: Canvas, look: Look, fen: string, orientation: Color, last: PictureOptions['last'], at: { x: number; y: number; size: number }, only?: readonly Square[]): void => {
  const cell = at.size / 8
  const board = boardFromFen(fen)
  context.save()
  context.imageSmoothingEnabled = look.smooth
  context.imageSmoothingQuality = 'high'
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const square = `${'abcdefgh'[column]}${row + 1}` as Square
      if (only && !only.includes(square)) continue
      const { x, y } = cellOf(square, orientation)
      const [left, top] = [at.x + x * cell, at.y + y * cell]
      context.fillStyle = isLight(square) ? look.light : look.dark
      context.fillRect(left, top, cell, cell)
      if (look.texture) {
        const { naturalWidth: width, naturalHeight: height } = look.texture
        const part = 1 / 8 / look.tile
        context.drawImage(look.texture, ((x * part) % 1) * width, ((y * part) % 1) * height, part * width, part * height, left, top, cell, cell)
      }
      if (last && (last.from === square || last.to === square)) {
        context.fillStyle = 'rgb(245 196 60 / 0.5)'
        context.fillRect(left, top, cell, cell)
      }
      const piece = board.get(square)
      const image = piece && look.pieces.get(`${piece.color}${piece.type}`)
      if (image) {
        const side = cell * look.size
        context.drawImage(image, left + (cell - side) / 2, top + (cell - side) / 2, side, side)
      }
    }
  }
  context.restore()
}

/** The text in a size that fits, cut off with dots if even the smallest is too long. */
const fitted = (context: Canvas, text: string, width: number, sizes: readonly number[], font: (size: number) => string): string => {
  for (const size of sizes) {
    context.font = font(size)
    if (context.measureText(text).width <= width) return text
  }
  let short = text
  while (short.length > 4 && context.measureText(`${short}…`).width > width) short = short.slice(0, -1)
  return `${short.trimEnd()}…`
}

/** A picture for a chat or a post: the board, what it shows, and where it comes from. */
export const drawPicture = async ({ fen, orientation, last = null, title, subtitle = '' }: PictureOptions): Promise<Blob> => {
  const [look, logo, felt] = await Promise.all([readLook(), load('/menu/logo.webp'), load('/menu/felt.webp')])
  await document.fonts.load(`700 40px ${look.display}`).catch(() => [])
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw pictures')
  context.fillStyle = look.back
  context.fillRect(0, 0, 1080, 1350)
  if (felt) {
    context.globalCompositeOperation = 'overlay'
    context.fillStyle = context.createPattern(felt, 'repeat') ?? look.back
    context.fillRect(0, 0, 1080, 1350)
    context.globalCompositeOperation = 'source-over'
  }
  if (logo) context.drawImage(logo, 330, 34, 420, (420 * logo.naturalHeight) / logo.naturalWidth)
  context.save()
  context.shadowColor = 'rgb(0 0 0 / 0.5)'
  context.shadowBlur = 34
  context.shadowOffsetY = 12
  context.fillStyle = look.frame
  context.beginPath()
  context.roundRect(48, 188, 984, 984, 14)
  context.fill()
  context.restore()
  drawBoard(context, look, fen, orientation, last, { x: 60, y: 200, size: 960 })
  context.textAlign = 'center'
  context.fillStyle = look.ink
  context.fillText(fitted(context, title, 980, [52, 46, 40, 34], (size) => `700 ${size}px ${look.display}`), 540, 1246)
  if (subtitle) {
    context.fillStyle = look.quiet
    context.fillText(fitted(context, subtitle, 980, [34, 30, 26], (size) => `500 ${size}px ${look.display}`), 540, 1300)
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made'))), 'image/png'))
}
