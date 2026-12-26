import { create } from 'zustand'
import { parseUci } from '../core/index.ts'
import type { Color, Game } from '../core/index.ts'
import { agreeDraw, markHelped, onGameEvent, playMove, startGame, useGame } from '../state/game-store.ts'
import type { LiveGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import { countGame, resultFor, uncountGame } from '../state/stats.ts'
import type { TimeControl } from '../core/index.ts'
import { askCoach, watchCoach } from './coach.ts'
import { engine } from './engine.ts'
import { findEnding, setUpEnding } from '../learn/endings.ts'
import type { Ending } from '../learn/endings.ts'
import { recordEnding } from '../learn/learn-store.ts'
import { noticeProgress } from '../progress/notice.ts'
import { findLevel } from './levels.ts'
import { chooseMove, findHint } from './think.ts'

interface OpponentState {
  thinking: boolean
  problem: string | null
  /** 1 shows which piece to move, 2 shows where. */
  hint: { ply: number; game: string; from: string; to: string; step: 1 | 2 } | null
  hinting: boolean
  /** The level the next game will be played at, once this one is over. */
  nextLevel: number | null
}

export const useOpponent = create<OpponentState>(() => ({
  thinking: false,
  problem: null,
  hint: null,
  hinting: false,
  nextLevel: null,
}))

const HOLD = 500
let latest = 0

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Identifies one position in one game, so an answer for any other position can be ignored. */
const stamp = (live: LiveGame) => `${live.id}/${live.game.ply}/${live.game.fen}`

/** Plays the computer's move if it is the computer's turn. */
export const considerReply = async (): Promise<void> => {
  const id = ++latest
  const { live } = useGame.getState()
  const due =
    live && live.mode === 'computer' && !live.outcome && !live.paused && live.game.turn !== live.human && live.level
  if (!due) {
    engine().cancel('move')
    useOpponent.setState({ thinking: false })
    return
  }
  const asked = stamp(live)
  if (live.coach) {
    // The coach looks at the player's move first, and may ask whether it should stand.
    const goOn = await askCoach(live).catch(() => true)
    if (id !== latest || !goOn) return
  }
  const began = performance.now()
  useOpponent.setState({ thinking: true, problem: null })
  let uci: string | null = null
  try {
    // Search a copy, so nothing the player does meanwhile can change the question.
    uci = await chooseMove(engine(), live.game.clone(), live.level as number)
  } catch {
    if (id === latest) {
      useOpponent.setState({ thinking: false, problem: "The computer couldn't answer. Try again." })
    }
    return
  }
  if (id !== latest) return
  if (useSettings.getState().pace === 'natural') {
    await wait(Math.max(0, HOLD - (performance.now() - began)))
    if (id !== latest) return
  }
  const now = useGame.getState().live
  const move = uci ? parseUci(uci) : null
  useOpponent.setState({ thinking: false })
  if (!now || stamp(now) !== asked || now.paused || !move) return
  playMove(move, 'computer')
}

/** First call shows the piece to move, the second shows where it goes. */
export const askHint = async (): Promise<void> => {
  const { live } = useGame.getState()
  if (!live || live.outcome || useOpponent.getState().hinting) return
  const { hint } = useOpponent.getState()
  if (hint && hint.game === live.id && hint.ply === live.game.ply) {
    useOpponent.setState({ hint: { ...hint, step: 2 } })
    return
  }
  const asked = stamp(live)
  useOpponent.setState({ hinting: true, problem: null })
  try {
    const uci = await findHint(engine(), live.game.clone())
    const now = useGame.getState().live
    if (!uci || !now || stamp(now) !== asked) return
    useOpponent.setState({ hint: { ply: now.game.ply, game: now.id, from: uci.slice(0, 2), to: uci.slice(2, 4), step: 1 } })
    if (now.mode === 'computer') markHelped()
  } catch {
    useOpponent.setState({ problem: "Couldn't find a hint. Try again." })
  } finally {
    useOpponent.setState({ hinting: false })
  }
}

/** The computer takes a draw in a long game when it isn't clearly better. */
export const offerDrawToComputer = async (): Promise<boolean> => {
  const { live } = useGame.getState()
  if (!live || live.outcome || !live.human) return false
  if (live.game.ply < 40) return false
  const asked = stamp(live)
  try {
    const result = await engine().search({
      kind: 'hint',
      moves: live.game.uciMoves,
      startFen: live.game.startFen,
      go: 'go movetime 300',
    })
    const best = result?.lines[0]
    const now = useGame.getState().live
    if (!best || !now || stamp(now) !== asked) return false
    const mine = best.mate !== null ? (best.mate > 0 ? 10_000 : -10_000) : (best.cp ?? 0)
    const computers = live.game.turn === live.human ? -mine : mine
    if (computers > 25) return false
    agreeDraw()
    return true
  } catch {
    return false
  }
}

export const computerName = (level: number): string => `Level ${level}, ${findLevel(level).name}`

export const startComputerGame = (options: {
  level: number
  human: Color
  control: TimeControl | null
  /** Continue from this position instead of a new game. */
  game?: Game
  coach?: boolean
  ending?: string
}): void => {
  const you = useSettings.getState().name.trim() || 'You'
  const computer = computerName(options.level)
  startGame({
    mode: 'computer',
    level: options.level,
    human: options.human,
    control: options.control,
    players: options.human === 'w' ? { w: you, b: computer } : { w: computer, b: you },
    ...(options.game ? { game: options.game } : {}),
    ...(options.coach ? { coach: true } : {}),
    ...(options.ending ? { ending: options.ending } : {}),
  })
}

/** Whether an ending went the way it was meant to. */
export const endingDone = (live: Pick<LiveGame, 'ending' | 'human' | 'outcome'>): boolean => {
  const goal = findEnding(live.ending ?? '')?.goal
  return Boolean(goal && live.outcome) && (live.outcome?.winner === live.human || (goal === 'draw' && live.outcome?.winner === null))
}

/** Sets up an ending against the computer at full strength, with the coach watching. */
export const startEnding = (ending: Ending): void =>
  startComputerGame({ level: 8, human: ending.side, control: null, game: setUpEnding(ending), coach: true, ending: ending.id })

let watching = false
/** Connects the engine to the game. Called once, when the game screen first loads. */
export const watchGame = (): void => {
  if (watching) return
  watching = true
  onGameEvent((event) => {
    const { live } = useGame.getState()
    useOpponent.setState({ hint: null })
    if (event.type === 'start') {
      useOpponent.setState({ nextLevel: null, problem: null })
      void engine().newGame().catch(() => {})
    }
    if (event.type === 'undo') {
      useOpponent.setState({ nextLevel: null })
      if (live) uncountGame(live.id)
    }
    if (event.type === 'end' && live?.ending) recordEnding(live.ending, endingDone(live), live.game.moves.filter((move) => move.color === live.human).length)
    else if (event.type === 'end' && live?.mode === 'computer' && live.level && live.human && !live.practice) {
      const nextLevel = countGame(live.id, live.level, resultFor(event.outcome, live.human), live.helped)
      useOpponent.setState({ nextLevel })
    }
    if (event.type === 'end' && live && !live.ending && !live.practice) noticeProgress('games', 'games', 2600)
    void considerReply()
  })
  watchCoach()
  void considerReply()
}
