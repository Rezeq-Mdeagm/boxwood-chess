// Turns the Lichess puzzle database (6 million puzzles, free for any use under CC0) into the pack for the app.
// Run: npm run puzzles            downloads the database and builds the pack (about 300 MB to download)
//      npm run puzzles -- FILE    uses a copy you already have
import { createReadStream } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { gzipSync, zstdDecompressSync } from 'node:zlib'
import { Game, parseUci, turnFromFen } from '../src/core/index.ts'
import { CATEGORIES } from '../src/puzzles/categories.ts'
import { PACK } from '../src/puzzles/library.ts'

const SOURCE = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const OUTPUT = `public/puzzle-files/${PACK}`
/** The pack before this one. Its daily puzzles keep their days. */
const FIRST = 'public/puzzle-files'

const PER_FILE = 500
/** Easy puzzles are mostly mates. For each of them, this many others come along, so rated puzzles stay varied. */
const OTHERS = 1.2
const DAILY = 1500
const LOW = 400
const HIGH = 3000
const STEP = 50

/** How many puzzles each category gets, if there are that many good ones. */
const PLENTY = 3000
const MORE = { fork: 7000, mateIn1: 5000, mateIn2: 6500, mateIn3: 4500, pin: 5000, skewer: 4000, discoveredAttack: 4500, sacrifice: 7000, sicilian: 2500 }
const NAMED = 1500

/** Tags that say nothing a player can learn from. */
const SKIP = new Set(['short', 'long', 'veryLong', 'oneMove', 'master', 'masterVsMaster', 'superGM', 'mate', 'middlegame'])

/** Families of openings, by the names the database gives them. */
const OPENINGS = [
  ['italian', /^Italian_Game/],
  ['ruyLopez', /^Ruy_Lopez/],
  ['scotch', /^Scotch_Game/],
  ['vienna', /^Vienna_|^Bishops_Opening_Vienna/],
  ['kingsGambit', /^Kings_Gambit/],
  ['fourKnights', /^Four_Knights_Game/],
  ['petrov', /^(Russian_Game|Petrovs_Defense)/],
  ['philidor', /^Philidor_Defense/],
  ['sicilian', /^Sicilian_Defense/],
  ['french', /^French_Defense/],
  ['caroKann', /^Caro-Kann_Defense/],
  ['scandinavian', /^Scandinavian_Defense/],
  ['pirc', /^Pirc_Defense/],
  ['queensGambit', /^Queens_Gambit/],
  ['london', /^((Queens_Pawn_Game|Indian_Defense)_(Accelerated_)?)?London_System/],
  ['slav', /^(Semi-)?Slav_Defense/],
  ['kingsIndian', /^Kings_Indian_Defense/],
  ['nimzoIndian', /^Nimzo-Indian_Defense/],
  ['benoni', /^Benoni_Defense/],
  ['dutch', /^Dutch_Defense/],
  ['english', /^English_Opening/],
]
const openingOf = (names) => names && OPENINGS.find(([, name]) => names.split(' ').some((tag) => name.test(tag)))?.[0]

const KINDS = CATEGORIES.map((category) => category.id)
const wantedOf = (kind) => MORE[kind] ?? (kind.endsWith('Mate') && !['backRankMate', 'smotheredMate'].includes(kind) ? 2000 : OPENINGS.some(([id]) => id === kind) ? NAMED : PLENTY)

/** How well a puzzle is liked and tested, from 0 for the best down to 2. Null is not good enough. */
const classOf = (popularity, plays, deviation) =>
  popularity >= 90 && plays >= 500 && deviation <= 100 ? 0 : popularity >= 85 && plays >= 100 && deviation <= 115 ? 1 : popularity >= 70 && plays >= 30 ? 2 : null
/** How many candidates to hold for each category and rating band while reading, by class. */
const HOLD = [420, 160, 60]

let seed = 20261227
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
const shuffle = (list) => {
  for (let index = list.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    ;[list[index], list[other]] = [list[other], list[index]]
  }
  return list
}

