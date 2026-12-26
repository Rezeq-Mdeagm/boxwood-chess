// Reduces the 3D models to 32 x 32 sprites with a five-step color ramp, the way many 16-bit games were made.
// Run: npm run pixels  (the page server is started for you)
import { writeFile } from 'node:fs/promises'
import { openStudio } from './models/open-studio.mjs'

const { page, close } = await openStudio()
const sprites = await page.evaluate(() => window.sprites())
await close()
const body = Object.entries(sprites)
  .map(([type, rows]) => `  ${type}: [\n${rows.map((row) => `    '${row}',`).join('\n')}\n  ],`)
  .join('\n')
await writeFile(
  'src/pieces/pixel/sprites.ts',
  `import type { PieceType } from '../../core/index.ts'

/**
 * 32 x 32 sprites. A dot is clear, 0 is the outline, 1 to 5 run from shadow to highlight,
 * and x is a detail such as an eye. Made by scripts/build-pixels.mjs, then touched up by hand.
 */
export const SPRITES: Record<PieceType, readonly string[]> = {
${body}
}
`,
)
for (const [type, rows] of Object.entries(sprites)) console.log(type, '\n' + rows.join('\n'))
