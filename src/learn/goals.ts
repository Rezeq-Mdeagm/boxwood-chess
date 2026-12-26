import { Game, bestCapture, explainMiss, factsOf } from '../core/index.ts'
import type { PieceType, PlayedMove, Square } from '../core/index.ts'

/** What one move of a lesson has to do. chess.js and the board decide whether it did. */
export type Want =
  | 'check'
  | 'mate'
  | 'castle'
  | 'en-passant'
  | 'promote'
  | 'knight-promotion'
  | 'step-away'
  | 'block'
  | 'take-attacker'
  | 'free'
  | 'worth'
  | 'safe'
  | 'guard'
  | 'fork'
  | 'pin'
  | 'center'
  | 'develop-knight'
  | 'develop-bishop'

export type Goal =
  /** Land on every coin. The other side stands still. `par` is the fewest moves. */
  | { kind: 'coins'; coins: readonly Square[]; par: number }
  /** Take every piece of the other side, which stands still. */
  | { kind: 'clear'; par: number }
  | { kind: 'move'; want: Want }

const VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** What the other side can win right after a move, in pawns. */
const lossAfter = (move: PlayedMove): number => bestCapture(new Game(move.fenAfter))?.gain ?? 0

/** What a capture wins once everything has been taken back. */
const profit = (move: PlayedMove): number => (move.captured ? VALUES[move.captured] : 0) - lossAfter(move)

export const reaches = (want: Want, before: Game, move: PlayedMove): boolean => {
  switch (want) {
    case 'check':
      return move.check && lossAfter(move) === 0
    case 'mate':
      return move.mate
    case 'castle':
      return move.kind === 'castle-king' || move.kind === 'castle-queen'
    case 'en-passant':
      return move.kind === 'en-passant'
    case 'promote':
      return Boolean(move.promotion) && move.promotion === 'q' && lossAfter(move) === 0
    case 'knight-promotion':
      return move.promotion === 'n' && Boolean(factsOf(before, move).fork)
    case 'step-away':
      return before.inCheck && move.piece === 'k' && !move.captured
    case 'block':
      return before.inCheck && move.piece !== 'k' && !move.captured
    case 'take-attacker':
      return before.inCheck && Boolean(move.captured)
    case 'free':
      return Boolean(move.captured) && lossAfter(move) === 0
    case 'worth':
      return Boolean(move.captured) && before.legalMoves().every((other) => !other.captured || profit(other) <= profit(move))
    case 'safe':
      return lossAfter(move) === 0
    case 'guard': {
      const threatened = before.passed()
      const target = threatened && bestCapture(threatened)
      return Boolean(target && target.square !== move.from && !move.captured) && lossAfter(move) === 0
    }
    case 'fork':
      return Boolean(factsOf(before, move).fork) && lossAfter(move) <= (move.captured ? VALUES[move.captured] : 0)
    case 'pin':
      return Boolean(factsOf(before, move).pin) && lossAfter(move) === 0
    case 'center':
      return move.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(move.to)
    case 'develop-knight':
      return move.piece === 'n' && ['c3', 'f3', 'c6', 'f6'].includes(move.to)
    case 'develop-bishop':
      return move.piece === 'b' && lossAfter(move) === 0
  }
}

const MISSES: Record<Want, string> = {
  check: "That doesn't attack the king.",
  mate: "That isn't checkmate. The king still has a way out.",
  castle: "That isn't castling. Move the king two squares toward the rook.",
  'en-passant': "That isn't the one. Take the pawn that just moved two squares.",
  promote: 'Take the pawn to the last row and make it a queen.',
  'knight-promotion': 'Try another piece. Which one would attack the king and the queen at once?',
  'step-away': 'That works too, but this time move the king itself.',
  block: 'That works too, but this time put a piece in the way.',
  'take-attacker': 'That works too, but this time take the piece that gives check.',
  free: "That doesn't win a piece for free.",
  worth: 'You can win more than that.',
  safe: 'That leaves something to be taken.',
  guard: "Leave the knight where it is, and protect it.",
  fork: 'That attacks only one piece. Look for a move that attacks two.',
  pin: "That doesn't pin anything. Line up your piece with the king behind another one.",
  center: 'Put a pawn on one of the four squares in the middle.',
  'develop-knight': 'Bring a knight toward the center.',
  'develop-bishop': 'Bring out a bishop, to a square where nothing can take it.',
}

/** Why a move wasn't the one the lesson asks for. */
export const missed = (want: Want, move: PlayedMove): string => {
  if (['step-away', 'block', 'take-attacker', 'castle', 'center', 'develop-knight', 'en-passant'].includes(want)) return MISSES[want]
  return explainMiss(move) ?? MISSES[want]
}
