import { create } from 'zustand'
import { Game } from '../core/index.ts'
import type { Judged } from '../core/index.ts'
import { engine } from '../engine/engine.ts'
import { hasBoard } from '../menu/places.ts'
import { counts } from '../progress/digest.ts'
import { noticeProgress } from '../progress/notice.ts'
import { listArchive, readFromArchive, saveToArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { useGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import { loadBook } from '../ui/use-opening.ts'
import { judge, judgeEnd } from './judge.ts'
import { summarize } from './summary.ts'

// Goes through finished games with the engine while nothing else needs it, so the statistics fill up by themselves.

/** Deep enough to catch what matters, short enough that a whole game takes well under a minute. The review on the screen takes the same look. */
export const LOOK = 'go depth 16 movetime 280'

interface Queue {
  /** Games still to go through, the current one included. */
  waiting: readonly string[]
  /** Games finished since the queue was last empty. */
  done: number
  /** How far the current game is, from 0 to 1. */
  share: number
}

export const useReviewQueue = create<Queue>(() => ({ waiting: [], done: 0, share: 0 }))

export const needsReview = (game: SavedGame): boolean => counts(game) && game.ply >= 2 && game.review?.length !== game.ply + 1

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The queue waits while a page has a board of its own, and while the app is in the background. */
const occupied = (): boolean => {
  if (document.visibilityState === 'hidden') return true
  const { pathname } = location
  if (pathname === '/game') return !useGame.getState().live?.outcome
  return hasBoard(pathname)
}

const drop = (id: string) => useReviewQueue.setState(({ waiting }) => ({ waiting: waiting.filter((other) => other !== id), share: 0 }))
const wanted = (id: string) => useReviewQueue.getState().waiting.includes(id)

const reviewOne = async (id: string): Promise<boolean> => {
  const saved = await readFromArchive(id)
  if (!saved || !needsReview(saved)) return false
  const game = Game.fromPgn(saved.pgn)
  const found: Judged[] = []
  while (found.length <= game.ply) {
    if (!wanted(id)) return false
    if (occupied()) {
      await pause(1200)
      continue
    }
    const ply = found.length
    const answer = (ply === game.ply ? judgeEnd(game) : null) ?? (await judge(game, ply, 'background', LOOK))
    if (answer) found.push(answer)
    // Something more urgent has the engine.
    else await pause(250)
    useReviewQueue.setState({ share: found.length / (game.ply + 1) })
  }
  const summary = summarize(game, found, await loadBook())
  // It may have been reviewed on the screen in the meantime.
  const latest = (await readFromArchive(id)) ?? saved
  if (needsReview(latest)) await saveToArchive({ ...latest, review: found, summary })
  noticeProgress('games')
  return true
}

let running = false
const run = async () => {
  if (running) return
  running = true
  try {
    for (;;) {
      const [next] = useReviewQueue.getState().waiting
      if (!next) break
      const done = await reviewOne(next).catch(() => false)
      drop(next)
      if (done) useReviewQueue.setState((state) => ({ done: state.done + 1 }))
    }
  } finally {
    running = false
  }
}

const add = (games: readonly SavedGame[]) => {
  const { waiting, done } = useReviewQueue.getState()
  const fresh = games.filter(needsReview).map((game) => game.id).filter((id) => !waiting.includes(id))
  if (!fresh.length) return
  useReviewQueue.setState({ waiting: [...waiting, ...fresh], done: waiting.length ? done : 0 })
  void run()
}

/** Every game that hasn't been reviewed yet, the newest first. */
export const reviewAll = async (): Promise<void> => add(await listArchive())

/** Some games in particular, by id. */
export const reviewThese = async (ids: readonly string[]): Promise<void> => add((await listArchive()).filter((game) => ids.includes(game.id)))

export const stopReviews = (): void => {
  useReviewQueue.setState({ waiting: [], share: 0 })
  engine().cancel('background')
}

/** The latest game, if it ended just now, or within the given time. Unless the player has switched this off. */
export const reviewLatest = async (within = 600_000): Promise<void> => {
  if (!useSettings.getState().reviewGames) return
  const [latest] = (await listArchive()).filter((game) => game.outcome)
  if (latest && Date.now() - latest.updatedAt < within) add([latest])
}
