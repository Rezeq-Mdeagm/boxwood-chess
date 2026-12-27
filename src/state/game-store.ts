import { create } from 'zustand'
import {
  FREE_PLIES,
  Game,
  flaggedSide,
  newClock,
  opposite,
  pressClock,
  resultCode,
  startClock,
  stopClock,
  timeLeft,
  timeoutOutcome,
} from '../core/index.ts'
import type { ClockState, Color, MoveInput, MoveLabel, Outcome, PlayedMove, TimeControl } from '../core/index.ts'
import { deleteFromArchive, dropFromArchive, readCurrent, saveToArchive, writeCurrent } from './archive.ts'
import type { GameMode, SavedGame } from './archive.ts'
import { newId } from './storage.ts'

/** The game being played on this device, against the computer or another person. */
export interface LiveGame {
  id: string
  mode: Extract<GameMode, 'computer' | 'local'>
  createdAt: number
  updatedAt: number
  game: Game
  players: { w: string; b: string }
  control: TimeControl | null
  clock: ClockState | null
  clockHistory: ({ w: number; b: number } | null)[]
  /** The side whose clock will run again once play resumes. */
  paused: Color | null
  outcome: Outcome | null
  level?: number
  human?: Color
  helped: boolean
  /** The coach's mark for each move, or null when it isn't watching. */
  coach: (MoveLabel | null)[] | null
  /** Started from a set position, so the result doesn't count toward the level. */
  practice: boolean
  /** The ending being practiced, if there is one. */
  ending: string | null
}

interface GameStore {
  live: LiveGame | null
  /** The half-move being looked at, or null for the live position. */
  viewPly: number | null
  orientation: Color
}

export type GameEvent =
  | { type: 'start' }
  | { type: 'move'; move: PlayedMove; by: 'human' | 'computer' }
  | { type: 'undo' }
  | { type: 'resume' }
  | { type: 'end'; outcome: Outcome }

