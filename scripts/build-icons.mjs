// Draws the app icons: the boxwood knight on four squares of green baize.
// Run: npm run icons  (after npm run pieces)
import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const PALE = '#2f6149'
const DEEP = '#1d4030'

/** The knight without its soft shadow, which would be cut off at the edge of an icon. */
const knightOnly = async () => {
  const { data, info } = await sharp('public/pieces/wood/wn-512.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let at = 3; at < data.length; at += 4) data[at] = Math.max(0, Math.min(255, (data[at] - 128) * 2.02))
  return sharp(data, { raw: info }).png().toBuffer().then((image) => sharp(image).trim({ threshold: 1 }).png().toBuffer())
}
const KNIGHT = await knightOnly()

/** `room` is how much of the icon the knight fills. Icons that phones cut to a shape need more space around it. */
const icon = async (size, { room, round = 0 }) => {
  const half = size / 2
  const squares = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><clipPath id="c"><rect width="${size}" height="${size}" rx="${round * size}"/></clipPath></defs>
    <g clip-path="url(#c)"><rect width="${size}" height="${size}" fill="${DEEP}"/>
    <rect width="${half}" height="${half}" fill="${PALE}"/><rect x="${half}" y="${half}" width="${half}" height="${half}" fill="${PALE}"/></g></svg>`
  const knight = Math.round(size * room)
  const piece = await sharp(KNIGHT).resize(knight, knight, { fit: 'contain', background: '#0000' }).png().toBuffer()
  return sharp(Buffer.from(squares))
    .composite([{ input: piece, left: Math.round((size - knight) / 2), top: Math.round((size - knight) / 2) }])
    .png({ compressionLevel: 9, palette: true, quality: 92 })
    .toBuffer()
}

const files = {
  'icon-192.png': await icon(192, { room: 0.84, round: 0.2 }),
  'icon-512.png': await icon(512, { room: 0.84, round: 0.2 }),
  'icon-maskable-512.png': await icon(512, { room: 0.62 }),
  'apple-touch-icon.png': await icon(180, { room: 0.8 }),
  'favicon-48.png': await icon(48, { room: 0.94, round: 0.16 }),
}
for (const [name, data] of Object.entries(files)) {
  await writeFile(`public/icons/${name}`, data)
  console.log(`${name}: ${(data.length / 1024).toFixed(1)} KB`)
}

// Old browsers ask for /favicon.ico by themselves. An .ico file can simply wrap a PNG.
const png = await icon(32, { room: 0.96, round: 0.14 })
const head = Buffer.alloc(22)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(1, 4)
head.set([32, 32, 0, 0, 1, 0, 32, 0], 6)
head.writeUInt32LE(png.length, 14)
head.writeUInt32LE(22, 18)
await writeFile('public/favicon.ico', Buffer.concat([head, png]))
