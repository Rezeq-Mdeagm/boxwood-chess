import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  Group,
  Mesh,
  NeutralToneMapping,
  OrthographicCamera,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { BufferGeometry, Texture } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { PieceType } from '../../core/index.ts'
import type { Paint, PieceCode } from '../types.ts'
import { loadModels } from './load.ts'
import type { PieceModels } from './load.ts'
import { createAccent, createMaterial } from './materials.ts'
import type { ModelSet } from './materials.ts'

/** How much of the square's height each piece fills. True-to-life pawns would be too small to read. */
const HEIGHTS: Record<PieceType, number> = { k: 0.93, q: 0.89, b: 0.83, n: 0.81, r: 0.76, p: 0.7 }
export const WIDEN = 1.18
const TILT = (14 * Math.PI) / 180
const FLOOR = 0.034

export const STUDIO = {
  environment: 0.6,
  warm: { color: '#fff0d8', intensity: 1.9, position: [-3.2, 5.2, 4.2] },
  cool: { color: '#cfe0ff', intensity: 1.7, position: [4.2, 3.4, -4.4] },
} as const

export const addLights = (scene: Scene | Group): { warm: DirectionalLight; cool: DirectionalLight } => {
  const warm = new DirectionalLight(STUDIO.warm.color, STUDIO.warm.intensity)
  warm.position.set(...STUDIO.warm.position)
  const cool = new DirectionalLight(STUDIO.cool.color, STUDIO.cool.intensity)
  cool.position.set(...STUDIO.cool.position)
  scene.add(warm, cool)
  return { warm, cool }
}

export const roomTexture = (renderer: WebGLRenderer): Texture => {
  const generator = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const { texture } = generator.fromScene(room, 0.03)
  generator.dispose()
  return texture
}

/**
 * Photographs the 3D pieces for the 2D board: from 14 degrees above, a little wider than life,
 * scaled to fill the square, with a thin rim and a soft shadow at the foot.
 */
export class PieceStudio {
  #renderer: WebGLRenderer
  #scene = new Scene()
  #models: PieceModels