const BANDS = (HIGH - LOW) / STEP
const bandOf = (rating) => Math.floor((rating - LOW) / STEP)
const holder = (sizes) => sizes.map((size) => ({ size, seen: 0, kept: [] }))
/** Reservoir sampling: every suitable puzzle has the same chance of being held. */
const offer = (group, puzzle) => {
  group.seen += 1
  if (group.kept.length < group.size) group.kept.push(puzzle)
  else {
    const slot = Math.floor(random() * group.seen)
    if (slot < group.size) group.kept[slot] = puzzle
  }
}
const candidates = new Map(KINDS.map((kind) => [kind, Array.from({ length: BANDS }, () => holder(HOLD))]))
/** Everything that isn't a mate, to go with the mates. */
const others = Array.from({ length: BANDS }, () => holder([3200, 1200]))
const forDays = holder([6000])
const isMate = ({ tags }) => tags.some((tag) => tag.startsWith('mateIn'))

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

// ---- The daily puzzles that have a day already ----

const readOld = async () => {
  try {
    const { themes } = JSON.parse(await readFile(`${FIRST}/index.json`, 'utf8'))
    return JSON.parse(await readFile(`${FIRST}/daily.json`, 'utf8')).map(([id, fen, moves, rating, tags]) => ({ id, fen, moves, rating, tags: tags.map((tag) => themes[tag]) }))
  } catch {
    return []
  }
}
const daily = await readOld()
const taken = new Set(daily.map((puzzle) => puzzle.id))

let read = 0
let suitable = 0
for await (const lines of linesOf(unpack(await open(process.argv[2])))) {
  for (const line of lines) {
    if (line.startsWith('PuzzleId') || !line) continue
    read += 1
    if (read % 1_000_000 === 0) console.log(`${read / 1_000_000} million read, ${suitable} suitable`)
    const [id, fen, moves, rating, deviation, popularity, plays, themes, , names] = line.split(',')
    const level = Number(rating)
    const quality = classOf(Number(popularity), Number(plays), Number(deviation))
    if (quality === null || level < LOW || level >= HIGH || taken.has(id)) continue
    suitable += 1
    const opening = openingOf(names)
    const tags = [...themes.split(' ').filter((tag) => tag && !SKIP.has(tag)), ...(opening ? [opening] : [])]
    const puzzle = { id, fen, moves, rating: level, tags }
    const band = bandOf(level)
    for (const tag of tags) {
      const group = candidates.get(tag)
      if (group) offer(group[band][quality], puzzle)
    }
    if (quality < 2 && !isMate(puzzle)) offer(others[band][quality], puzzle)
    if (Number(popularity) >= 95 && Number(plays) >= 3000 && level >= 1000 && level < 1900) offer(forDays[0], puzzle)
  }
}
console.log(`${read} puzzles read, ${suitable} are liked and tested well enough`)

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
    return !isMate({ tags }) || game.outcome()?.reason === 'checkmate'
  } catch {
    return false
  }
}

const chosen = new Map()
const take = (puzzle) => {
  if (chosen.has(puzzle.id) || taken.has(puzzle.id) || !works(puzzle)) return false
  chosen.set(puzzle.id, puzzle)
  return true
}

/** Shares `total` out evenly between the bands, on top of what each has. Bands that run short pass their share on. */
const share = (total, has, available) => {
  const goal = has.map((count) => count)
  let left = total - has.reduce((sum, count) => sum + count, 0)
  while (left > 0) {
    // The emptiest bands that still have something to give go first.
    const open = goal.map((_, index) => index).filter((index) => goal[index] < has[index] + available[index])
    if (!open.length) break
    const lowest = Math.min(...open.map((index) => goal[index]))
    const lows = open.filter((index) => goal[index] === lowest)
    const next = Math.min(...open.filter((index) => goal[index] > lowest).map((index) => goal[index]), Infinity)
    const step = Math.max(1, Math.min(Math.floor(left / lows.length), next - lowest))
    for (const index of lows) {
      const more = Math.min(step, has[index] + available[index] - goal[index], left)
      goal[index] += more
      left -= more
    }
  }
  return goal
}

const fill = (bands, total, counts) => {
  const has = Array.from({ length: BANDS }, () => 0)
  for (const puzzle of chosen.values()) if (counts(puzzle)) has[bandOf(puzzle.rating)] += 1
  const fresh = bands.map((classes) => classes.flatMap((group) => shuffle(group.kept.filter((puzzle) => !chosen.has(puzzle.id)))))
  const goal = share(total, has, fresh.map((list) => list.length))
  fresh.forEach((list, band) => {
    let open = goal[band] - has[band]
    // The best liked come first in the list.
    for (const puzzle of list) {
      if (open <= 0) break
      if (take(puzzle)) open -= 1
    }
  })
}

