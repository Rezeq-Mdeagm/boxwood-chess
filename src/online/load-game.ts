import { seatOf } from '../core/index.ts'
import { readDeleted, saveToArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { currentPlayer, fetchGame, hasServer, hasSession } from './client.ts'
import { toSavedOnline } from './saved-online.ts'

/** One of your finished online games that isn't on this device. Null if there is none, or the server doesn't answer. */
export const loadOnlineGame = async (id: string): Promise<SavedGame | null> => {
  if (!hasServer || !hasSession() || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id)) return null
  try {
    const me = await currentPlayer()
    const row = me && (await fetchGame(id))
    const color = row && seatOf(row, me.id)
    const game = color ? toSavedOnline(row, color) : null
    // A game the player has deleted can still be looked at, but it doesn't come back.
    if (game && !(id in readDeleted())) await saveToArchive(game)
    return game
  } catch {
    return null
  }
}
