import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { Game, START_FEN, resultCode } from '../../src/core/index.ts'
import type { Square } from '../../src/core/index.ts'

const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}

/** Starting points with castling, en passant and promotions close by, and one that shuffles into repetitions. */
const STARTS = [
  START_FEN,
  'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1',
  '4k3/PPPP4/8/2pP4/2Pp4/8/pppp4/4K3 b - - 0 40',
  'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3',
  '6k1/8/8/8/8/8/8/R5K1 w - - 90 70',
]

/** Plays a random game on the class and on plain chess.js at the same time. */
const playBoth = (seed: number, plies: number, fen: string) => {
  const random = seeded(seed)
  const game = new Game(fen)
  const chess = new Chess(fen)
  while (game.ply < plies && !chess.isGameOver()) {
    const moves = chess.moves({ verbose: true })
    // Undoing the last pair of moves now and then makes positions come back.
    const back = game.moves.at(-2)
    const move = (random() < 0.4 && moves.find((entry) => entry.from === back?.to && entry.to === back.from)) || moves[Math.floor(random() * moves.length)]
    if (!move) break
    chess.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) })
    if (!game.play(move.san)) throw new Error(`${move.san} was refused`)
  }
  return { game, chess }
}

const reasonOf = (chess: Chess): string | null =>
  chess.isCheckmate()
    ? 'checkmate'
    : chess.isStalemate()
      ? 'stalemate'
      : chess.isInsufficientMaterial()
        ? 'insufficient-material'
        : chess.isThreefoldRepetition()
          ? 'threefold'
          : chess.isDrawByFiftyMoves()
            ? 'fifty-moves'
            : null

describe('copies of a game', () => {
  it('match chess.js in every position: moves, results and what comes next', () => {
    const reasons = new Set<string>()
    for (let seed = 1; seed <= 30; seed += 1) {
      const fen = STARTS[seed % STARTS.length] as string
      const { game } = playBoth(seed, 70, fen)
      const chess = new Chess(fen)
      for (let ply = 0; ply <= game.ply; ply += 1) {
        const copy = game.branch(ply)
        expect(copy.ply).toBe(ply)
        expect(copy.fen).toBe(chess.fen())
        expect(copy.turn).toBe(chess.turn())
        expect(copy.inCheck).toBe(chess.inCheck())
        const legal = chess.moves({ verbose: true })
        expect(copy.legalMoves().map((move) => move.san)).toEqual(legal.map((move) => move.san))
        const targets = copy.destinations()
        for (const square of new Set(legal.map((move) => move.from))) {
          expect(targets.get(square)).toEqual([...new Set(legal.filter((move) => move.from === square).map((move) => move.to))])
        }
        expect(targets.get('a4' as Square) ?? []).toEqual([...new Set(legal.filter((move) => move.from === 'a4').map((move) => move.to))])
        const reason = reasonOf(chess)
        expect(copy.outcome()?.reason ?? null).toBe(reason)
        if (reason) reasons.add(reason)
        const next = game.moves[ply]
        if (!next) break
        // The next move, played on the copy, says the same as it did in the game.
        expect(copy.play({ from: next.from, to: next.to, ...(next.promotion ? { promotion: next.promotion } : {}) })).toEqual(next)
        chess.move({ from: next.from, to: next.to, ...(next.promotion ? { promotion: next.promotion } : {}) })
        expect(copy.outcome()?.reason ?? null).toBe(reasonOf(chess))
      }
    }
    expect([...reasons]).toEqual(expect.arrayContaining(['threefold', 'fifty-moves', 'insufficient-material']))
  })

  it('never change the game they came from, and can go back past the copied moves', () => {
    const { game } = playBoth(3, 40, START_FEN)
    const { fen, uciMoves } = game
    const copy = game.clone()
    copy.undo(5)
    expect(copy.fen).toBe(game.fenAt(game.ply - 5))
    copy.undo(100)
    expect(copy.fen).toBe(START_FEN)
    expect(copy.play('e4')?.san).toBe('e4')
    expect(game.fen).toBe(fen)
    expect(game.uciMoves).toEqual(uciMoves)
  })

  it('count repetitions from before the copy was made, also after going back', () => {
    const game = new Game()
    for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1']) game.play(san)
    const copy = game.clone()
    expect(copy.outcome()).toBeNull()
    copy.play('Ng8')
    expect(copy.outcome()?.reason).toBe('threefold')
    copy.undo()
    expect(copy.outcome()).toBeNull()
    copy.play('Ng8')
    expect(copy.outcome()?.reason).toBe('threefold')
    // Each position is counted on its own: this one has been there three times, and the next is new.
    copy.play('Nf3')
    expect(copy.outcome()?.reason).toBe('threefold')
    copy.play('Nh6')
    expect(copy.outcome()).toBeNull()
  })

  it('say nothing can move once the game has gone on without them', () => {
    const game = new Game()
    const early = game.destinations()
    expect(early.get('e2')).toEqual(['e3', 'e4'])
    game.play('e4')
    expect(early.get('d2')).toEqual([])
    expect(game.destinations().get('d2')).toEqual([])
    expect(game.destinations().get('e7')).toEqual(['e6', 'e5'])
  })
})

