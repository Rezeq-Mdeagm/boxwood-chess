import type { Game } from './game.ts'

export interface Opening {
  eco: string
  name: string
}

/** Position key -> [ECO code, name, number of named lines that go through it]. Built from the lichess-org/chess-openings list by scripts/build-openings.mjs. */
export type OpeningBook = Readonly<Record<string, readonly [eco: string, name: string, lines?: number]>>

/** A position without its move counters, so the same opening is found whatever order it was played in. */
export const positionKey = (fen: string): string => {
  const [placement = '', turn = 'w', castling = '-', enPassant = '-'] = fen.split(' ')
  return hash53(`${placement} ${turn} ${castling} ${enPassant}`).toString(36)
}

/** cyrb53, a small public-domain string hash. The build script checks the list for clashes. */
const hash53 = (text: string): number => {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

/** The last half-move that reached a named position, or 0. No named line in the list is longer than 40 half-moves. */
export const openingDepth = (book: OpeningBook, game: Game, upToPly = game.ply): number => {
  for (let ply = Math.min(upToPly, 40); ply > 0; ply -= 1) if (book[positionKey(game.fenAt(ply))]) return ply
  return 0
}

/** The most specific named opening the game has reached so far. */
export const findOpening = (book: OpeningBook, game: Game, upToPly = game.ply): Opening | null => {
  const entry = book[positionKey(game.fenAt(openingDepth(book, game, upToPly)))]
  return entry ? { eco: entry[0], name: entry[1] } : null
}

export interface BookMove {
  uci: string
  san: string
  name: string
}

/** The moves from here that lead to a named position, with the busiest roads first. */
export const bookMoves = (book: OpeningBook, game: Game): BookMove[] =>
  game
    .legalMoves()
    .flatMap((move) => {
      const entry = book[positionKey(move.fenAfter)]
      return entry ? [{ uci: move.uci, san: move.san, name: entry[1], lines: entry[2] ?? 0 }] : []
    })
    .sort((a, b) => b.lines - a.lines)
    .map(({ uci, san, name }) => ({ uci, san, name }))
