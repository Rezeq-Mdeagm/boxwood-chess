export const START_RATING = 1200
export const PUZZLE_START_RATING = 1200
export const RATING_FLOOR = 100

/** The share of points a player should score against an opponent. */
export const expectedScore = (rating: number, opponent: number): number =>
  1 / (1 + 10 ** ((opponent - rating) / 400))

/** New players move quickly to their true rating, then settle. */
export const kFactor = (gamesPlayed: number, rating: number): number => {
  if (gamesPlayed < 30) return 40
  return rating >= 2400 ? 10 : 20
}

/** `score` is 1 for a win, 0.5 for a draw and 0 for a loss. */
export const nextRating = (rating: number, opponent: number, score: number, gamesPlayed: number): number =>
  Math.max(
    RATING_FLOOR,
    Math.round(rating + kFactor(gamesPlayed, rating) * (score - expectedScore(rating, opponent))),
  )
