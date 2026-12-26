import { BufferAttribute, BufferGeometry } from 'three'
import type { PieceType } from '../../core/index.ts'

export interface PieceModel {
  body: BufferGeometry
  /** Parts in a contrasting color: the knight's eyes. */
  accent: BufferGeometry | null
  /** A version for the small 2D pictures, where the king's cross has to be larger to be seen. */
  flat: BufferGeometry | null
}

export type PieceModels = Record<PieceType, PieceModel>

interface Header {
  scale: number
  parts: {
    type: PieceType
    kind: 'body' | 'accent' | 'top' | 'flatTop'
    vertices: number
    indexes: number
    points: number
    normals: number
    order: number
  }[]
}

export const parseModels = (buffer: ArrayBuffer): PieceModels => {
  const headerLength = new DataView(buffer).getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))) as Header
  const base = 4 + headerLength
  const parts = new Map<string, BufferGeometry>()
  for (const part of header.parts) {
    const points = Float32Array.from(new Int16Array(buffer, base + part.points, part.vertices * 3), (value) => value / header.scale)
    const packed = new Int8Array(buffer, base + part.normals, part.vertices * 4)
    const normals = new Float32Array(part.vertices * 3)
    const shade = new Float32Array(part.vertices)
    for (let index = 0; index < part.vertices; index += 1) {
      for (let axis = 0; axis < 3; axis += 1) normals[index * 3 + axis] = (packed[index * 4 + axis] as number) / 127
      shade[index] = (packed[index * 4 + 3] as number) / 127
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(points, 3))
    geometry.setAttribute('normal', new BufferAttribute(normals, 3))
    geometry.setAttribute('shade', new BufferAttribute(shade, 1))
    geometry.setIndex(new BufferAttribute(new Uint16Array(buffer, base + part.order, part.indexes), 1))
    parts.set(`${part.type}/${part.kind}`, geometry)
  }
  const model = (type: PieceType): PieceModel => {
    const body = parts.get(`${type}/body`)
    if (!body) throw new Error(`The 3D ${type} is missing`)
    const top = parts.get(`${type}/top`)
    const flatTop = parts.get(`${type}/flatTop`)
    return {
      body: top ? join(body, top) : body,
      accent: parts.get(`${type}/accent`) ?? null,
      flat: flatTop ? join(body, flatTop) : null,
    }
  }
  return { p: model('p'), n: model('n'), b: model('b'), r: model('r'), q: model('q'), k: model('k') }
}

const join = (a: BufferGeometry, b: BufferGeometry): BufferGeometry => {
  const result = new BufferGeometry()
  for (const name of ['position', 'normal', 'shade']) {
    const first = a.getAttribute(name)
    const second = b.getAttribute(name)
    const values = new Float32Array(first.array.length + second.array.length)
    values.set(first.array)
    values.set(second.array, first.array.length)
    result.setAttribute(name, new BufferAttribute(values, first.itemSize))
  }
  const [first, second] = [a.index?.array ?? [], b.index?.array ?? []]
  const start = a.getAttribute('position').count
  const order = new Uint32Array(first.length + second.length)
  order.set(first)
  order.set(Array.from(second, (value) => value + start), first.length)
  result.setIndex(new BufferAttribute(order, 1))
  return result
}

let loading: Promise<PieceModels> | null = null

/** The six pieces, downloaded once and shared by the 3D board and the piece studio. */
export const loadModels = (): Promise<PieceModels> => {
  loading ??= fetch('/models/pieces.bin')
    .then((response) => {
      if (!response.ok) throw new Error('The 3D pieces could not be downloaded')
      return response.arrayBuffer()
    })
    .then(parseModels)
    .catch((error: unknown) => {
      loading = null
      throw error
    })
  return loading
}
