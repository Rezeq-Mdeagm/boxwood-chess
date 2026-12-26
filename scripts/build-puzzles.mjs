// Turns the Lichess puzzle database (6 million puzzles, free for any use under CC0) into a small pack for the app.
// Run: npm run puzzles            downloads the database and builds the pack (about 300 MB to download)
//      npm run puzzles -- FILE    uses a copy you already have
import { createReadStream } from 'node:fs'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { zstdDecompressSync } from 'node:zlib'
import { Game, parseUci, turnFromFen } from '../src/core/index.ts'

const SOURCE = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const OUTPUT = 'public/puzzle-files'

const WANTED = 20_000
const PER_FILE = 500
const DAILY = 500
const MIN_POPULARITY = 90
const MIN_PLAYS = 1000
const LOW = 400
const HIGH = 2800
const STEP = 50

/** The themes players can choose, spread evenly at every rating. */
const MAIN = ['fork', 'pin', 'skewer', 'discoveredAttack', 'sacrifice', 'endgame', 'mateIn1', 'mateIn2', 'mateIn3']
/** Tags that say nothing a player can learn from. */
const SKIP = new Set(['short', 'long', 'veryLong', 'oneMove', 'master', 'masterVsMaster', 'superGM', 'mate', 'middlegame', 'opening'])
/** How many candidates to hold for each rating band and theme while reading. */
const HOLD = 420

let seed = 20261226
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}

const bands = Array.from({ length: (HIGH - LOW) / STEP }, () => new Map([...MAIN, 'other'].map((theme) => [theme, { seen: 0, kept: [] }])))

const open = async (file) => {
  if (file) return createReadStream(file, { highWaterMark: 1 << 20 })
  console.log(`Downloading ${SOURCE}`)
  const response = await fetch(SOURCE)
  if (!response.ok || !response.body) throw new Error(`The database could not be downloaded: ${response.status}`)
  return Readable.fromWeb(response.body)
}

const SKIPPABLE = 0x184d2a50

/**
 * The file is a row of independent zstd frames. In front of each one, a small "skippable" frame
 * says how many bytes it takes up, so the frames can be unpacked one at a time.
 */
async function* unpack(stream) {
  let waiting = []
  let size = 0
  let need = 12
  let frame = 0
  for await (const chunk of stream) {
    waiting.push(chunk)
    size += chunk.length
    while (size >= need) {
      const data = waiting.length === 1 ? waiting[0] : Buffer.concat(waiting)
      const part = data.subarray(0, need)
      waiting = need < size ? [data.subarray(need)] : []
      size -= need
      if (frame) {
        yield zstdDecompressSync(part)
        frame = 0
        need = 12
      } else {
        if (part.readUInt32LE(0) >>> 4 !== SKIPPABLE >>> 4 || part.readUInt32LE(4) !== 4) {
          throw new Error("The database isn't packed the way this script expects.")
        }
        frame = part.readUInt32LE(8)
        need = frame
      }
    }
  }
  if (size) throw new Error('The database is cut short. Download it again.')
}

async function* linesOf(buffers) {
  let rest = ''
  const decoder = new TextDecoder()
  for await (const buffer of buffers) {
    const lines = (rest + decoder.decode(buffer, { stream: true })).split('\n')
    rest = lines.pop()
    yield lines
  }
  if (rest) yield [rest]
}

let read = 0
let suitable = 0
for await (const lines of linesOf(unpack(await open(process.argv[2])))) {
  for (const line of lines) {
    if (line.startsWith('PuzzleId') || !line) continue
    read += 1
    if (read % 1_000_000 === 0) console.log(`${read / 1_000_000} million read, ${suitable} suitable`)
    const [id, fen, moves, rating, , popularity, plays, themes] = line.split(',')
    const level = Number(rating)
    if (Number(popularity) < MIN_POPULARITY || Number(plays) < MIN_PLAYS || level < LOW || level >= HIGH) continue
    suitable += 1
    const tags = themes.split(' ')
    const main = MAIN.filter((theme) => tags.includes(theme))
    const band = bands[Math.floor((level - LOW) / STEP)]
    for (const theme of main.length ? main : ['other']) {
      // Reservoir sampling: every suitable puzzle has the same chance of being held.
      const group = band.get(theme)
      group.seen += 1
      if (group.kept.length < HOLD) group.kept.push({ id, fen, moves, rating: level, tags })
      else {
        const slot = Math.floor(random() * group.seen)
        if (slot < HOLD) group.kept[slot] = { id, fen, moves, rating: level, tags }
      }
    }
  }
}
console.log(`${read} puzzles read, ${suitable} are popular and well tested`)

/** Plays the puzzle through, so nothing broken gets into the pack. */
const works = ({ fen, moves, tags }) => {
  try {
    const game = new Game(fen)
    const list = moves.split(' ')
    if (list.length < 2 || list.length % 2) return false
    for (const uci of list) {
      const move = parseUci(uci)
      if (!move || !game.play(move)) return false
    }
    const mate = tags.some((tag) => tag.startsWith('mateIn'))
    return !mate || game.outcome()?.reason === 'checkmate'
  } catch {
    return false
  }
}

