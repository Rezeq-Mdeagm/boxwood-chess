// Copies the shared rules code next to the Edge Functions, so the server runs the same files as the app.
// Run: npm run functions:core  (the tests fail if you forget)
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'

const FILES = ['types.ts', 'game.ts', 'material.ts', 'clock.ts', 'online.ts']
const target = 'supabase/functions/_shared/core'
await mkdir(target, { recursive: true })
for (const name of await readdir(target)) await rm(`${target}/${name}`)
for (const name of FILES) {
  const source = await readFile(`src/core/${name}`, 'utf8')
  await writeFile(`${target}/${name}`, `// Copied from src/core/${name} by scripts/sync-core.mjs. Change the original.\n${source}`)
}
console.log(`Copied ${FILES.length} files to ${target}`)
