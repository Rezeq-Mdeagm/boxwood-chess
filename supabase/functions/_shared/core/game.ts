// Copied from src/core/game.ts by scripts/sync-core.mjs. Change the original.
import { Chess, DEFAULT_POSITION, validateFen } from 'chess.js'
import type { Move } from 'chess.js'
import { opposite } from './types.ts'
import type {
  Color,
  Destinations,
  MoveInput,
  MoveKind,
  Outcome,
  Piece,
  PieceType,
  PlayedMove,
  PromotionPiece,
  Square,
} from './types.ts'

export const START_FEN: string = DEFAULT_POSITION

/** Thrown when imported text isn't a game or position we can use. The message is written for players. */
export class ImportError extends Error {
  override name = 'ImportError'
}

export type BoardMap = ReadonlyMap<Square, Piece>

const kindOf = (move: Move): MoveKind => {
  if (move.isKingsideCastle()) return 'castle-king'
  if (move.isQueensideCastle()) return 'castle-queen'
  if (move.isEnPassant()) return 'en-passant'
  return move.captured ? 'capture' : 'normal'
}

const toPlayed = (move: Move): PlayedMove => ({
  from: move.from,
  to: move.to,
  ...(move.promotion ? { promotion: move.promotion as PromotionPiece } : {}),
  color: move.color,
  piece: move.piece,
  ...(move.captured ? { captured: move.captured } : {}),
  kind: kindOf(move),
  san: move.san,
  uci: move.lan,
  check: move.san.endsWith('+') || move.san.endsWith('#'),
  mate: move.san.endsWith('#'),
  fenBefore: move.before,
  fenAfter: move.after,
})

export const parseUci = (uci: string): MoveInput | null => {
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci.trim().toLowerCase())
  if (!match) return null
  const [, from, to, promotion] = match
  return {
    from: from as Square,
    to: to as Square,
    ...(promotion ? { promotion: promotion as PromotionPiece } : {}),
  }
}

export const toUci = (move: MoveInput): string => `${move.from}${move.to}${move.promotion ?? ''}`

export const boardFromFen = (fen: string): BoardMap => {
  const map = new Map<Square, Piece>()
  const rows = (fen.split(' ')[0] ?? '').split('/')
  rows.forEach((row, rowIndex) => {
    let file = 0
    for (const char of row) {
      const skip = Number(char)
      if (skip) {
        file += skip
        continue
      }
      const square = `${'abcdefgh'[file]}${8 - rowIndex}` as Square
      const type = char.toLowerCase() as PieceType
      map.set(square, { type, color: char === type ? 'b' : 'w' })
      file += 1
    }
  })
  return map
}

export const turnFromFen = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w')

export const kingSquare = (fen: string, color: Color): Square | null => {
  for (const [square, piece] of boardFromFen(fen)) if (piece.type === 'k' && piece.color === color) return square
  return null
}

/**
 * One game of chess. chess.js decides every rule. This class adds the things
 * a game needs around it: why it ended, typed history and clean import and export.
 */
export class Game {
  readonly startFen: string
  #moves: readonly PlayedMove[] = []
  /** The position on the board. A copy of a game sets it up only when something asks for it. */
  #chess: Chess | null
  /** Whether #chess has seen every move. A copy starts from its last position instead. */
  #whole = true
  /** A practice board may leave out the kings. chess.js still decides how everything moves. */
  readonly #loose: boolean

  constructor(startFen: string = START_FEN, practice = false) {
    this.#loose = practice
    this.#chess = this.#setUp(startFen)
    this.startFen = startFen
  }

