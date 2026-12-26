import { describe, expect, it } from 'vitest'
import { Game, PROMOTION_PIECES, START_FEN, describeOutcome } from '../../src/core/index.ts'
import type { Outcome, Square } from '../../src/core/index.ts'

const play = (moves: string, fen?: string): Game => {
  const game = new Game(fen)
  for (const san of moves.split(/\s+/).filter((word) => word && !/^\d+\.+$/.test(word))) {
    if (!game.play(san)) throw new Error(`Illegal move in test: ${san}`)
  }
  return game
}

const canGo = (game: Game, from: Square, to: Square) => Boolean(game.destinations().get(from)?.includes(to))

describe('move generation (perft)', () => {
  it.each([
    [1, 20],
    [2, 400],
    [3, 8902],
    [4, 197281],
  ])('starting position, depth %i gives %i', (depth, nodes) => {
    expect(new Game().perft(depth)).toBe(nodes)
  })

  // Published counts for positions chosen to stress castling, en passant and promotion.
  it.each([
    ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
    ['rook endgame', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238],
    ['promotions', 'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', 3, 9483],
  ])('%s position matches the published count', (_name, fen, depth, nodes) => {
    expect(new Game(fen).perft(depth)).toBe(nodes)
  })
})

describe('castling', () => {
  const open = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'

  it('allows both sides when the path is clear and moves the rook too', () => {
    const game = new Game(open)
    expect(canGo(game, 'e1', 'g1')).toBe(true)
    expect(canGo(game, 'e1', 'c1')).toBe(true)
    expect(game.play({ from: 'e1', to: 'g1' })?.kind).toBe('castle-king')
    expect(game.pieceAt('f1')).toEqual({ type: 'r', color: 'w' })
    expect(game.play({ from: 'e8', to: 'c8' })?.kind).toBe('castle-queen')
    expect(game.pieceAt('d8')).toEqual({ type: 'r', color: 'b' })
  })

  it('is refused through a checked square, out of check and into check', () => {
    const throughCheck = new Game('r3k2r/ppppp1pp/8/8/5r2/8/PPPPP1PP/R3K2R w KQkq - 0 1')
    expect(canGo(throughCheck, 'e1', 'g1')).toBe(false)
    expect(throughCheck.play({ from: 'e1', to: 'g1' })).toBeNull()
    expect(throughCheck.play('O-O')).toBeNull()
    expect(canGo(throughCheck, 'e1', 'c1')).toBe(true)
    const outOfCheck = new Game('r3k2r/pppp1ppp/8/8/4r3/8/PPPP1PPP/R3K2R w KQkq - 0 1')
    expect(canGo(outOfCheck, 'e1', 'g1')).toBe(false)
    expect(canGo(outOfCheck, 'e1', 'c1')).toBe(false)
    const intoCheck = new Game('r3k2r/pppppp1p/8/8/6r1/8/PPPPPP1P/R3K2R w KQkq - 0 1')
    expect(canGo(intoCheck, 'e1', 'g1')).toBe(false)
  })

  it('is allowed when only the rook passes an attacked square', () => {
    const game = new Game('r3k2r/p1pppppp/8/8/1r6/8/P1PPPPPP/R3K2R w KQkq - 0 1')
    expect(canGo(game, 'e1', 'c1')).toBe(true)
  })

  it('is lost for good once the king or that rook has moved', () => {
    const king = play('Kd1 a6 Ke1 a5', open)
    expect(canGo(king, 'e1', 'g1')).toBe(false)
    expect(canGo(king, 'e1', 'c1')).toBe(false)
    const rook = play('Rg1 a6 Rh1 a5', open)
    expect(canGo(rook, 'e1', 'g1')).toBe(false)
    expect(canGo(rook, 'e1', 'c1')).toBe(true)
  })

  it('is lost when the rook is captured on its own square', () => {
    const game = play('Bxh8', 'r3k2r/8/8/8/8/2B5/8/4K3 w kq - 0 1')
    expect(canGo(game, 'e8', 'g8')).toBe(false)
    expect(canGo(game, 'e8', 'c8')).toBe(true)
  })
})