  private constructor(models: PieceModels) {
    this.#models = models
    this.#renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' })
    this.#renderer.setPixelRatio(1)
    this.#renderer.setClearColor(0x000000, 0)
    this.#scene.environment = roomTexture(this.#renderer)
    this.#scene.environmentIntensity = STUDIO.environment
    addLights(this.#scene)
  }

  static async open(): Promise<PieceStudio> {
    return new PieceStudio(await loadModels())
  }

  shoot(code: PieceCode, set: ModelSet, { fill, outline }: Paint, size: number): HTMLCanvasElement {
    const renderer = this.#renderer
    const sharp = Math.min(3, Math.max(2, Math.round(900 / size)))
    renderer.setSize(size * sharp, size * sharp, false)
    renderer.toneMapping = set === 'metal' ? ACESFilmicToneMapping : NeutralToneMapping
    renderer.toneMappingExposure = set === 'metal' ? 1.18 : 1
    const type = code[1] as PieceType
    const piece = stand(this.#models, type, set, fill)
    this.#scene.add(piece)
    renderer.render(this.#scene, frame(piece, HEIGHTS[type]))
    const image = finish(renderer.domElement, size, outline, set === 'glass')
    this.#scene.remove(piece)
    piece.traverse((object) => {
      if (object instanceof Mesh) (object.material as { dispose: () => void }).dispose()
    })
    return image
  }

  close(): void {
    this.#scene.environment?.dispose()
    this.#renderer.dispose()
    this.#renderer.forceContextLoss()
  }
}

const stand = (models: PieceModels, type: PieceType, set: ModelSet, fill: string): Group => {
  const group = new Group()
  const add = (geometry: BufferGeometry, material: Mesh['material'], order: number) => {
    const mesh = new Mesh(geometry, material)
    mesh.renderOrder = order
    group.add(mesh)
  }
  const { accent, flat } = models[type]
  const body = flat ?? models[type].body
  if (set === 'glass') add(body, createMaterial({ set, fill, back: true }), 0)
  add(body, createMaterial({ set, fill }), 1)
  if (accent) add(accent, createAccent(set, fill), 2)
  group.scale.set(WIDEN, 1, WIDEN)
  return group
}

/** A camera that makes the piece fill the right share of the square, standing on its floor line. */
export const frame = (piece: Group, height: number): OrthographicCamera => {
  piece.updateMatrixWorld(true)
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40)
  camera.position.set(0, Math.sin(TILT) * 12, Math.cos(TILT) * 12)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  const box = new Box3()
  const point = new Vector3()
  piece.traverse((object) => {
    if (!(object instanceof Mesh)) return
    const position = (object.geometry as BufferGeometry).getAttribute('position')
    for (let index = 0; index < position.count; index += 1) {
      point.set(position.getX(index), position.getY(index), position.getZ(index)).applyMatrix4(object.matrixWorld)
      box.expandByPoint(point.applyMatrix4(camera.matrixWorldInverse))
    }
  })
  const span = (box.max.y - box.min.y) / height
  camera.left = -span / 2
  camera.right = span / 2
  camera.bottom = box.min.y - span * FLOOR
  camera.top = camera.bottom + span
  camera.updateProjectionMatrix()
  return camera
}

const makeCanvas = (size: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d') as CanvasRenderingContext2D
  context.imageSmoothingQuality = 'high'
  return [canvas, context]
}

/** Shrinks the render, then adds the shadow and the rim behind it. */
const finish = (source: HTMLCanvasElement, size: number, outline: string, clear: boolean): HTMLCanvasElement => {
  const [small, smallContext] = makeCanvas(size)
  smallContext.drawImage(source, 0, 0, size, size)

  const [shape, shapeContext] = makeCanvas(size)
  shapeContext.drawImage(small, 0, 0)
  // Glass is see-through, so build up its outline until it is solid.
  for (let pass = 0; pass < 3; pass += 1) shapeContext.drawImage(shape, 0, 0)
  shapeContext.globalCompositeOperation = 'source-in'
  shapeContext.fillStyle = outline
  shapeContext.fillRect(0, 0, size, size)

  const [rim, rimContext] = makeCanvas(size)
  const reach = size / 80
  for (const scale of [0.5, 1]) {
    for (let step = 0; step < 20; step += 1) {
      const angle = (step / 20) * Math.PI * 2
      rimContext.drawImage(shape, Math.cos(angle) * reach * scale, Math.sin(angle) * reach * scale)
    }
  }
  if (clear) {
    // Leave only the ring, so a see-through piece doesn't get a solid backing.
    // The hole is a little smaller than the piece, or a pale line would show between them.
    const [hole, holeContext] = makeCanvas(size)
    holeContext.drawImage(shape, 0, 0)
    holeContext.globalCompositeOperation = 'destination-in'
    const inset = Math.max(0.75, size / 260)
    for (let step = 0; step < 8; step += 1) {
      const angle = (step / 8) * Math.PI * 2
      holeContext.drawImage(shape, Math.cos(angle) * inset, Math.sin(angle) * inset)
    }
    rimContext.globalCompositeOperation = 'destination-out'
    rimContext.drawImage(hole, 0, 0)
  }

  const [result, context] = makeCanvas(size)
  context.save()
  context.translate(size * 0.52, size * (1 - FLOOR - 0.04))
  context.scale(1, 0.2)
  const shadow = context.createRadialGradient(0, 0, size * 0.12, 0, 0, size * 0.345)
  shadow.addColorStop(0, 'rgb(20 12 6 / 0.4)')
  shadow.addColorStop(0.62, 'rgb(20 12 6 / 0.18)')
  shadow.addColorStop(1, 'rgb(20 12 6 / 0)')
  context.fillStyle = shadow
  context.fillRect(-size, -size * 2, size * 2, size * 4)
  context.restore()
  if (clear) {
    context.globalCompositeOperation = 'destination-out'
    context.drawImage(shape, 0, 0)
    context.globalCompositeOperation = 'source-over'
  }
  context.drawImage(rim, 0, 0)
  context.drawImage(small, 0, 0)
  return result
}

export const canvasBlob = (canvas: HTMLCanvasElement, type = 'image/webp', quality = 0.9): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be saved'))), type, quality)
  })
