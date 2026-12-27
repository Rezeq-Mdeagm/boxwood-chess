import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Game, PuzzleRun, explainMiss, explainMove, explainReply, factsOf, markMove, parseUci } from '../../src/core/index.ts'
import type { MoveInput, PlayedMove, Puzzle } from '../../src/core/index.ts'
import { PACK } from '../../src/puzzles/library.ts'

const after = (fen: string, uci: string): { before: Game; move: PlayedMove } => {
  const before = new Game(fen)
  const move = before.branch().play(parseUci(uci) as MoveInput)
  if (!move) throw new Error(`${uci} is not legal in ${fen}`)
  return { before, move }
}
const say = (fen: string, uci: string) => {
  const { before, move } = after(fen, uci)
  return explainMove(before, move).join(' ')
}

describe('explaining a move', () => {
  it('names a fork and both targets', () => {
    expect(say('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7')).toBe('The knight attacks the king and the rook on a8 at the same time.')
  })
  it('names a pin to the king', () => {
    expect(say('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')).toContain('It pins the knight on c6: moving it would leave the king in check.')
  })
  it('names a skewer', () => {
    expect(say('8/8/4k3/8/8/8/4q3/R5K1 b - - 0 1', 'e2d2')).not.toContain('falls')
    expect(say('4q3/8/4k3/8/8/8/8/R5K1 w - - 0 1', 'a1e1')).toContain('The king has to step away, and then the queen on e8 falls.')
  })
  it('names a discovered check and the piece that gives it', () => {
    expect(say('4k3/8/8/8/4N3/8/8/4RK2 w - - 0 1', 'e4c5')).toContain('The knight steps aside, and the rook on e1 gives check.')
  })
  it('sees a double check', () => {
    expect(say('4k3/8/8/8/4N3/8/8/4RK2 w - - 0 1', 'e4f6')).toContain('Double check')
  })
  it('says when a captured piece was unprotected, and when it was a trade', () => {
    expect(say('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5')).toContain('Takes the knight on d5, which nothing protected.')
    expect(say('4k3/8/4p3/3r4/8/8/8/3RK3 w - - 0 1', 'd1d5')).toBe('Takes the rook on d5.')
  })
  it('explains the three classic mates', () => {
    expect(say('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toBe('Checkmate. The king is shut in behind its own pawns.')
    expect(say('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', 'g5f7')).toBe('Checkmate. The king is boxed in by its own pieces, and nothing can take the knight.')
    expect(say('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4', 'h5f7')).toBe(
      "Checkmate. The king can't take the queen because the bishop on c4 protects it.",
    )
  })
  it('sees a sacrifice, and what it threatens', () => {
    const { before, move } = after('r4rk1/ppp2ppp/8/8/8/3B4/PPP2PPP/3RQ1K1 w - - 0 1', 'd3h7')
    const facts = factsOf(before, move)
    expect(facts.offered).toMatchObject({ square: 'h7', type: 'b', net: 2 })
    expect(markMove(move, facts)).toBe('brilliant')
    expect(explainMove(before, move)[0]).toBe('Gives up the bishop for a pawn.')
    expect(say('6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', 'd1a4')).toContain('It threatens checkmate with Qa8#.')
  })
  it('marks quiet moves and small promotions as tricky', () => {
    const quiet = after('6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', 'd1a4')
    expect(markMove(quiet.move, factsOf(quiet.before, quiet.move))).toBe('tricky')
    const small = after('8/2P1k3/8/8/8/8/8/4K3 w - - 0 1', 'c7c8n')
    expect(markMove(small.move, factsOf(small.before, small.move))).toBe('tricky')
  })
  it('explains the other side of a line', () => {
    const forced = after('6rk/8/8/7Q/8/8/8/K7 b - - 0 1', 'h8g7')
    expect(explainReply(forced.before, forced.move)).toEqual(['The king steps out of check.', 'It was the only legal move.'])
    const block = after('k7/8/8/8/8/8/1r6/K6Q b - - 0 1', 'b2b7')
    expect(explainReply(block.before, block.move)[0]).toBe('Blocks the check with the rook.')
  })
  it('says why a wrong move fails, or nothing at all', () => {
    expect(explainMiss(after('7k/8/5KQ1/8/8/8/8/8 w - - 0 1', 'g6f7').move)).toContain('stalemate')
    expect(explainMiss(after('6k1/8/8/3q4/8/8/8/3RK3 w - - 0 1', 'd1d4').move)).toBe('Black can win the rook on d4.')
    expect(explainMiss(after('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4').move)).toBeNull()
  })
})

describe('explaining real puzzles', () => {
  type Row = [string, string, string, number, number[]]
  const folder = `public/puzzle-files/${PACK}`
  const index = JSON.parse(readFileSync(`${folder}/index.json`, 'utf8')) as { themes: string[]; files: { file: string }[] }
  const puzzles: Puzzle[] = index.files.flatMap(({ file }) =>
    (JSON.parse(readFileSync(`${folder}/${file}`, 'utf8')) as Row[])
      .filter((_, position) => position % 250 === 0)
      .map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(' '), rating, themes: themes.map((theme) => index.themes[theme] as string) })),
  )

  it('always has something to say, and never says it wrong about mates', () => {
    let spoken = 0
    let total = 0
    for (const puzzle of puzzles) {
      const run = new PuzzleRun(puzzle)
      while (!run.solved) {
        const before = run.game.branch()
        const previous = run.game.lastMove
        if (run.waitingForReply) {
          const reply = run.reply() as PlayedMove
          expect(explainReply(before, reply, previous).length).toBeGreaterThan(0)
          continue
        }
        run.attempt(run.expected as MoveInput)
        const move = run.game.lastMove as PlayedMove
        const words = explainMove(before, move, previous)
        total += 1
        if (words.length) spoken += 1
        expect(words.join(' ').startsWith('Checkmate')).toBe(move.mate)
      }
    }
    expect(puzzles.length).toBeGreaterThan(400)
    expect(spoken / total).toBeGreaterThan(0.85)
  }, 120_000)

  it('agrees with the tags people gave the puzzles', () => {
    const share = (theme: string, test: (facts: ReturnType<typeof factsOf>, move: PlayedMove) => boolean) => {
      const tagged = puzzles.filter((puzzle) => puzzle.themes.includes(theme))
      const found = tagged.filter((puzzle) => {
        const run = new PuzzleRun(puzzle)
        let hit = false
        while (!run.solved) {
          const before = run.game.branch()
          const previous = run.game.lastMove
          if (run.waitingForReply) {
            run.reply()
            continue
          }
          run.attempt(run.expected as MoveInput)
          const move = run.game.lastMove as PlayedMove
          hit ||= test(factsOf(before, move, previous), move)
        }
        return hit
      })
      return found.length / tagged.length
    }
    expect(share('fork', (facts) => Boolean(facts.fork))).toBeGreaterThan(0.85)
    expect(share('sacrifice', (facts) => Boolean(facts.offered))).toBeGreaterThan(0.8)
    expect(share('discoveredAttack', (facts) => Boolean(facts.opened))).toBeGreaterThan(0.6)
    expect(share('doubleCheck', (facts) => facts.doubleCheck)).toBeGreaterThan(0.95)
    expect(share('quietMove', (facts, move) => markMove(move, facts) === 'tricky')).toBeGreaterThan(0.7)
  }, 120_000)
})

