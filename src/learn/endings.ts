import { Game, bestCapture } from '../core/index.ts'
import type { Color, PieceType, Square } from '../core/index.ts'

// Endings every player meets sooner or later. You play them out against the engine at full strength.

export interface Ending {
  id: string
  title: string
  note: string
  goal: 'win' | 'draw'
  side: Color
  /** How to go about it. */
  plan: string
  /** The figure on its tile. */
  piece: PieceType
  /** A fixed position, or the white pieces to place anew each time against a lone king. */
  start: string | readonly PieceType[]
}

export const ENDINGS: readonly Ending[] = [
  {
    id: 'two-rooks',
    title: 'Two rooks',
    note: 'The ladder',
    goal: 'win',
    side: 'w',
    piece: 'r',
    start: ['r', 'r'],
    plan: 'One rook holds a line, the other checks on the next one. Climb like a ladder, and move a rook far away when the king comes close.',
  },
  {
    id: 'queen',
    title: 'King and queen',
    note: 'The most common win',
    goal: 'win',
    side: 'w',
    piece: 'q',
    start: ['q'],
    plan: "Keep the queen a knight's jump away from the king to push him to the edge. Then bring your own king. Beware of stalemate.",
  },
  {
    id: 'rook',
    title: 'King and rook',
    note: 'Cut the king off',
    goal: 'win',
    side: 'w',
    piece: 'r',
    start: ['r'],
    plan: 'The rook shuts the king into a box. Make the box smaller together with your own king, and give check when the kings face each other.',
  },
  {
    id: 'two-bishops',
    title: 'Two bishops',
    note: 'Side by side',
    goal: 'win',
    side: 'w',
    piece: 'b',
    start: ['b', 'b'],
    plan: 'Next to each other, the bishops build a wall the king can not cross. Drive him into a corner, with your king in front.',
  },
  {
    id: 'bishop-knight',
    title: 'Bishop and knight',
    note: 'The hardest one',
    goal: 'win',
    side: 'w',
    piece: 'n',
    start: ['b', 'n'],
    plan: "Mate is only possible in a corner of the bishop's color. You have fifty moves. Many strong players fail at this one.",
  },
  {
    id: 'opposition',
    title: 'King in front of the pawn',
    note: 'The opposition',
    goal: 'win',
    side: 'w',
    piece: 'k',
    start: '8/4k3/8/4K3/4P3/8/8/8 b - - 0 1',
    plan: "Lead with the king, not with the pawn. When the kings face each other and it is the other side's move, he has to give way.",
  },
  {
    id: 'hold-pawn',
    title: 'Stop the pawn',
    note: 'Save half a point',
    goal: 'draw',
    side: 'w',
    piece: 'p',
    start: '8/8/8/4k3/4p3/8/4K3/8 w - - 0 1',
    plan: 'Stay in front of the pawn. Step straight back when you have to, and face the king again as soon as he comes forward.',
  },
  {
    id: 'lucena',
    title: 'Building a bridge',
    note: 'Rook and pawn, winning',
    goal: 'win',
    side: 'w',
    piece: 'r',
    start: '6K1/4k1P1/8/8/8/8/7r/5R2 w - - 0 1',
    plan: 'Your king is shut in front of his own pawn. Bring the rook to the fourth row first. It will block the checks when the king comes out.',
  },
  {
    id: 'philidor',
    title: 'The third-row defense',
    note: 'Rook and pawn, holding',
    goal: 'draw',
    side: 'b',
    piece: 'r',
    start: '3k4/7R/8/3PK3/8/8/8/1r6 b - - 0 1',
    plan: 'Put your rook on the row in front of the pawn, so the white king can not come closer. When the pawn steps there, check from behind.',
  },
  {
    id: 'queen-pawn',
    title: 'Queen against a pawn',
    note: 'One step from a new queen',
    goal: 'win',
    side: 'w',
    piece: 'q',
    start: '3Q4/8/8/8/8/8/3pk3/7K w - - 0 1',
    plan: 'Come closer with checks until the king has to step in front of his pawn. That gives your own king time to walk up.',
  },
]

export const findEnding = (id: string): Ending | null => ENDINGS.find((ending) => ending.id === id) ?? null

const FILES = 'abcdefgh'
const squareAt = (file: number, rank: number) => `${FILES[file]}${rank + 1}` as Square
const dark = (square: Square) => (FILES.indexOf(square[0] as string) + Number(square[1])) % 2 === 1

const toFen = (pieces: ReadonlyMap<Square, string>): string =>
  Array.from({ length: 8 }, (_, row) => {
    let text = ''
    let gap = 0
    for (let file = 0; file < 8; file += 1) {
      const piece = pieces.get(squareAt(file, 7 - row))
      if (piece) {
        text += `${gap || ''}${piece}`
        gap = 0
      } else gap += 1
    }
    return `${text}${gap || ''}`
  }).join('/')

/** The position to start from. Basic checkmates get a new one each time, with the lone king near the middle. */
export const setUpEnding = ({ start }: Ending, random: () => number = Math.random): Game => {
  if (typeof start === 'string') return new Game(start)
  const pick = (from: number, to: number) => from + Math.floor(random() * (to - from + 1))
  for (;;) {
    const pieces = new Map<Square, string>([[squareAt(pick(2, 5), pick(2, 5)), 'k']])
    const place = (piece: string, fits: (square: Square) => boolean = () => true) => {
      for (;;) {
        const square = squareAt(pick(0, 7), pick(0, 7))
        if (pieces.has(square) || !fits(square)) continue
        pieces.set(square, piece)
        return square
      }
    }
    place('K')
    const [first, second] = start
    const one = place((first as string).toUpperCase())
    // Two bishops of one color could never give checkmate.
    if (second) place(second.toUpperCase(), (square) => first !== 'b' || second !== 'b' || dark(square) !== dark(one))
    try {
      const game = Game.fromFen(`${toFen(pieces)} w - - 0 1`)
      const threatened = game.passed()
      if (!game.outcome() && threatened && !bestCapture(threatened)) return game
    } catch {
      // The kings stood next to each other, or Black was in check already. Try again.
    }
  }
}
