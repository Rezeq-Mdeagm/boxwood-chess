// Photographs the 3D pieces for the 2D board and saves them as transparent images.
// Run: npm run pieces  (add set names to redo only some, such as: npm run pieces -- wood)
import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { openStudio } from './models/open-studio.mjs'

const SETS = ['wood', 'marble', 'metal', 'glass']
/** The board uses the smaller size. The home screen shows pieces large. */
const SIZES = [256, 512]
/** Black pieces also get a pale outline, for boards dark enough to swallow them. */
const PALE = '#C9D2E6'

const wanted = process.argv.slice(2).filter((name) => SETS.includes(name))
const { page, close } = await openStudio()
let total = 0
for (const set of wanted.length ? wanted : SETS) {
  await mkdir(`public/pieces/${set}`, { recursive: true })
  for (const size of SIZES) {
    const images = await page.evaluate(([name, pixels]) => window.studio(name, pixels), [set, size])
    const pale = await page.evaluate(([name, pixels, outline]) => window.studioPale(name, pixels, outline), [set, size, PALE])
    const files = { ...images, ...Object.fromEntries(Object.entries(pale).map(([code, data]) => [`${code}-pale`, data])) }
    let bytes = 0
    for (const [code, data] of Object.entries(files)) {
      const image = await sharp(Buffer.from(data, 'base64')).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toBuffer()
      await writeFile(`public/pieces/${set}/${code}-${size}.webp`, image)
      bytes += image.length
    }
    total += bytes
    console.log(`${set} at ${size}: ${Object.keys(files).length} images, ${(bytes / 1024).toFixed(0)} KB`)
  }
}
await close()
console.log(`${(total / 1024).toFixed(0)} KB in total`)
