import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  Game,
  describeMove,
  expectedScore,
  findOpening,
  nextRating,
  premoveTargets,
  readTypedMove,
} from '../../src/core/index.ts'
import type { OpeningBook } from '../../src/core/index.ts'

const typed = (game: Game, text: string) => {
  const result = readTypedMove(game, text)
  return result.ok ? result.move.san : result.message
}

describe('typed moves', () => {
  it.each([
    ['Nf3', 'Nf3'],
    ['nf3', 'Nf3'],
    [' e4 ', 'e4'],
    ['e2e4', 'e4'],
    ['E4', 'e4'],
  ])('reads %s from the starting position', (text, san) => {
    expect(typed(new Game(), text)).toBe(san)
  })

  it('reads castling with letters or zeros, and captures with or without the x', () => {
    const castle = new Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    expect(typed(castle, '0-0')).toBe('O-O')
    expect(typed(castle, 'o-o-o')).toBe('O-O-O')
    expect(typed(castle, 'OO')).toBe('O-O')
    const capture = Game.fromPgn('1. e4 d5')
    expect(typed(capture, 'exd5')).toBe('exd5')
    expect(typed(capture, 'ed5')).toBe('exd5')
    expect(typed(capture, 'e4d5')).toBe('exd5')
  })

  it('tells a bishop from a b-pawn by its capital letter', () => {
    const game = new Game('4k3/8/8/8/2n5/1P1B4/8/4K3 w - - 0 1')
    expect(typed(game, 'Bxc4')).toBe('Bxc4')
    expect(typed(game, 'bxc4')).toBe('bxc4')
  })

  it('asks for the piece when a pawn promotes', () => {
    const game = new Game('8/P6k/8/8/8/8/8/K7 w - - 0 1')
    expect(typed(game, 'a8=Q')).toBe('a8=Q')
    expect(typed(game, 'a8n')).toBe('a8=N')
    expect(typed(game, 'a7a8r')).toBe('a8=R')
    expect(typed(game, 'a8')).toContain('promote')
    expect(typed(game, 'a7a8')).toContain('promote')
  })

  it('explains a move it cannot use', () => {
    const rooks = new Game('4k3/8/8/8/8/8/K7/R6R w - - 0 1')
    expect(typed(rooks, 'Rd1')).toBe('More than one piece can go there. Try Rad1 or Rhd1.')
    expect(typed(new Game(), 'Qh5')).toBe("Qh5 isn't a legal move here.")
    expect(typed(new Game(), '')).toContain('Type a move')
  })
})

describe('moves in words', () => {
  it('reads out captures, castling, promotion and check', () => {
    const words = (pgn: string) => {
      const last = Game.fromPgn(pgn).lastMove
      return last ? describeMove(last) : ''
    }
    expect(words('1. Nf3')).toBe('White knight to f3')
    expect(words('1. e4 d5 2. exd5')).toBe('White pawn takes pawn on d5')
    expect(words('1. f3 e5 2. g4 Qh4#')).toBe('Black queen to h4, checkmate')
    expect(words('1. e4 e5 2. Nf3 Nf6 3. Bc4 Bc5 4. O-O')).toBe('White castles kingside')
    expect(words('1. e4 a6 2. e5 d5 3. exd6')).toBe('White pawn takes pawn on d6 en passant')
    const promote = new Game('7k/P7/8/8/8/8/8/K7 w - - 0 1')
    const move = promote.play('a8=Q+')
    expect(move && describeMove(move)).toBe('White pawn to a8, promotes to queen, check')
  })
})

describe('opening names', () => {
  const book = JSON.parse(readFileSync('public/openings.json', 'utf8')) as OpeningBook

  it('names the opening, and keeps the name once the game leaves the list', () => {
    expect(findOpening(book, Game.fromPgn('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6'))?.name).toBe(
      'Sicilian Defense: Najdorf Variation',
    )
    expect(findOpening(book, Game.fromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. a3 h5 5. h3 h4'))?.name).toContain(
      'Ruy Lopez',
    )
    expect(findOpening(book, new Game())).toBeNull()
  })

  it('finds the same opening when the moves come in another order', () => {
    const usual = findOpening(book, Game.fromPgn('1. d4 d5 2. c4 e6 3. Nc3 Nf6'))
    const swapped = findOpening(book, Game.fromPgn('1. c4 Nf6 2. Nc3 e6 3. d4 d5'))
    expect(usual).not.toBeNull()
    expect(swapped).toEqual(usual)
  })
})

describe('ratings', () => {
  it('follows the Elo formula', () => {
    expect(expectedScore(1200, 1200)).toBe(0.5)
    expect(expectedScore(1600, 1200)).toBeCloseTo(0.909, 3)
    expect(nextRating(1200, 1200, 1, 0)).toBe(1220)
    expect(nextRating(1200, 1200, 0.5, 0)).toBe(1200)
    expect(nextRating(1200, 1600, 1, 50)).toBe(1218)
    expect(nextRating(100, 2000, 0, 0)).toBe(100)
  })
})

describe('premove squares', () => {
  it('uses the piece alone on the board, so later captures stay possible', () => {
    const start = new Game().fen
    expect(premoveTargets(start, 'b8').sort()).toEqual(['a6', 'c6', 'd7'])
    expect(premoveTargets(start, 'e7').sort()).toEqual(['d6', 'e5', 'e6', 'f6'])
    expect(premoveTargets(start, 'd8')).toHaveLength(21)
    expect(premoveTargets(start, 'e8').sort()).toEqual(['c8', 'd7', 'd8', 'e7', 'f7', 'f8', 'g8'])
    expect(premoveTargets(start, 'e4')).toEqual([])
  })
})
