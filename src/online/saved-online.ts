import { Game, controlOf, moveList, outcomeOf } from '../core/index.ts'
import type { Color, GameRow } from '../core/index.ts'
import type { SavedGame } from '../state/archive.ts'

export const nameOf = (row: GameRow, color: Color): string => (color === 'w' ? row.white_name : row.black_name) ?? 'Guest'

export const onlinePgn = (row: GameRow): string => {
  const control = controlOf(row)
  return Game.fromUci(moveList(row)).toPgn({
    headers: {
      Event: row.rated ? 'Rated online game' : 'Online game with a friend',
      Site: 'Boxwood',
      Date: row.created_at.slice(0, 10).replace(/-/g, '.'),
      Round: '-',
      White: nameOf(row, 'w'),
      Black: nameOf(row, 'b'),
      TimeControl: control ? `${control.initial / 1000}+${control.increment / 1000}` : '-',
    },
    outcome: outcomeOf(row),
  })
}

/** A finished online game in the form the profile and the review use. Null for games that never got going. */
export const toSavedOnline = (row: GameRow, me: Color): SavedGame | null => {
  const outcome = outcomeOf(row)
  if (!outcome || row.ply < 2) return null
  const change = me === 'w' ? row.white_change : row.black_change
  const before = me === 'w' ? row.white_rating : row.black_rating
  return {
    id: row.id,
    mode: 'online',
    createdAt: Date.parse(row.created_at),
    updatedAt: Date.parse(row.finished_at ?? row.updated_at),
    pgn: onlinePgn(row),
    ply: row.ply,
    players: { w: nameOf(row, 'w'), b: nameOf(row, 'b') },
    control: controlOf(row),
    clock: null,
    clockHistory: [],
    outcome,
    human: me,
    ...(change === null || before === null ? {} : { ratingChange: change, rating: before + change }),
  }
}
