// A page for the scripts that photograph the pieces. It isn't part of the app.
import { AmbientLight, DirectionalLight, Group, Mesh, MeshLambertMaterial, Scene, WebGLRenderer } from 'three'
import type { PieceType } from '../src/core/index.ts'
import { loadModels } from '../src/pieces/models/load.ts'
import type { ModelSet } from '../src/pieces/models/materials.ts'
import { PieceStudio, WIDEN, canvasBlob, frame } from '../src/pieces/models/studio.ts'
import { findSet } from '../src/pieces/sets.ts'
import { PIECE_CODES } from '../src/pieces/types.ts'
import type { Paint, PieceCode } from '../src/pieces/types.ts'

const base64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192))
  return btoa(text)
}

let open: Promise<PieceStudio> | null = null

const studio = async (set: ModelSet, size: number, options: { codes?: readonly PieceCode[]; paint?: Record<'w' | 'b', Paint> } = {}) => {
  const room = await (open ??= PieceStudio.open())
  const paint = options.paint ?? findSet(set).paint
  const result: Record<string, string> = {}
  for (const code of options.codes ?? PIECE_CODES) {
    result[code] = await base64(await canvasBlob(room.shoot(code, set, paint[code[0] as 'w' | 'b'], size), 'image/png'))
  }
  return result
}

/** The black pieces again, with a pale outline for dark boards. */
const studioPale = (set: ModelSet, size: number, outline: string) => {
  const { paint } = findSet(set)
  return studio(set, size, { codes: ['bk', 'bq', 'br', 'bb', 'bn', 'bp'], paint: { ...paint, b: { ...paint.b, outline } } })
}

const GRID = 32
const ZOOM = 12

/** Pixel sprites: a plain clay render, averaged down to the grid and split into five tones. */
const sprites = async () => {
  const models = await loadModels()
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(GRID * ZOOM, GRID * ZOOM, false)
  renderer.setClearColor(0, 0)
  const scene = new Scene()
  const key = new DirectionalLight('#fff', 2.5)
  key.position.set(-3, 3.4, 3.6)
  const fill = new DirectionalLight('#fff', 0.7)
  fill.position.set(4, 1, 2)
  scene.add(key, fill, new AmbientLight('#fff', 0.55))
  const heights: Record<PieceType, number> = { k: 0.93, q: 0.875, b: 0.81, n: 0.81, r: 0.75, p: 0.69 }
  const result: Record<string, string[]> = {}
  for (const type of ['p', 'r', 'n', 'b', 'q', 'k'] as const) {
    const group = new Group()
    const material = new MeshLambertMaterial({ color: '#c8c8c8' })
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade;\nvarying float vShade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;')
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.25, 1.0, vShade);')
    }
    group.add(new Mesh(models[type].body, material))
    if (type === 'k') group.scale.set(WIDEN * 1.1, 1, WIDEN * 1.1)
    else group.scale.set(WIDEN, 1, WIDEN)
    scene.add(group)
    renderer.render(scene, frame(group, heights[type]))
    scene.remove(group)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = GRID * ZOOM
    const context = canvas.getContext('2d') as CanvasRenderingContext2D
    context.drawImage(renderer.domElement, 0, 0)
    const { data } = context.getImageData(0, 0, GRID * ZOOM, GRID * ZOOM)
    const tone: (number | null)[][] = []
    for (let y = 0; y < GRID; y += 1) {
      const row: (number | null)[] = []
      for (let x = 0; x < GRID; x += 1) {
        let light = 0
        let cover = 0
        for (let j = 0; j < ZOOM; j += 1) {
          for (let i = 0; i < ZOOM; i += 1) {
            const at = ((y * ZOOM + j) * GRID * ZOOM + x * ZOOM + i) * 4
            const alpha = (data[at + 3] as number) / 255
            light += ((data[at] as number) / 255) * alpha
            cover += alpha
          }
        }
        row.push(cover / ZOOM ** 2 > 0.5 ? light / cover : null)
      }
      tone.push(row)
    }
    const values = tone.flat().filter((value): value is number => value !== null).sort((a, b) => a - b)
    const cut = [0.12, 0.36, 0.64, 0.88].map((share) => values[Math.floor(values.length * share)] as number)
    const filled = (x: number, y: number) => (tone[y]?.[x] ?? null) !== null
    result[type] = tone.map((row, y) =>
      row
        .map((value, x) => {
          if (value !== null) return String(1 + cut.filter((limit) => value >= limit).length)
          return filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1) ? '0' : '.'
        })
        .join(''),
    )
  }
  renderer.dispose()
  return result
}

Object.assign(window, { studio, studioPale, sprites })