  #setUp(fen: string): Chess {
    return new Chess(fen, { skipValidation: this.#loose })
  }

  get #position(): Chess {
    return (this.#chess ??= this.#setUp(this.fenAt(this.ply)))
  }

  /** chess.js with every move in memory, which counting repetitions needs. Replays the game if it has to. */
  get #history(): Chess {
    if (this.#whole && this.#chess) return this.#chess
    const chess = this.#setUp(this.startFen)
    for (const { from, to, promotion } of this.#moves) chess.move({ from, to, ...(promotion ? { promotion } : {}) })
    this.#whole = true
    return (this.#chess = chess)
  }

  static fromFen(text: string): Game {
    const fen = text.trim().replace(/\s+/g, ' ')
    if (!fen) throw new ImportError('Paste a position first.')
    // Many sites copy only the first few fields of a FEN, so fill in the rest.
    const fields = fen.split(' ')
    const defaults = ['', 'w', '-', '-', '0', '1']
    const full = defaults.map((value, index) => fields[index] ?? value).join(' ')
    const check = validateFen(full)
    if (!check.ok) throw new ImportError("That isn't a chess position. Check that you copied the whole FEN.")
    try {
      const game = new Game(full)
      const waiting = opposite(game.turn)
      const king = game.kingSquare(waiting)
      if (king && game.#position.isAttacked(king, game.turn)) {
        throw new ImportError('That position is impossible: the side that just moved is still in check.')
      }
      return game
    } catch (error) {
      if (error instanceof ImportError) throw error
      throw new ImportError("That isn't a chess position. Check that you copied the whole FEN.")
    }
  }

  static fromPgn(text: string): Game {
    const pgn = text.replace(/^\uFEFF/, '').trim()
    if (!pgn) throw new ImportError('Paste a game first.')
    const chess = new Chess()
    try {
      chess.loadPgn(firstGame(pgn))
    } catch (error) {
      const detail = error instanceof Error && /Invalid move in PGN: (.+)$/.exec(error.message)?.[1]
      throw new ImportError(
        detail
          ? `The game has a move that isn't legal: ${detail}.`
          : "That isn't a game we can read. Check that you copied the whole PGN.",
      )
    }
    const headers = chess.getHeaders()
    const hasContent = chess.history().length > 0 || Boolean(headers['FEN'])
    const looksLikePgn = /^\s*\[/m.test(pgn) || chess.history().length > 0
    if (!hasContent && !looksLikePgn) {
      throw new ImportError("That isn't a game we can read. Check that you copied the whole PGN.")
    }
    const game = new Game(headers['FEN'] ?? START_FEN)
    game.#chess = chess
    game.#moves = chess.history({ verbose: true }).map(toPlayed)
    return game
  }

  /**
   * Builds a game from engine-style moves. Throws if any of them is illegal.
   * Given an earlier version of the same game, it only plays what is new.
   */
  static fromUci(moves: readonly string[], startFen: string = START_FEN, earlier: Game | null = null): Game {
    let known = 0
    if (earlier?.startFen === startFen) {
      while (known < moves.length && moves[known] === earlier.#moves[known]?.uci) known += 1
    }
    const game = earlier && known ? earlier.branch(known) : new Game(startFen)
    for (const uci of moves.slice(known)) {
      const input = parseUci(uci)
      if (!input || !game.play(input)) throw new ImportError(`The game has a move that isn't legal: ${uci}.`)
    }
    return game
  }

  get fen(): string {
    return this.#position.fen()
  }

  get turn(): Color {
    return this.#position.turn()
  }

  get ply(): number {
    return this.#moves.length
  }

  get moves(): readonly PlayedMove[] {
    return this.#moves
  }

  get lastMove(): PlayedMove | null {
    return this.#moves.at(-1) ?? null
  }

  get uciMoves(): string[] {
    return this.#moves.map((move) => move.uci)
  }

  get headers(): Record<string, string> {
    return this.#position.getHeaders()
  }

  get inCheck(): boolean {
    return this.#position.inCheck()
  }

  board(): BoardMap {
    return boardFromFen(this.fen)
  }

  pieceAt(square: Square): Piece | null {
    return this.#position.get(square) ?? null
  }

  kingSquare(color: Color): Square | null {
    return this.#position.findPiece({ type: 'k', color })[0] ?? null
  }

  /** The squares a side attacks this one from, whether or not those pieces could legally move here. */
  attackers(square: Square, by: Color): Square[] {
    return this.#position.attackers(square, by)
  }

  /** How many legal moves there are. Much quicker than listing them. */
  countMoves(): number {
    return this.#position.moves().length
  }

  /** The same position with the other side to move, which shows what that side threatens. Null while a king is in check. */
  passed(): Game | null {
    if (this.inCheck) return null
    const fields = this.fen.split(' ')
    fields[1] = fields[1] === 'w' ? 'b' : 'w'
    fields[3] = '-'
    return new Game(fields.join(' '), this.#loose)
  }

  /** The position after the given number of half-moves. Zero is the starting position. */
  fenAt(ply: number): string {
    if (ply <= 0) return this.startFen
    return this.#moves[Math.min(ply, this.#moves.length) - 1]?.fenAfter ?? this.startFen
  }

  legalMoves(square?: Square): PlayedMove[] {
    const chess = this.#position
    return (square ? chess.moves({ verbose: true, square }) : chess.moves({ verbose: true })).map(toPlayed)
  }

  /**
   * Where each piece of the side to move can go. It looks at one piece when that piece is touched,
   * because working out every move in the position is slow enough to notice on a phone.
   */
  destinations(): Destinations {
    const { fen } = this
    const found = new Map<Square, readonly Square[]>()
    return {
      get: (square) => {
        let list = found.get(square)
        if (!list) {
          // If the game has moved on, this list is out of date and nothing in it may be played.
          const moves = this.fen === fen ? this.#position.moves({ verbose: true, square }) : []
          list = [...new Set(moves.map((move) => move.to))]
          found.set(square, list)
        }
        return list
      },
    }
  }

  needsPromotion(from: Square, to: Square): boolean {
    // Only a pawn reaching the last row can promote, so most moves need no further look.
    if (!/[18]$/.test(to) || this.pieceAt(from)?.type !== 'p') return false
    return this.#position.moves({ verbose: true, square: from }).some((move) => move.to === to && move.isPromotion())
  }

  /** Plays a move if it is legal. Returns null, and changes nothing, if it isn't. */
  play(input: MoveInput | string): PlayedMove | null {
    if (typeof input !== 'string' && !input.promotion && this.needsPromotion(input.from, input.to)) return null
    try {
      const move = toPlayed(this.#position.move(typeof input === 'string' ? input : { ...input }))
      this.#moves = [...this.#moves, move]
      return move
    } catch {
      return null
    }
  }

  undo(plies = 1): PlayedMove[] {
    const kept = Math.max(0, this.#moves.length - plies)
    const undone = this.#moves.slice(kept)
    this.#moves = this.#moves.slice(0, kept)
    if (this.#whole) undone.forEach(() => this.#chess?.undo())
    else this.#chess = null
    return undone
  }

  /** The result the rules force in this position, or null if play goes on. */
  outcome(): Outcome | null {
    const chess = this.#position
    if (chess.isCheckmate()) return { winner: opposite(this.turn), reason: 'checkmate' }
    if (chess.isStalemate()) return { winner: null, reason: 'stalemate' }
    if (chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient-material' }
    // A position can't have come back twice until eight moves in a row have been neither captures nor pawn moves.
    const quiet = Number(chess.fen().split(' ')[4])
    if (quiet >= 8 && this.#history.isThreefoldRepetition()) return { winner: null, reason: 'threefold' }
    if (chess.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty-moves' }
    return null
  }

  /** The game as PGN. Clock times, if given, are stored after each move in the usual [%clk] form. */
  toPgn(options: { headers?: Record<string, string>; outcome?: Outcome | null; clocks?: readonly (number | null)[] } = {}): string {
    const outcome = options.outcome === undefined ? this.outcome() : options.outcome
    const result = resultCode(outcome)
    const tags: Record<string, string> = {
      ...ROSTER,
      ...options.headers,
      Result: result,
      ...(this.startFen === START_FEN ? {} : { SetUp: '1', FEN: this.startFen }),
      ...(outcome ? { Termination: outcome.reason } : {}),
    }
    const words: string[] = []
    let number = Number(this.startFen.split(' ')[5]) || 1
    this.#moves.forEach((move, index) => {
      if (move.color === 'w') words.push(`${number}.`)
      else if (index === 0) words.push(`${number}.`, '...')
      words.push(move.san)
      const clock = options.clocks?.[index]
      if (typeof clock === 'number') words.push(`{[%clk ${clockTag(clock)}]}`)
      if (move.color === 'b') number += 1
    })
    words.push(result)
    const lines = Object.entries(tags).map(([name, value]) => `[${name} "${tagText(value)}"]`)
    return [...lines, '', ...wrap(words, 80)].join('\n')
  }

  /** Clock times stored in the PGN this game was loaded from, one per move. */
  storedClocks(): (number | null)[] {
    const byFen = new Map(this.#position.getComments().map(({ fen, comment }) => [fen, comment]))
    return this.#moves.map((move) => parseClockTag(byFen.get(move.fenAfter) ?? ''))
  }

  perft(depth: number): number {
    return this.#position.perft(depth)
  }

  /** A separate copy of the game, up to a number of half-moves. Quick, however long the game is. */
  branch(ply: number = this.ply): Game {
    const copy = new Game(this.startFen, this.#loose)
    copy.#moves = this.#moves.slice(0, Math.max(0, ply))
    copy.#chess = null
    copy.#whole = false
    return copy
  }

  clone(): Game {
    return this.branch()
  }
}

/** The seven tags that every PGN file starts with, in their usual order. */
const ROSTER = { Event: '?', Site: '?', Date: '????.??.??', Round: '?', White: '?', Black: '?', Result: '*' }

/** Tag values sit between double quotes, and many programs can't read an escaped one. */
const tagText = (value: string): string => value.replace(/"/g, "'").replace(/\\/g, '/').replace(/\s+/g, ' ')

const wrap = (words: readonly string[], width: number): string[] => {
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines
}

export const resultCode = (outcome: Outcome | null): string => {
  if (!outcome || outcome.reason === 'aborted' || outcome.reason === 'both-left') return '*'
  if (outcome.winner === 'w') return '1-0'
  if (outcome.winner === 'b') return '0-1'
  return '1/2-1/2'
}

const clockTag = (ms: number): string => {
  const total = Math.max(0, ms) / 1000
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = (total % 60).toFixed(1).replace(/\.0$/, '')
  return `${hours}:${String(minutes).padStart(2, '0')}:${seconds.padStart(seconds.includes('.') ? 4 : 2, '0')}`
}

const parseClockTag = (comment: string): number | null => {
  const match = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(comment)
  if (!match) return null
  return Math.round((Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000)
}

/** Files can hold many games. Keep the first one. */
const firstGame = (pgn: string): string => {
  const text = pgn.replace(/\r\n?/g, '\n')
  const next = /\n\s*\n(?=\[Event\s)/g
  let match: RegExpExecArray | null
  while ((match = next.exec(text))) {
    // The first blank line separates the tags from the moves, so skip it.
    const before = text.slice(0, match.index)
    if (/\n\s*\n|^[^[]/.test(before.trim())) return before
  }
  return text
}