describe('en passant', () => {
  it('works on the very next move and takes the pawn that passed', () => {
    const game = play('e4 a6 e5 d5')
    const move = game.play({ from: 'e5', to: 'd6' })
    expect(move?.kind).toBe('en-passant')
    expect(game.pieceAt('d5')).toBeNull()
  })

  it('is gone one move later', () => {
    const game = play('e4 a6 e5 d5 h3 h6')
    expect(canGo(game, 'e5', 'd6')).toBe(false)
    expect(game.play({ from: 'e5', to: 'd6' })).toBeNull()
  })

  it('needs a two-square pawn move', () => {
    const game = play('e4 d6 e5 a6 h3 d5', undefined)
    expect(canGo(game, 'e5', 'd6')).toBe(false)
  })

  it('is refused when it would uncover a check', () => {
    const game = play('e5', '8/4p3/8/2KP3r/8/8/8/7k b - - 0 1')
    expect(canGo(game, 'd5', 'e6')).toBe(false)
  })
})

describe('promotion', () => {
  const ready = '3n3k/2P5/8/8/8/8/8/K7 w - - 0 1'

  it('offers queen, rook, bishop and knight, with and without a capture', () => {
    const game = new Game(ready)
    for (const to of ['c8', 'd8'] as const) {
      const offered = game.legalMoves('c7').filter((move) => move.to === to).map((move) => move.promotion)
      expect(offered.sort()).toEqual([...PROMOTION_PIECES].sort())
    }
  })

  it.each(PROMOTION_PIECES)('can promote to %s', (promotion) => {
    const game = new Game(ready)
    expect(game.needsPromotion('c7', 'c8')).toBe(true)
    expect(game.play({ from: 'c7', to: 'c8', promotion })?.promotion).toBe(promotion)
    expect(game.pieceAt('c8')).toEqual({ type: promotion, color: 'w' })
  })

  it('never picks a piece for the player', () => {
    const game = new Game(ready)
    expect(game.play({ from: 'c7', to: 'c8' })).toBeNull()
    expect(game.fen).toBe(ready)
  })
})

describe('moves that are always refused', () => {
  it('refuses to leave the king in check, move out of turn or move an empty square', () => {
    const pinned = new Game('4k3/8/8/8/4r3/8/4N3/4K3 w - - 0 1')
    expect(pinned.legalMoves('e2')).toEqual([])
    expect(pinned.play({ from: 'e2', to: 'c3' })).toBeNull()
    const start = new Game()
    expect(start.play({ from: 'e7', to: 'e5' })).toBeNull()
    expect(start.play({ from: 'e4', to: 'e5' })).toBeNull()
    expect(start.fen).toBe(START_FEN)
    expect(start.ply).toBe(0)
  })
})