const available = bands.map((band) => new Set([...band.values()].flatMap((group) => group.kept.map((puzzle) => puzzle.id))).size)

/** Shares `total` out evenly between the bands. Bands that run short pass their share on. */
const share = (total) => {
  const quota = available.map(() => 0)
  let left = Math.min(total, available.reduce((sum, count) => sum + count, 0))
  while (left > 0) {
    const open = quota.map((_, index) => index).filter((index) => quota[index] < available[index])
    if (!open.length) break
    const each = Math.max(1, Math.floor(left / open.length))
    for (const index of open) {
      const take = Math.min(each, available[index] - quota[index], left)
      quota[index] += take
      left -= take
    }
  }
  return quota
}

const chosen = new Map()
const pickFrom = (band, count) => {
  const queues = [...band.entries()].map(([theme, group]) => ({
    theme,
    list: group.kept.filter((puzzle) => !chosen.has(puzzle.id)).sort(() => random() - 0.5),
  }))
  const taken = Object.fromEntries(queues.map(({ theme }) => [theme, 0]))
  let picked = 0
  while (picked < count) {
    // Take next from whichever theme has the fewest so far. "Other" keeps some variety at a lower rate.
    const open = queues.filter((queue) => queue.list.length)
    if (!open.length) break
    open.sort((a, b) => taken[a.theme] * (a.theme === 'other' ? 1.6 : 1) - taken[b.theme] * (b.theme === 'other' ? 1.6 : 1))
    const puzzle = open[0].list.pop()
    if (chosen.has(puzzle.id) || !works(puzzle)) continue
    chosen.set(puzzle.id, puzzle)
    picked += 1
    const main = MAIN.filter((theme) => puzzle.tags.includes(theme))
    for (const theme of main.length ? main : ['other']) taken[theme] += 1
  }
}
share(WANTED).forEach((count, index) => pickFrom(bands[index], count))
const pack = [...chosen.values()].sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1))

// The daily puzzles are a separate set of medium difficulty, so nobody meets one early.
const before = new Set(chosen.keys())
const middle = bands.map((_, index) => index).filter((index) => LOW + index * STEP >= 1000 && LOW + index * STEP < 1900)
for (const index of middle) pickFrom(bands[index], Math.ceil(DAILY / middle.length))
const daily = [...chosen.values()].filter((puzzle) => !before.has(puzzle.id)).sort(() => random() - 0.5).slice(0, DAILY)

const themes = [...new Set([...pack, ...daily].flatMap((puzzle) => puzzle.tags))].filter((tag) => tag && !SKIP.has(tag)).sort()
/** [id, position, moves, rating, theme numbers] */
const compact = ({ id, fen, moves, rating, tags }) => [id, fen, moves, rating, tags.flatMap((tag) => (themes.includes(tag) ? [themes.indexOf(tag)] : []))]

await mkdir(OUTPUT, { recursive: true })
for (const name of await readdir(OUTPUT)) await rm(`${OUTPUT}/${name}`)
const files = []
for (let start = 0; start < pack.length; start += PER_FILE) {
  const part = pack.slice(start, start + PER_FILE)
  const name = `${String(files.length + 1).padStart(2, '0')}.json`
  await writeFile(`${OUTPUT}/${name}`, JSON.stringify(part.map(compact)))
  files.push({
    file: name,
    from: part[0].rating,
    to: part.at(-1).rating,
    count: part.length,
    // How many puzzles of every kind are inside, so a file is only fetched when it has what is needed.
    themes: Object.fromEntries(
      themes.map((theme) => [theme, part.filter((puzzle) => puzzle.tags.includes(theme)).length]).filter(([, amount]) => amount),
    ),
  })
}
await writeFile(`${OUTPUT}/daily.json`, JSON.stringify(daily.map(compact)))
await writeFile(
  `${OUTPUT}/index.json`,
  JSON.stringify({ source: 'Lichess puzzle database, CC0', built: new Date().toISOString().slice(0, 10), total: pack.length, daily: daily.length, themes, files }),
)

const count = (list, theme) => list.filter((puzzle) => puzzle.tags.includes(theme)).length
console.log(`${pack.length} puzzles in ${files.length} files, plus ${daily.length} daily puzzles`)
console.log('Themes:', MAIN.map((theme) => `${theme} ${count(pack, theme)}`).join(', '))
const perHundred = {}
for (const puzzle of pack) perHundred[Math.floor(puzzle.rating / 100) * 100] = (perHundred[Math.floor(puzzle.rating / 100) * 100] ?? 0) + 1
console.log('Ratings:', Object.entries(perHundred).map(([from, total]) => `${from}: ${total}`).join(', '))
const white = pack.filter((puzzle) => turnFromFen(puzzle.fen) === 'b').length
console.log(`Player has White in ${white} and Black in ${pack.length - white}`)
