import { colorName, opposite } from './types.ts'
import type { Outcome } from './types.ts'

export interface OutcomeText {
  title: string
  detail: string
}

/** Says who won and why, in plain words. */
export const describeOutcome = (outcome: Outcome): OutcomeText => {
  const { winner, reason } = outcome
  const title = reason === 'aborted' || reason === 'both-left' ? 'Game canceled' : winner ? `${colorName(winner)} wins` : 'Draw'
  const loser = winner ? colorName(opposite(winner)) : ''
  const detail: Record<Outcome['reason'], string> = {
    checkmate: 'Checkmate: the king is attacked and has no way out.',
    stalemate: "Stalemate: the player to move has no legal move and isn't in check.",
    'insufficient-material': 'Neither side has enough pieces left to give checkmate.',
    threefold: 'The same position came up three times.',
    'fifty-moves': 'Fifty moves passed without a capture or a pawn move.',
    timeout: `${loser} ran out of time.`,
    'timeout-insufficient': "Time ran out, but the other side doesn't have enough pieces to give checkmate.",
    resignation: `${loser} resigned.`,
    agreement: 'Both players agreed to a draw.',
    abandoned: `${loser} left the game.`,
    aborted: 'The game ended before both players had moved, so it has no result.',
    'both-left': 'Both players left, so the game was closed without a result.',
    imported: "The game file gives the result, but doesn't say how it came about.",
  }
  return { title, detail: detail[reason] }
}