describe('endings', () => {
  it('checkmate names the winner', () => {
    expect(play('f3 e5 g4 Qh4#').outcome()).toEqual({ winner: 'b', reason: 'checkmate' })
    expect(play('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#').outcome()).toEqual({ winner: 'w', reason: 'checkmate' })
  })

  it('stalemate is a draw', () => {
    expect(play('Qg6', '7k/8/8/6Q1/8/8/8/K7 w - - 0 1').outcome()).toEqual({ winner: null, reason: 'stalemate' })
  })

  it.each([
    ['king against king', '8/8/4k3/8/8/3K4/8/8 w - - 0 1', true],
    ['king and bishop against king', '8/8/4k3/8/8/3KB3/8/8 w - - 0 1', true],
    ['king and knight against king', '8/8/4k3/8/8/3KN3/8/8 b - - 0 1', true],
    ['bishops on the same shade', '8/5b2/4k3/8/8/3KB3/8/8 w - - 0 1', false],
    ['bishops on one shade each side', '8/6b1/4k3/8/8/3KB3/8/8 w - - 0 1', true],
    ['two knights against king', '8/8/4k3/8/8/3KNN2/8/8 w - - 0 1', false],
    ['king and pawn against king', '8/8/4k3/8/8/3KP3/8/8 w - - 0 1', false],
    ['king and rook against king', '8/8/4k3/8/8/3KR3/8/8 w - - 0 1', false],
  ])('insufficient material: %s', (_name, fen, drawn) => {
    const outcome = new Game(fen).outcome()
    expect(outcome?.reason === 'insufficient-material').toBe(drawn)
  })

  it('capturing the last mating piece ends the game at once', () => {
    const game = play('Kxe3', '8/8/8/8/8/3kR3/8/5K2 b - - 0 1')
    expect(game.outcome()).toEqual({ winner: null, reason: 'insufficient-material' })
  })

  it('threefold repetition is a draw on the third time, not the second', () => {
    const game = play('Nf3 Nf6 Ng1 Ng8')
    expect(game.outcome()).toBeNull()
    for (const san of ['Nf3', 'Nf6', 'Ng1']) game.play(san)
    expect(game.outcome()).toBeNull()
    game.play('Ng8')
    expect(game.outcome()).toEqual({ winner: null, reason: 'threefold' })
  })

  it('threefold repetition does not need the moves to be in a row', () => {
    const game = play('Nf3 Nf6 Ng1 Ng8 Nc3 Nc6 Nb1 Nb8')
    expect(game.outcome()).toEqual({ winner: null, reason: 'threefold' })
  })

  it('a position with different castling rights is not a repetition', () => {
    const game = play('e4 e5 Ke2 Ke7 Ke1 Ke8 Ke2 Ke7 Ke1')
    // The board looks the same as after 1...e5 three times, but castling was still possible the first time.
    game.play('Ke8')
    expect(game.outcome()).toBeNull()
  })

  it('the fifty-move rule counts fifty moves by each side and resets on a pawn move', () => {
    const nearly = '8/8/4k3/8/8/3K4/7R/8 w - - 98 80'
    const game = new Game(nearly)
    game.play('Rh3')
    expect(game.outcome()).toBeNull()
    game.play('Ke7')
    expect(game.outcome()).toEqual({ winner: null, reason: 'fifty-moves' })
    const reset = play('a4', '8/8/4k3/8/8/3K4/P6R/8 w - - 99 80')
    expect(reset.outcome()).toBeNull()
  })

  it('checkmate on the last allowed move still wins', () => {
    const game = play('Rh8#', '3k4/8/3K4/8/8/8/7R/8 w - - 99 90')
    expect(game.outcome()).toEqual({ winner: 'w', reason: 'checkmate' })
  })

  it('says why every kind of game ended', () => {
    const outcomes: Outcome[] = [
      { winner: 'w', reason: 'checkmate' },
      { winner: null, reason: 'stalemate' },
      { winner: null, reason: 'insufficient-material' },
      { winner: null, reason: 'threefold' },
      { winner: null, reason: 'fifty-moves' },
      { winner: 'b', reason: 'timeout' },
      { winner: null, reason: 'timeout-insufficient' },
      { winner: 'b', reason: 'resignation' },
      { winner: null, reason: 'agreement' },
      { winner: 'w', reason: 'abandoned' },
      { winner: null, reason: 'aborted' },
      { winner: null, reason: 'both-left' },
      { winner: 'w', reason: 'imported' },
    ]
    for (const outcome of outcomes) {
      const { title, detail } = describeOutcome(outcome)
      expect(title.length).toBeGreaterThan(3)
      expect(detail.length).toBeGreaterThan(10)
      expect(detail).not.toContain('undefined')
    }
    expect(describeOutcome({ winner: 'b', reason: 'timeout' }).detail).toBe('White ran out of time.')
  })
})
