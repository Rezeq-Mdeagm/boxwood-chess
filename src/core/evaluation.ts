/** An engine score from White's side: centipawns, or moves to a forced mate. */
export interface Score {
  cp: number | null
  mate: number | null
}

/** White's chance of winning, from 0 to 1. Uses the curve Lichess fitted to millions of games. */
export const winChance = ({ cp, mate }: Score): number => {
  if (mate !== null) return mate > 0 ? 1 : mate < 0 ? 0 : 0.5
  return 1 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, cp ?? 0))))
}

/** Turns a score for the side to move into one for White. */
export const forWhite = (score: Score, turn: 'w' | 'b'): Score =>
  turn === 'w'
    ? { cp: score.cp, mate: score.mate }
    : { cp: score.cp === null ? null : -score.cp, mate: score.mate === null ? null : -score.mate }

/** "+1.3", "-0.4", "0.0" or "M3". */
export const formatScore = ({ cp, mate }: Score): string => {
  if (mate !== null) return `${mate < 0 ? '-' : ''}M${Math.abs(mate)}`
  const pawns = (cp ?? 0) / 100
  const text = Math.abs(pawns) >= 10 ? Math.abs(pawns).toFixed(0) : Math.abs(pawns).toFixed(1)
  if (text === '0.0') return text
  return `${pawns > 0 ? '+' : '-'}${text}`
}

export const spokenScore = (score: Score): string => {
  const { cp, mate } = score
  if (mate !== null) return `${mate > 0 ? 'White' : 'Black'} can force checkmate in ${Math.abs(mate)}`
  const pawns = Math.abs(cp ?? 0) / 100
  if (pawns < 0.3) return 'The position is even'
  return `${(cp ?? 0) > 0 ? 'White' : 'Black'} is ahead by about ${pawns.toFixed(1)} pawns`
}