// The rarest categories choose first, so that what they pick also counts for the others.
const supply = (kind) => candidates.get(kind).reduce((sum, classes) => sum + classes.reduce((all, group) => all + group.seen, 0), 0)
for (const kind of [...KINDS].sort((a, b) => supply(a) - supply(b))) fill(candidates.get(kind), wantedOf(kind), (puzzle) => puzzle.tags.includes(kind))
console.log(`${chosen.size} puzzles for the categories`)

const mates = Array.from({ length: BANDS }, () => 0)
const rest = Array.from({ length: BANDS }, () => 0)
for (const puzzle of chosen.values()) (isMate(puzzle) ? mates : rest)[bandOf(puzzle.rating)] += 1
others.forEach((classes, band) => {
  let open = Math.ceil(mates[band] * OTHERS) - rest[band]
  for (const puzzle of classes.flatMap((group) => shuffle(group.kept))) {
    if (open <= 0) break
    if (take(puzzle)) open -= 1
  }
})
// Files are always full, so a few more fill up the last one.
const loose = shuffle(others.flatMap((classes) => classes[0].kept).filter((puzzle) => !chosen.has(puzzle.id)))
while (chosen.size % PER_FILE) take(loose.pop())
const pack = [...chosen.values()].sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1))

// The daily puzzles are a separate set of medium difficulty, so nobody meets one early. New ones only come after the old.
for (const puzzle of shuffle(forDays[0].kept)) {
  if (daily.length >= DAILY) break
  if (!chosen.has(puzzle.id) && works(puzzle)) daily.push(puzzle)
}

const themes = [...new Set([...pack, ...daily].flatMap((puzzle) => puzzle.tags))].filter((tag) => tag && !SKIP.has(tag)).sort()
const placeOf = new Map(themes.map((theme, index) => [theme, index]))
/** [id, position, moves, rating, theme numbers] */
const compact = ({ id, fen, moves, rating, tags }) => [id, fen, moves, rating, tags.flatMap((tag) => placeOf.get(tag) ?? [])]

await mkdir(OUTPUT, { recursive: true })
for (const name of await readdir(OUTPUT)) await rm(`${OUTPUT}/${name}`)
const files = []
let bytes = 0
const write = async (name, content) => {
  const text = JSON.stringify(content)
  bytes += gzipSync(text).length
  await writeFile(`${OUTPUT}/${name}`, text)
}
for (let start = 0; start < pack.length; start += PER_FILE) {
  const part = pack.slice(start, start + PER_FILE)
  const name = `${String(files.length + 1).padStart(3, '0')}.json`
  await write(name, part.map(compact))
  // How many puzzles of every kind are inside, in the order of the themes, so a file is only fetched when it has what is needed.
  const inside = themes.map(() => 0)
  for (const puzzle of part) for (const tag of puzzle.tags) if (placeOf.has(tag)) inside[placeOf.get(tag)] += 1
  files.push({ file: name, from: part[0].rating, to: part.at(-1).rating, count: part.length, themes: inside })
}
await write('daily.json', daily.map(compact))
await writeFile(
  `${OUTPUT}/index.json`,
  JSON.stringify({ source: 'Lichess puzzle database, CC0', built: new Date().toISOString().slice(0, 10), total: pack.length, daily: daily.length, bytes, themes, files }),
)

const count = (theme) => pack.filter((puzzle) => puzzle.tags.includes(theme)).length
console.log(`${pack.length} puzzles in ${files.length} files, plus ${daily.length} daily puzzles, ${(bytes / 1e6).toFixed(1)} MB to download`)
console.log('Categories:', KINDS.map((kind) => `${kind} ${count(kind)}`).join(', '))
const perHundred = {}
for (const puzzle of pack) perHundred[Math.floor(puzzle.rating / 100) * 100] = (perHundred[Math.floor(puzzle.rating / 100) * 100] ?? 0) + 1
console.log('Ratings:', Object.entries(perHundred).map(([from, amount]) => `${from}: ${amount}`).join(', '))
const white = pack.filter((puzzle) => turnFromFen(puzzle.fen) === 'b').length
console.log(`Player has White in ${white} and Black in ${pack.length - white}`)
