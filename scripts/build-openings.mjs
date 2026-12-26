// Builds public/openings.json from the CC0 list at https://github.com/lichess-org/chess-openings
// Run: npm run openings
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { Game, positionKey } from '../src/core/index.ts'

const SOURCE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master'
const localFolder = process.argv[2]

const read = async (volume) => {
  if (localFolder) return readFile(`${localFolder}/${volume}.tsv`, 'utf8')
  const response = await fetch(`${SOURCE}/${volume}.tsv`)
  if (!response.ok) throw new Error(`Could not download ${volume}.tsv: ${response.status}`)
  return response.text()
}

const book = {}
const seen = new Map()
/** How many named lines go through each position, which tells big roads from side streets. */
const traffic = new Map()
let longest = 0
for (const volume of ['a', 'b', 'c', 'd', 'e']) {
  const lines = (await read(volume)).trim().split('\n').slice(1)
  for (const line of lines) {
    const [eco, name, pgn] = line.split('\t')
    const game = Game.fromPgn(pgn)
    longest = Math.max(longest, game.ply)
    const key = positionKey(game.fen)
    const place = game.fen.split(' ').slice(0, 4).join(' ')
    if (seen.has(key) && seen.get(key) !== place) throw new Error(`Two positions share the key ${key}`)
    seen.set(key, place)
    // When two names share a position, keep the shorter, more general one.
    if (!book[key] || name.length < book[key][1].length) book[key] = [eco, name]
    for (const passed of new Set(Array.from({ length: game.ply }, (_, ply) => positionKey(game.fenAt(ply + 1))))) traffic.set(passed, (traffic.get(passed) ?? 0) + 1)
  }
}
for (const [key, entry] of Object.entries(book)) entry.push(traffic.get(key) ?? 1)
await mkdir('public', { recursive: true })
await writeFile('public/openings.json', JSON.stringify(book))
console.log(`${Object.keys(book).length} named positions, longest line ${longest} half-moves`)
