import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Color } from '../core/index.ts'
import { mix, readableOn } from '../theme/color.ts'
import type { Coordinates, Theme } from '../theme/theme.ts'

const FILES = 'abcdefgh'

const makeCanvas = (size: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return [canvas, canvas.getContext('2d') as CanvasRenderingContext2D]
}

const asTexture = (canvas: HTMLCanvasElement, sharpness: number): CanvasTexture => {
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = sharpness
  return texture
}

const images = new Map<string, Promise<HTMLImageElement | null>>()
const loadImage = (url: string): Promise<HTMLImageElement | null> => {
  const known = images.get(url)
  if (known) return known
  const loading = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => {
      images.delete(url)
      resolve(null)
    }
    image.src = url
  })
  images.set(url, loading)
  return loading
}

/** The 64 squares in the theme's colors, with the same grain, veins or linen as the 2D board. */
export const paintSquares = async (
  { light, dark, texture }: Pick<Theme, 'light' | 'dark' | 'texture'>,
  size: number,
  sharpness: number,
): Promise<CanvasTexture> => {
  const image = texture === 'none' ? null : await loadImage(`/textures/${texture}.webp`)
  const [canvas, context] = makeCanvas(size)
  const cell = size / 8
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      context.fillStyle = (x + y) % 2 ? dark : light
      context.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  if (image) {
    const repeat = texture === 'linen' ? 4 : 1
    const span = size / repeat
    for (let y = 0; y < repeat; y += 1) for (let x = 0; x < repeat; x += 1) context.drawImage(image, x * span, y * span, span, span)
  }
  return asTexture(canvas, sharpness)
}

/**
 * The letters and numbers, on a see-through sheet over the whole board. Each player gets their own,
 * so the labels always read the right way up.
 */
export const paintLabels = (
  theme: Pick<Theme, 'light' | 'dark'>,
  coordinates: Coordinates,
  side: Color,
  border: number,
  size: number,
  sharpness: number,
): CanvasTexture | null => {
  if (coordinates === 'hidden') return null
  const [canvas, context] = makeCanvas(size)
  const whole = 8 + border * 2
  const unit = size / whole
  context.textBaseline = 'middle'
  if (side === 'b') {
    // Black looks from the other side of the table.
    context.translate(size, size)
    context.rotate(Math.PI)
  }
  const inside = coordinates === 'inside'
  context.font = `650 ${unit * (inside ? 0.2 : Math.min(0.3, border * 0.62))}px Atkinson, system-ui, sans-serif`
  const onLight = readableOn(theme.light, mix(theme.dark, '#000000', 0.25))
  const onDark = readableOn(theme.dark, theme.light)
  for (let index = 0; index < 8; index += 1) {
    const file = FILES[side === 'w' ? index : 7 - index] as string
    const rank = String(side === 'w' ? 8 - index : index + 1)
    if (inside) {
      context.textAlign = 'right'
      context.fillStyle = index % 2 ? onLight : onDark
      context.fillText(file, (border + index + 0.93) * unit, (border + 7.86) * unit)
      context.textAlign = 'left'
      context.fillStyle = index % 2 ? onDark : onLight
      context.fillText(rank, (border + 0.07) * unit, (border + index + 0.15) * unit)
    } else {
      context.textAlign = 'center'
      context.fillStyle = '#f5ead7'
      context.fillText(file, (border + index + 0.5) * unit, (border * 1.5 + 8) * unit)
      context.fillText(rank, border * 0.5 * unit, (border + index + 0.5) * unit)
    }
  }
  return asTexture(canvas, sharpness)
}
