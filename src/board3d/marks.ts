import { CanvasTexture, SRGBColorSpace } from 'three'
import { luminance, mix } from '../theme/color.ts'

/** The same signs as the 2D board, drawn as small pictures that lie on a square. */
export type Mark = 'last' | 'selected' | 'premove' | 'hint' | 'check' | 'target' | 'capture' | 'hover' | 'cursor'

const SIZE = 128

type Draw = (context: CanvasRenderingContext2D, colors: { highlight: string; square: string }) => void

const frame = (context: CanvasRenderingContext2D, color: string, width: number, dash: number[] = []) => {
  context.strokeStyle = color
  context.lineWidth = width
  context.setLineDash(dash)
  context.strokeRect(width / 2, width / 2, SIZE - width, SIZE - width)
}
const fill = (context: CanvasRenderingContext2D, color: string) => {
  context.fillStyle = color
  context.fillRect(0, 0, SIZE, SIZE)
}
const alpha = (hex: string, value: number) => `${hex}${Math.round(value * 255).toString(16).padStart(2, '0')}`
const ink = (square: string) => (luminance(square) > 0.12 ? 'rgb(24 16 10 / 0.42)' : 'rgb(255 255 255 / 0.6)')

const DRAW: Record<Mark, Draw> = {
  last: (context, { highlight }) => {
    fill(context, alpha(highlight, 0.46))
    frame(context, alpha(highlight, 0.95), 5)
  },
  selected: (context, { highlight }) => {
    fill(context, alpha(highlight, 0.66))
    frame(context, mix(highlight, '#000000', 0.22), 9)
  },
  premove: (context) => {
    fill(context, 'rgb(66 126 214 / 0.5)')
    frame(context, 'rgb(24 62 128 / 0.95)', 8, [22, 12])
  },
  hint: (context) => {
    fill(context, 'rgb(76 176 120 / 0.55)')
    frame(context, 'rgb(22 108 64)', 9)
  },
  check: (context) => {
    const middle = SIZE / 2
    const glow = context.createRadialGradient(middle, middle, SIZE * 0.05, middle, middle, middle)
    glow.addColorStop(0, 'rgb(228 38 24)')
    glow.addColorStop(0.62, 'rgb(214 40 26 / 0.88)')
    glow.addColorStop(1, 'rgb(196 36 26 / 0)')
    context.fillStyle = glow
    context.fillRect(0, 0, SIZE, SIZE)
  },
  target: (context, { square }) => {
    context.fillStyle = ink(square)
    context.beginPath()
    context.arc(SIZE / 2, SIZE / 2, SIZE * 0.15, 0, Math.PI * 2)
    context.fill()
  },
  capture: (context, { square }) => {
    context.strokeStyle = ink(square)
    context.lineWidth = SIZE * 0.075
    context.beginPath()
    context.arc(SIZE / 2, SIZE / 2, SIZE * 0.445, 0, Math.PI * 2)
    context.stroke()
  },
  hover: (context) => frame(context, 'rgb(255 255 255 / 0.9)', 8),
  cursor: (context) => {
    frame(context, '#14100c', 14)
    frame(context, '#ffffff', 8)
  },
}

/** Pictures are drawn once per color and kept until the board closes. */
export class MarkBook {
  #textures = new Map<string, CanvasTexture>()

  get(mark: Mark, highlight: string, square: string): CanvasTexture {
    const key = `${mark}${highlight}${mark === 'target' || mark === 'capture' ? square : ''}`
    const known = this.#textures.get(key)
    if (known) return known
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    DRAW[mark](canvas.getContext('2d') as CanvasRenderingContext2D, { highlight, square })
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    this.#textures.set(key, texture)
    return texture
  }

  /** The soft dark patch where a piece touches the board. */
  shade(): CanvasTexture {
    const known = this.#textures.get('shade')
    if (known) return known
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const context = canvas.getContext('2d') as CanvasRenderingContext2D
    const middle = SIZE / 2
    const patch = context.createRadialGradient(middle, middle, 0, middle, middle, middle)
    for (const [at, strength] of [[0, 0.62], [0.55, 0.55], [0.7, 0.26], [0.85, 0.08], [1, 0]] as const) {
      patch.addColorStop(at, `rgb(14 8 4 / ${strength})`)
    }
    context.fillStyle = patch
    context.fillRect(0, 0, SIZE, SIZE)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    this.#textures.set('shade', texture)
    return texture
  }

  dispose(): void {
    for (const texture of this.#textures.values()) texture.dispose()
    this.#textures.clear()
  }
}
