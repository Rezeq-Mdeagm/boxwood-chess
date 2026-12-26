import { describe, expect, it } from 'vitest'
import { Game, ImportError, START_FEN, capturedPieces, materialBalance } from '../../src/core/index.ts'

const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}

const randomGame = (seed: number, plies: number, fen?: string): Game => {
  const random = seeded(seed)
  const game = new Game(fen)
  while (game.ply < plies && !game.outcome()) {
    const moves = game.legalMoves()
    const move = moves[Math.floor(random() * moves.length)]
    if (!move || !game.play(move)) throw new Error('Random game got stuck')
  }
  return game
}

describe('saving and restoring as PGN', () => {
  it('keeps every move and position through 40 random games', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const game = randomGame(seed, 160)
      const restored = Game.fromPgn(game.toPgn())
      expect(restored.uciMoves).toEqual(game.uciMoves)
      expect(restored.fen).toBe(game.fen)
      expect(restored.outcome()).toEqual(game.outcome())
    }
  })

  it('remembers earlier positions, so threefold repetition survives a refresh', () => {
    const game = new Game()
    for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1']) game.play(san)
    const fromPgn = Game.fromPgn(game.toPgn())
    fromPgn.play('Ng8')
    expect(fromPgn.outcome()).toEqual({ winner: null, reason: 'threefold' })
    // The same game rebuilt from its position alone has forgotten them. This is why games are saved as PGN.
    const fromFen = Game.fromFen(game.fen)
    fromFen.play('Ng8')
    expect(fromFen.outcome()).toBeNull()
  })

  it('keeps the custom starting position, players, result and clock times', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 10'
    const game = new Game(fen)
    game.play('Kd7')
    game.play('e4')
    const pgn = game.toPgn({
      headers: { White: 'Ada', Black: 'Bruno' },
      outcome: { winner: 'w', reason: 'resignation' },
      clocks: [299_000, 58_400],
    })
    expect(pgn).toContain('[White "Ada"]')
    expect(pgn).toContain('[Result "1-0"]')
    expect(pgn).toContain('[%clk 0:04:59]')
    expect(pgn).toContain('[%clk 0:00:58.4]')
    expect(pgn.trim().endsWith('1-0')).toBe(true)
    const restored = Game.fromPgn(pgn)
    expect(restored.startFen).toBe(fen)
    expect(restored.fen).toBe(game.fen)
    expect(restored.storedClocks()).toEqual([299_000, 58_400])
    expect(restored.headers['Black']).toBe('Bruno')
  })

  it('restores an empty game', () => {
    expect(Game.fromPgn(new Game().toPgn()).fen).toBe(START_FEN)
  })
})

describe('importing', () => {
  it('reads PGN with comments, variations, symbols and Windows line ends', () => {
    const pgn = [
      '[Event "Casual"]',
      '[White "A"]',
      '[Black "B"]',
      '[Result "*"]',
      '',
      '1. e4 {best by test} e5 2. Nf3 (2. f4 exf4 3. Nf3) 2... Nc6 $1 3. Bb5! a6?! *',
    ].join('\r\n')
    expect(Game.fromPgn(pgn).uciMoves).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'])
  })

  it('reads bare moves and keeps the first of several games', () => {
    expect(Game.fromPgn('1. d4 d5 2. c4').ply).toBe(3)
    const two = '[Event "One"]\n\n1. e4 e5 1-0\n\n[Event "Two"]\n\n1. d4 d5 2. c4 0-1\n'
    expect(Game.fromPgn(two).uciMoves).toEqual(['e2e4', 'e7e5'])
  })

  it('explains what is wrong instead of failing silently', () => {
    expect(() => Game.fromPgn('')).toThrow(ImportError)
    expect(() => Game.fromPgn('hello there')).toThrow(ImportError)
    expect(() => Game.fromPgn('1. e4 e5 2. Ke3')).toThrow(/isn't legal/)
    expect(() => Game.fromFen('not a position')).toThrow(ImportError)
    expect(() => Game.fromFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(ImportError)
    expect(() => Game.fromFen('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')).toThrow(/still in check/)
  })

  it('accepts a FEN with the last fields missing', () => {
    expect(Game.fromFen('4k3/8/8/8/8/8/4P3/4K3 w').play('e4')?.san).toBe('e4')
    expect(Game.fromFen('  4k3/8/8/8/8/8/4P3/4K3   w - -  ').turn).toBe('w')
  })
})

describe('undo and stepping through moves', () => {
  it('goes back exactly one position at a time', () => {
    const game = randomGame(7, 60)
    const positions = Array.from({ length: game.ply + 1 }, (_, ply) => game.fenAt(ply))
    while (game.ply) {
      game.undo()
      expect(game.fen).toBe(positions[game.ply])
    }
    expect(game.undo()).toEqual([])
  })

  it('forgets undone positions, so they do not count towards a repetition', () => {
    const game = new Game()
    for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) game.play(san)
    expect(game.outcome()?.reason).toBe('threefold')
    game.undo(2)
    game.play('d4')
    expect(game.outcome()).toBeNull()
  })

  it('never changes a list of moves that was handed out earlier', () => {
    const game = new Game()
    game.play('e4')
    const before = game.moves
    game.play('e5')
    game.undo(2)
    expect(before.map((move) => move.san)).toEqual(['e4'])
  })
})

describe('captured pieces and material', () => {
  it('lists what each side has taken, strongest first', () => {
    const game = new Game()
    for (const san of ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxg2', 'Bxg2']) game.play(san)
    expect(capturedPieces(game.moves)).toEqual({ w: ['q', 'p'], b: ['p', 'p'] })
    expect(materialBalance(game.fen)).toBe(8)
  })

  it('counts a promoted pawn at its new value', () => {
    const game = new Game('7k/P7/8/8/8/8/8/K7 w - - 0 1')
    game.play('a8=Q+')
    expect(materialBalance(game.fen)).toBe(9)
  })
})