describe('building on an earlier version of the same game', () => {
  it('gives the same game as playing it from the start, whatever changed', () => {
    const { game } = playBoth(11, 50, START_FEN)
    const all = game.uciMoves
    const same = (moves: string[], earlier: Game) => {
      const quick = Game.fromUci(moves, START_FEN, earlier)
      const slow = Game.fromUci(moves)
      expect(quick.moves).toEqual(slow.moves)
      expect(quick.fen).toBe(slow.fen)
      expect(quick.outcome()).toEqual(slow.outcome())
    }
    same(all, Game.fromUci(all.slice(0, -1)))
    same(all.slice(0, -1), Game.fromUci(all))
    same(all, Game.fromUci(all))
    same([], Game.fromUci(all))
    same(['d2d4', 'd7d5'], Game.fromUci(all))
    same(all, new Game('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'))
    expect(() => Game.fromUci([...all, 'a1a1'], START_FEN, Game.fromUci(all))).toThrow(/isn't legal/)
  })
})

describe('writing PGN', () => {
  const words = (pgn: string) => pgn.replace(/\s+/g, ' ').trim()

  it('writes the same text as chess.js, in lines of at most 80 characters', () => {
    for (let seed = 40; seed <= 70; seed += 1) {
      const fen = STARTS[seed % STARTS.length] as string
      const { game, chess } = playBoth(seed, 90, fen)
      const outcome = game.outcome()
      const headers = { Event: 'Test', Site: 'Boxwood', Date: '2026.12.26', Round: '-', White: 'Ada', Black: 'Bruno', TimeControl: '300+2' }
      for (const [name, value] of Object.entries(headers)) chess.setHeader(name, value)
      if (fen !== START_FEN) {
        chess.setHeader('SetUp', '1')
        chess.setHeader('FEN', fen)
      }
      chess.setHeader('Result', resultCode(outcome))
      if (outcome) chess.setHeader('Termination', outcome.reason)
      const pgn = game.toPgn({ headers })
      expect(words(pgn)).toBe(words(chess.pgn()))
      for (const line of pgn.split('\n')) if (!line.startsWith('[')) expect(line.length).toBeLessThanOrEqual(80)
      const again = Game.fromPgn(pgn)
      expect(again.uciMoves).toEqual(game.uciMoves)
      expect(again.outcome()).toEqual(outcome)
    }
  })

  it('writes clock times the way chess.js does', () => {
    const { game } = playBoth(5, 24, START_FEN)
    const chess = new Chess()
    const clocks = game.moves.map((_, index) => (index % 5 === 4 ? null : 300_000 - index * 1700))
    game.moves.forEach((move, index) => {
      chess.move(move.san)
      const clock = /\{(\[%clk [^\]]+\])\}/g
      const shown = [...game.toPgn({ clocks: clocks.map((time, at) => (at === index ? time : null)) }).matchAll(clock)][0]?.[1]
      if (shown) chess.setComment(shown)
    })
    expect(words(game.toPgn({ clocks }))).toBe(words(chess.pgn()))
    expect(Game.fromPgn(game.toPgn({ clocks })).storedClocks()).toEqual(clocks)
  })

  it('can be read back whatever the players are called', () => {
    const game = new Game()
    game.play('e4')
    for (const name of ['Ann "Ace" Lee', 'back\\slash', 'two\nlines', 'Žofie 🐴', '[x] {y} (z) ; %']) {
      const again = Game.fromPgn(game.toPgn({ headers: { White: name } }))
      expect(again.uciMoves).toEqual(['e2e4'])
      expect(again.headers['White']).toBe(name.replace(/"/g, "'").replace('\\', '/').replace('\n', ' '))
    }
  })
})
