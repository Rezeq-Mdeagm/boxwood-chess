import type { Game } from '../core/index.ts'
import type { Engine } from './engine.ts'
import { SCORED_MOVES, findLevel, goCommand, pickAny, pickByScore } from './levels.ts'

/** The move this level plays. Null if the search was canceled or the game is over. */
export const chooseMove = async (
  engine: Engine,
  game: Game,
  levelId: number,
  random: () => number = Math.random,
): Promise<string | null> => {
  const level = findLevel(levelId)
  const moves = game.uciMoves
  const { startFen } = game
  const search = (options: { multiPv?: number; elo?: number | null }) =>
    engine.search({ kind: 'move', moves, startFen, go: goCommand(level), ...options })

  if (level.spread !== null) {
    if (random() < level.randomShare) {
      // Nothing to search for, but an earlier search may still be running.
      engine.cancel('move')
      return pickAny(game.legalMoves().map((move) => move.uci), random)
    }
    const result = await search({ multiPv: SCORED_MOVES })
    return result && (pickByScore(result.lines, level.spread, random) ?? result.best)
  }
  const result = await search({ elo: level.elo })
  return result && result.best
}

export const HINT_GO = 'go movetime 300'

/** The best move at full strength, whatever level is being played. */
export const findHint = async (engine: Engine, game: Game): Promise<string | null> => {
  const result = await engine.search({
    kind: 'hint',
    moves: game.uciMoves,
    startFen: game.startFen,
    go: HINT_GO,
    multiPv: 1,
    elo: null,
  })
  return result && result.best
}
