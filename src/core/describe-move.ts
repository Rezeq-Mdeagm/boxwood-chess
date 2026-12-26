import { PIECE_NAMES, colorName } from './types.ts'
import type { PlayedMove } from './types.ts'

/** A move in words, for screen readers: "White knight to f3, check". */
export const describeMove = (move: PlayedMove): string => {
  const who = colorName(move.color)
  let text: string
  if (move.kind === 'castle-king') text = `${who} castles kingside`
  else if (move.kind === 'castle-queen') text = `${who} castles queenside`
  else {
    const piece = PIECE_NAMES[move.piece]
    text = move.captured
      ? `${who} ${piece} takes ${PIECE_NAMES[move.captured]} on ${move.to}`
      : `${who} ${piece} to ${move.to}`
    if (move.kind === 'en-passant') text += ' en passant'
    if (move.promotion) text += `, promotes to ${PIECE_NAMES[move.promotion]}`
  }
  if (move.mate) return `${text}, checkmate`
  return move.check ? `${text}, check` : text
}
