import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('no page shares its address with a file or folder in public', () => {
  // Hosts serve real files first, so a folder called "puzzles" would hide the /puzzles page.
  const app = readFileSync('src/App.tsx', 'utf8')
  const pages = [...app.matchAll(/\[\/\^\\\/(\w+)/g)].map((match) => match[1])
  expect(pages.length).toBeGreaterThan(5)
  for (const page of pages) expect(existsSync(`public/${page}`), page).toBe(false)
})