describe('quiet moves', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  it('says what an opening move is for', () => {
    expect(say(START, 'e2e4')).toBe('Takes space in the center. It opens a line for the queen and bishop.')
    expect(say(START, 'g1f3')).toBe('Brings the knight into the game.')
    // Nothing certain to say about this one.
    expect(say(START, 'h2h3')).toBe('')
  })

  it('sees a piece being rescued, protected or attacked', () => {
    // The pawn on d4 attacks the knight on c3.
    expect(say('4k3/8/8/8/3p4/2N5/8/4K3 w - - 0 1', 'c3a2')).toBe('Moves the knight out of danger.')
    expect(say('4k3/8/8/6b1/8/8/3N4/2K4R w - - 0 1', 'h1h2')).toBe('')
    expect(say('4k3/8/8/4p3/8/2n5/8/R3KN2 b - - 0 1', 'c3d5')).toBe('')
    expect(say('4k3/8/5r2/8/8/8/3B4/4K3 w - - 0 1', 'd2c3')).toBe('Attacks the rook on f6.')
    expect(say('r3k3/8/8/8/N7/8/8/1R2K3 w - - 0 1', 'b1b4')).toBe('Protects the knight on a4.')
  })

  it('knows open files and pawns that nothing can stop', () => {
    expect(say('4k3/ppp2ppp/8/8/8/8/PPP2PPP/R3K3 w - - 0 1', 'a1d1')).toBe('Puts the rook on the open d-file.')
    expect(say('8/4k3/8/P7/8/8/8/4K3 w - - 0 1', 'a5a6')).toBe('Pushes a pawn that no other pawn can stop. It needs 2 more steps to become a queen.')
    expect(say('8/4k3/P7/8/8/8/8/4K3 w - - 0 1', 'a6a7')).toBe('The pawn is one step from becoming a queen.')
  })
})
