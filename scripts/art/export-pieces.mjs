// Unpacks the game's own 3D pieces for Blender. Run: node scripts/art/export-pieces.mjs OUT_FOLDER
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const out = process.argv[2] ?? 'art-work'
mkdirSync(out, { recursive: true })
const file = readFileSync('public/models/pieces.bin')
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length)
const length = new DataView(buffer).getUint32(0, true)
const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
const base = 4 + length
const pieces = {}
for (const part of header.parts) {
  // The larger top is only for the small 2D pictures.
  if (part.kind === 'flatTop') continue
  const points = Array.from(new Int16Array(buffer, base + part.points, part.vertices * 3), (value) => value / header.scale)
  const packed = new Int8Array(buffer, base + part.normals, part.vertices * 4)
  const normals = []
  for (let index = 0; index < part.vertices; index += 1) normals.push(packed[index * 4] / 127, packed[index * 4 + 1] / 127, packed[index * 4 + 2] / 127)
  const triangles = Array.from(new Uint16Array(buffer, base + part.order, part.indexes))
  ;(pieces[part.type] ??= []).push({ kind: part.kind, points, normals, triangles })
}
writeFileSync(`${out}/pieces.json`, JSON.stringify(pieces))
console.log(Object.entries(pieces).map(([type, parts]) => `${type}: ${parts.map((part) => `${part.kind} ${part.triangles.length / 3}`).join(', ')}`).join('\n'))