const listeners = new Set<(event: GameEvent) => void>()
export const onGameEvent = (listener: (event: GameEvent) => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const emit = (event: GameEvent) => listeners.forEach((listener) => listener(event))

const pgnDate = (time: number): string => {
  const date = new Date(time)
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('.')
}

export const livePgn = (live: LiveGame): string =>
  live.game.toPgn({
    headers: {
      Event: live.mode === 'computer' ? 'Game against the computer' : 'Game on one device',
      Site: 'Boxwood',
      Date: pgnDate(live.createdAt),
      Round: '-',
      White: live.players.w,
      Black: live.players.b,
      TimeControl: live.control ? `${live.control.initial / 1000}+${live.control.increment / 1000}` : '-',
    },
    outcome: live.outcome,
    clocks: live.game.moves.map((move, index) => live.clockHistory[index]?.[move.color] ?? null),
  })

export const toSaved = (live: LiveGame): SavedGame => ({
  id: live.id,
  mode: live.mode,
  createdAt: live.createdAt,
  updatedAt: live.updatedAt,
  pgn: livePgn(live),
  ply: live.game.ply,
  players: live.players,
  control: live.control,
  clock: live.clock ? { ...stopClock(live.clock, Date.now()), running: live.paused ?? live.clock.running } : null,
  clockHistory: live.clockHistory,
  outcome: live.outcome,
  ...(live.level ? { level: live.level } : {}),
  ...(live.human ? { human: live.human } : {}),
  helped: live.helped,
  ...(live.coach ? { coach: live.coach } : {}),
  ...(live.practice ? { practice: true } : {}),
  ...(live.ending ? { ending: live.ending } : {}),
})

export const fromSaved = (saved: SavedGame): LiveGame | null => {
  if (saved.mode !== 'computer' && saved.mode !== 'local') return null
  try {
    const game = Game.fromPgn(saved.pgn)
    return {
      id: saved.id,
      mode: saved.mode,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
      game,
      players: saved.players,
      control: saved.control,
      // A clock never runs while the app is closed. It waits for the player to come back.
      clock: saved.clock ? { ...saved.clock, running: null, since: 0 } : null,
      paused: saved.outcome ? null : (saved.clock?.running ?? null),
      clockHistory: saved.clockHistory,
      outcome: saved.outcome,
      ...(saved.level ? { level: saved.level } : {}),
      ...(saved.human ? { human: saved.human } : {}),
      helped: Boolean(saved.helped),
      coach: saved.coach ?? null,
      practice: Boolean(saved.practice),
      ending: saved.ending ?? null,
    }
  } catch {
    return null
  }
}

const restore = (): GameStore => {
  const saved = readCurrent()
  const live = saved ? fromSaved(saved) : null
  return { live, viewPly: null, orientation: live?.human ?? 'w' }
}

export const useGame = create<GameStore>(() => restore())

const save = (live: LiveGame) => {
  const record = toSaved(live)
  writeCurrent(record)
  // An empty game isn't worth keeping in the list.
  if (live.game.ply > 0 || live.outcome) void saveToArchive(record)
}

const update = (changes: Partial<LiveGame>, view: Partial<GameStore> = {}): LiveGame | null => {
  const { live } = useGame.getState()
  if (!live) return null
  const next: LiveGame = { ...live, ...changes, updatedAt: Date.now() }
  useGame.setState({ live: next, ...view })
  save(next)
  scheduleFlag()
  return next
}

let flagTimer = 0
/** Ends the game the moment a clock reaches zero, even if nobody touches the screen. */
const scheduleFlag = () => {
  clearTimeout(flagTimer)
  const { live } = useGame.getState()
  const running = live?.clock?.running
  if (!live?.clock || !running || live.outcome) return
  flagTimer = window.setTimeout(checkFlag, timeLeft(live.clock, running, Date.now()) + 5)
}

export const checkFlag = (): boolean => {
  const { live } = useGame.getState()
  if (!live?.clock || live.outcome) return false
  const flagged = flaggedSide(live.clock, Date.now())
  if (!flagged) {
    scheduleFlag()
    return false
  }
  endGame(timeoutOutcome(live.game.fen, flagged))
  return true
}

export interface NewGameOptions {
  mode: LiveGame['mode']
  players: { w: string; b: string }
  control: TimeControl | null
  level?: number
  human?: Color
  /** Continue from an imported game or position. */
  game?: Game
  coach?: boolean
  ending?: string
}

export const startGame = (options: NewGameOptions): void => {
  const now = Date.now()
  const live: LiveGame = {
    id: newId(),
    mode: options.mode,
    createdAt: now,
    updatedAt: now,
    game: options.game ?? new Game(),
    players: options.players,
    control: options.control,
    clock: options.control ? newClock(options.control) : null,
    clockHistory: [],
    paused: null,
    outcome: options.game?.outcome() ?? null,
    ...(options.level ? { level: options.level } : {}),
    ...(options.human ? { human: options.human } : {}),
    // A game with the coach is practice, so it doesn't move the level.
    helped: Boolean(options.coach),
    coach: options.coach ? [] : null,
    practice: Boolean(options.game),
    ending: options.ending ?? null,
  }
  useGame.setState({ live, viewPly: null, orientation: options.human ?? 'w' })
  save(live)
  scheduleFlag()
  emit({ type: 'start' })
}

/** Goes back to an unfinished game from the list. Its clock waits until the player starts it again. */
export const resumeGame = (saved: SavedGame): boolean => {
  const live = fromSaved(saved)
  if (!live) return false
  useGame.setState({ live, viewPly: null, orientation: live.human ?? 'w' })
  writeCurrent(toSaved(live))
  scheduleFlag()
  emit({ type: 'start' })
  return true
}

/** A newer copy of the game on the board came from another device. */
export const refreshGame = (saved: SavedGame): void => {
  const { live } = useGame.getState()
  if (live?.id !== saved.id || live.updatedAt >= saved.updatedAt) return
  const next = fromSaved(saved)
  if (!next) return
  useGame.setState({ live: next, viewPly: null })
  writeCurrent(toSaved(next))
  scheduleFlag()
  emit({ type: 'resume' })
}

/** Deletes a game, also from the board if it is still there. `everywhere` passes that on to the player's other devices. */
export const discardGame = async (id: string, everywhere = true): Promise<void> => {
  if (useGame.getState().live?.id === id) {
    useGame.setState({ live: null, viewPly: null })
    scheduleFlag()
  }
  await (everywhere ? deleteFromArchive(id) : dropFromArchive(id))
}

export const playMove = (input: MoveInput | string, by: 'human' | 'computer' = 'human', now: number = Date.now()): PlayedMove | null => {
  const { live } = useGame.getState()
  if (!live || live.outcome || checkFlag()) return null
  const mover = live.game.turn
  const move = live.game.play(input)
  if (!move) return null
  const outcome = live.game.outcome()
  let clock = live.clock
  if (clock && live.control) {
    if (live.paused) clock = startClock(clock, live.paused, now)
    clock = pressClock(clock, live.control, mover, live.game.ply, now)
    if (outcome) clock = stopClock(clock, now)
  }
  update(
    {
      clock,
      paused: null,
      outcome,
      clockHistory: [
        ...live.clockHistory.slice(0, live.game.ply - 1),
        clock ? { w: timeLeft(clock, 'w', now), b: timeLeft(clock, 'b', now) } : null,
      ],
    },
    { viewPly: null },
  )
  emit({ type: 'move', move, by })
  if (outcome) emit({ type: 'end', outcome })
  return move
}

/** How many half-moves one press of Undo takes back. */
export const undoDepth = (live: LiveGame | null): number => {
  if (!live || !live.game.ply) return 0
  if (live.mode === 'local') return 1
  const last = live.game.lastMove
  const depth = last?.color === live.human ? 1 : 2
  return depth <= live.game.ply ? depth : 0
}

export const undoMove = (): boolean => {
  const { live } = useGame.getState()
  const depth = undoDepth(live)
  if (!live || !depth) return false
  live.game.undo(depth)
  const ply = live.game.ply
  const now = Date.now()
  const times = live.clockHistory[ply - 1] ?? (live.control ? { w: live.control.initial, b: live.control.initial } : null)
  const clock: ClockState | null =
    live.clock && times ? { ...times, running: ply >= FREE_PLIES ? live.game.turn : null, since: now } : null
  update(
    { clock, paused: null, outcome: null, helped: true, clockHistory: live.clockHistory.slice(0, ply), coach: live.coach?.slice(0, ply) ?? null },
    { viewPly: null },
  )
  emit({ type: 'undo' })
  return true
}

export const endGame = (outcome: Outcome): void => {
  const { live } = useGame.getState()
  if (!live || live.outcome) return
  update({ outcome, clock: live.clock ? stopClock(live.clock, Date.now()) : null, paused: null }, { viewPly: null })
  emit({ type: 'end', outcome })
}

export const resign = (color: Color): void => endGame({ winner: opposite(color), reason: 'resignation' })
export const agreeDraw = (): void => endGame({ winner: null, reason: 'agreement' })
export const markHelped = (): void => {
  if (!useGame.getState().live?.helped) update({ helped: true })
}

/** The coach comes to watch, or leaves. */
export const setCoach = (on: boolean): void => {
  update(on ? { coach: [], helped: true } : { coach: null })
  emit({ type: 'resume' })
}

/** The coach's mark for one move. `ply` counts from 1. */
export const setMark = (ply: number, label: MoveLabel): void => {
  const { live } = useGame.getState()
  if (!live?.coach) return
  const coach = Array.from({ length: Math.max(live.coach.length, ply) }, (_, index) => live.coach?.[index] ?? null)
  coach[ply - 1] = label
  update({ coach })
}

export const pauseClock = (): void => {
  const { live } = useGame.getState()
  if (!live?.clock?.running || live.outcome) return
  update({ paused: live.clock.running, clock: stopClock(live.clock, Date.now()) })
}

export const resumeClock = (): void => {
  const { live } = useGame.getState()
  if (!live?.clock || !live.paused || live.outcome) return
  update({ clock: startClock(live.clock, live.paused, Date.now()), paused: null })
  emit({ type: 'resume' })
}

export const flipBoard = (): void => useGame.setState((state) => ({ orientation: opposite(state.orientation) }))

export const viewMove = (ply: number | null): void => {
  const { live } = useGame.getState()
  if (!live) return
  const last = live.game.ply
  useGame.setState({ viewPly: ply === null || ply >= last ? null : Math.max(0, ply) })
}

export const closeGame = (): void => {
  clearTimeout(flagTimer)
  useGame.setState({ live: null, viewPly: null })
}

export const fileName = (live: LiveGame): string =>
  `${live.players.w} vs ${live.players.b} ${pgnDate(live.createdAt)} ${resultCode(live.outcome)}.pgn`
    .replace(/[/\\:*?"<>|]/g, '-')

if (typeof document !== 'undefined') {
  // Phones can close a hidden page at any moment, so stop and save the clock as soon as it is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pauseClock()
    else resumeClock()
  })
  window.addEventListener('pagehide', pauseClock)
}
