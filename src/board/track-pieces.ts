import type { BoardMap, Piece, Square } from '../core/index.ts'
import { distance } from './geometry.ts'

/** A piece that keeps its identity from move to move, so the same element slides across the board. */
export interface TrackedPiece extends Piece {
  id: number
  square: Square
  /** Just moved, so it is drawn above its neighbors while it travels. */
  moved: boolean
  /** Just captured: fades out, then goes. */
  leaving: boolean
}

let nextId = 1

const fresh = (square: Square, piece: Piece): TrackedPiece => ({
  id: nextId++,
  square,
  type: piece.type,
  color: piece.color,
  moved: false,
  leaving: false,
})

export const trackAll = (board: BoardMap): TrackedPiece[] => [...board].map(([square, piece]) => fresh(square, piece))

/**
 * Works out which piece went where between two positions. It needs no move list, so it also handles
 * castling, undo, jumps through the game and moves the server takes back.
 */
export const trackNext = (previous: readonly TrackedPiece[], board: BoardMap): TrackedPiece[] => {
  const result: TrackedPiece[] = []
  const gone: TrackedPiece[] = []
  const arrived = new Map(board)

  for (const piece of previous) {
    if (piece.leaving) continue
    const now = arrived.get(piece.square)
    if (now && now.color === piece.color && now.type === piece.type) {
      result.push(piece.moved ? { ...piece, moved: false } : piece)
      arrived.delete(piece.square)
    } else {
      gone.push(piece)
    }
  }

  const claim = (matches: (candidate: TrackedPiece, target: Piece) => boolean) => {
    for (const [square, target] of [...arrived]) {
      let best = -1
      gone.forEach((candidate, index) => {
        if (!matches(candidate, target)) return
        const current = gone[best]
        if (!current || distance(candidate.square, square) < distance(current.square, square)) best = index
      })
      const [match] = best >= 0 ? gone.splice(best, 1) : []
      if (!match) continue
      result.push({ ...match, type: target.type, square, moved: true })
      arrived.delete(square)
    }
  }
  claim((candidate, target) => candidate.color === target.color && candidate.type === target.type)
  // A pawn that promoted, or a promotion being taken back.
  claim((candidate, target) => candidate.color === target.color && (candidate.type === 'p') !== (target.type === 'p'))

  for (const piece of gone) result.push({ ...piece, moved: false, leaving: true })
  for (const [square, piece] of arrived) result.push(fresh(square, piece))
  return result.sort((a, b) => a.id - b.id)
}
