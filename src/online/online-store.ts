import type { RealtimeChannel } from '@supabase/supabase-js'
import { create } from 'zustand'
import {
  ABSENCE_LIMIT,
  Game,
  MESSAGES,
  clockOf,
  controlOf,
  describeMove,
  describeOutcome,
  moveList,
  opposite,
  outcomeOf,
  parseUci,
  pressClock,
  seatOf,
  timeLeft,
  toUci,
} from '../core/index.ts'
import type { ClockState, Color, GameRow, MoveInput, PlayedMove } from '../core/index.ts'
import { moveFeedback, signal } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import { saveToArchive } from '../state/archive.ts'
import { OnlineError, beat, clockOffset, enter, fetchGame, play, supabase } from './client.ts'
import type { Timed } from './client.ts'
import { clearResume, saveResume } from './resume.ts'

export interface OnlineView {
  row: GameRow
  me: Color
  /** The game on this player's screen, including a move the server hasn't confirmed yet. */
  game: Game
  clock: ClockState | null
}

interface OnlineState {
  view: OnlineView | null
  /** A move shown on the board while the server checks it. */
  pending: { ply: number; uci: string } | null
  premove: MoveInput | null
  /** "live" means changes arrive by themselves. Otherwise the app asks for them. */
  link: 'connecting' | 'live' | 'lost'
  offset: number
  /** When the other player was last heard from, by this device's clock. Null while everything is fine. */
  goneSince: number | null
  message: { from: Color; text: string; id: number } | null
  busy: boolean
  /** The last attempt to reach the server failed. */
  offline: boolean
  /** The link code of an agreed rematch, once it starts. */
  rematch: string | null
}

const EMPTY: OnlineState = {
  view: null,
  pending: null,
  premove: null,
  link: 'connecting',
  offset: 0,
  goneSince: null,
  message: null,
  busy: false,
  offline: false,
  rematch: null,
}

export const useOnline = create<OnlineState>(() => EMPTY)

const BEAT_MS = 10_000
const POLL_MS = 1500
/** Seconds of silence after which the other player has probably dropped. More than two missed beats. */
const QUIET = 24

let gameId: string | null = null
let playerId: string | null = null
let channel: RealtimeChannel | null = null
let timers: number[] = []
let flagTimer = 0
let pollTimer = 0
let messageCount = 0

const state = () => useOnline.getState()

/** Builds what the player sees from the server's row and any move still on its way. */
const buildView = (row: GameRow, me: Color, pending: OnlineState['pending']): OnlineView => {
  const game = Game.fromUci(moveList(row))
  let clock = clockOf(row)
  if (pending && pending.ply === row.ply) {
    const input = parseUci(pending.uci)
    if (input && game.play(input) && clock) {
      const control = controlOf(row)
      if (control) clock = pressClock(clock, control, me, game.ply, Date.now() + clockOffset())
    }
  }
  return { row, me, game, clock }
}

const accept = (row: GameRow) => {
  if (row.id !== gameId || !playerId) return
  const { view: before, pending } = state()
  // Updates can arrive out of order. Never go back to an older state.
  if (before && Date.parse(row.updated_at) < Date.parse(before.row.updated_at)) return
  const me = seatOf(row, playerId)
  if (!me) return
  const moves = moveList(row)
  const settled = pending && row.ply > pending.ply
  const nextPending = settled || row.status !== 'active' ? null : pending
  const view = buildView(row, me, nextPending)
  useOnline.setState({ view, pending: nextPending, offset: clockOffset(), offline: false })

  const fresh = before ? moves.slice(moveList(before.row).length) : []
  // My own move already made its sound when I played it.
  const theirs = view.game.moves.slice(before?.row.ply ?? view.game.ply).filter((move) => move.color !== me)
  if (fresh.length && theirs.length) {
    const last = theirs.at(-1) as PlayedMove
    moveFeedback(last)
    announce(describeMove(last))
    heardFrom()
  }
  if (before?.row.status === 'waiting' && row.status === 'active') {
    signal('join')
    announce(`${nameOf(row, opposite(me))} has joined. The game begins.`)
  }
  if (before?.row.status === 'active' && row.status === 'finished') finished(row, me)
  if (row.draw_offer && row.draw_offer !== me && before?.row.draw_offer !== row.draw_offer) {
    signal('join')
    announce('Your opponent offers a draw')
  }
  if (before && row.rematch_game && !before.row.rematch_game) void followRematch(row.rematch_game)
  else if (row.rematch_offer && row.rematch_offer !== me && !before?.row.rematch_offer) {
    signal('join')
    announce('Your opponent would like a rematch')
  }
  remember(row)
  scheduleFlag()
  if (theirs.length && row.status === 'active') runPremove()
}

const acceptTimed = ({ game }: Timed) => accept(game)

const finished = (row: GameRow, me: Color) => {
  const outcome = outcomeOf(row)
  window.setTimeout(() => signal('end'), 240)
  if (outcome) {
    const text = describeOutcome(outcome)
    announce(`${outcome.winner === me ? 'You win' : text.title}. ${text.detail}`)
  }
  useOnline.setState({ premove: null, goneSince: null })
  keep(row, me)
}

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

/** Online games are kept on the device too, for the profile page and reviews. */
const keep = (row: GameRow, me: Color) => {
  const outcome = outcomeOf(row)
  if (!outcome || row.ply < 2) return
  const change = me === 'w' ? row.white_change : row.black_change
  const before = me === 'w' ? row.white_rating : row.black_rating
  void saveToArchive({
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
  })
}

const followRematch = async (id: string) => {
  const next = await fetchGame(id).catch(() => null)
  if (next && state().view?.row.rematch_game === id) useOnline.setState({ rematch: next.code })
}

const remember = (row: GameRow) => {
  if (row.status === 'finished') clearResume(row.code)
  else saveResume({ code: row.code, at: Date.now(), waiting: row.status === 'waiting' })
}

// ---- Clocks ----

const scheduleFlag = () => {
  clearTimeout(flagTimer)
  const { view } = state()
  const clock = view?.clock
  if (!view || !clock?.running || view.row.status !== 'active') return
  const left = timeLeft(clock, clock.running, Date.now() + clockOffset())
  // Ask a moment late, so the server agrees. It has the last word on the time.
  flagTimer = window.setTimeout(callFlag, left + 180)
}

const callFlag = async () => {
  const { view } = state()
  if (!view || view.row.status !== 'active') return
  try {
    acceptTimed(await play('flag', { game: view.row.id }))
  } catch (error) {
    if (error instanceof OnlineError && error.timed) acceptTimed(error.timed)
    if (state().view?.row.status === 'active') flagTimer = window.setTimeout(callFlag, 700)
  }
}

// ---- Moves ----

const RETRIES = [250, 700, 1500, 3000, 5000]

/** Plays a move at once on this screen and sends it. If the server refuses, the piece slides back. */
export const playOnline = (input: MoveInput): PlayedMove | null => {
  const { view, pending } = state()
  if (!view || pending || view.row.status !== 'active' || view.game.turn !== view.me) return null
  const uci = toUci(input)
  const next = { ply: view.row.ply, uci }
  const shown = buildView(view.row, view.me, next)
  const move = shown.game.ply > view.game.ply ? shown.game.lastMove : null
  if (!move) return null
  useOnline.setState({ view: shown, pending: next, premove: null })
  moveFeedback(move)
  announce(describeMove(move))
  scheduleFlag()
  void sendMove(view.row.id, next)
  return move
}

const sendMove = async (game: string, move: { ply: number; uci: string }) => {
  for (let attempt = 0; ; attempt += 1) {
    if (gameId !== game || state().pending !== move) return
    try {
      acceptTimed(await play('move', { game, ply: move.ply, move: move.uci }))
      return
    } catch (error) {
      const problem = error instanceof OnlineError ? error : new OnlineError('server')
      const retry = (problem.refusal === 'offline' || problem.refusal === 'server') && attempt < RETRIES.length
      if (retry) {
        useOnline.setState({ offline: problem.refusal === 'offline' })
        // The move number makes this safe: the server saves the same move only once.
        await new Promise((resolve) => setTimeout(resolve, RETRIES[attempt]))
        continue
      }
      if (gameId !== game || state().pending !== move) return
      const { view } = state()
      if (view) useOnline.setState({ pending: null, view: buildView(view.row, view.me, null) })
      if (problem.timed) acceptTimed(problem.timed)
      signal('wrong')
      showToast(problem.message)
      if (!problem.timed) void refresh()
      return
    }
  }
}

export const setPremove = (premove: MoveInput | null): void => useOnline.setState({ premove })

const runPremove = () => {
  const { premove, view } = state()
  if (!premove || !view || view.game.turn !== view.me) return
  useOnline.setState({ premove: null })
  // It may have become illegal. Then nothing happens, and the player moves as usual.
  window.setTimeout(() => playOnline(premove), 40)
}

// ---- Everything else a player can do ----

const act = async (action: string, body: Record<string, unknown> = {}): Promise<boolean> => {
  const { view, busy } = state()
  if (!view || busy) return false
  useOnline.setState({ busy: true })
  try {
    acceptTimed(await play(action, { game: view.row.id, ...body }))
    return true
  } catch (error) {
    const problem = error instanceof OnlineError ? error : new OnlineError('server')
    if (problem.timed) acceptTimed(problem.timed)
    showToast(
      problem.refusal === 'too-soon' && action === 'draw' ? 'You can offer a draw again in a few moves' : problem.message,
    )
    return false
  } finally {
    useOnline.setState({ busy: false })
  }
}

export const resignOnline = () => act('resign')
export const offerDraw = async () => {
  if (await act('draw', { step: 'offer' })) {
    if (state().view?.row.status === 'active') showToast('Draw offered')
  }
}
export const answerDraw = (yes: boolean) => act('draw', { step: yes ? 'accept' : 'decline' })
export const claimWin = () => act('claim')
export const askRematch = () => act('rematch')

export const say = async (message: string): Promise<void> => {
  const { view } = state()
  if (!view) return
  try {
    await play('say', { game: view.row.id, message })
  } catch (error) {
    showToast(error instanceof OnlineError ? error.message : 'That message was not sent')
  }
}

const hear = (from: Color, key: string) => {
  const text = MESSAGES[key]
  if (!text) return
  const id = ++messageCount
  useOnline.setState({ message: { from, text, id } })
  if (from !== state().view?.me) {
    signal('join')
    announce(`${from === 'w' ? 'White' : 'Black'} says: ${text}`)
  }
  window.setTimeout(() => {
    if (state().message?.id === id) useOnline.setState({ message: null })
  }, 5000)
}

// ---- Staying connected ----

export const refresh = async (): Promise<void> => {
  const id = gameId
  if (!id) return
  try {
    const row = await fetchGame(id)
    if (gameId !== id) return
    if (row) {
      accept(row)
      useOnline.setState({ offline: false })
    }
  } catch {
    if (gameId === id) useOnline.setState({ offline: true })
  }
}

const heardFrom = () => {
  if (state().goneSince !== null) useOnline.setState({ goneSince: null })
}

/** Tells the server this player is here, and asks when the other one was last heard from. */
const sendBeat = async () => {
  const id = gameId
  if (!id || state().view?.row.status !== 'active') return
  const silence = await beat(id).catch(() => null)
  if (gameId !== id) return
  useOnline.setState({ offset: clockOffset() })
  if (silence === null || state().view?.row.status !== 'active') return
  const seen = Date.now() - silence * 1000
  const { goneSince } = state()
  if (goneSince !== null) {
    if (seen > goneSince + 1000) heardFrom()
    // The server counts the minute from the last beat it got, so count from the same moment.
    else if (seen < goneSince) useOnline.setState({ goneSince: seen })
  } else if (silence > QUIET) useOnline.setState({ goneSince: seen })
}

/** While live updates are down, ask for the game every so often. The game stays playable without them. */
const poll = () => {
  clearTimeout(pollTimer)
  if (!gameId || state().link === 'live') return
  pollTimer = window.setTimeout(async () => {
    await refresh()
    poll()
  }, POLL_MS)
}

const connect = async (id: string, player: string) => {
  const api = await supabase()
  await api.realtime.setAuth()
  if (gameId !== id) return
  api.realtime.onHeartbeat((status) => {
    if (status === 'ok') void sendBeat()
  })
  channel = api.channel(`game:${id}`, { config: { private: true, presence: { key: player } } })
  channel
    .on('broadcast', { event: 'UPDATE' }, ({ payload }) => accept((payload as { record: GameRow }).record))
    .on('broadcast', { event: 'say' }, ({ payload }) => {
      const { from, message } = payload as { from: Color; message: string }
      hear(from, message)
    })
    .on('presence', { event: 'join' }, ({ key }) => {
      if (key !== player) heardFrom()
    })
    .on('presence', { event: 'leave' }, ({ key, currentPresences }) => {
      // Someone with the game open in two tabs is still here when one closes.
      if (key === player || currentPresences.length || state().view?.row.status !== 'active') return
      useOnline.setState({ goneSince: Date.now() })
    })
    .subscribe((status) => {
      if (gameId !== id) return
      if (status === 'SUBSCRIBED') {
        useOnline.setState({ link: 'live' })
        void channel?.track({ at: Date.now() })
        // Something may have happened between loading the game and joining the channel.
        void refresh()
      } else {
        useOnline.setState({ link: 'lost' })
        poll()
      }
    })
}

const onVisible = () => {
  if (document.visibilityState !== 'visible') return
  void refresh()
  void sendBeat()
}

/** Shows an online game and keeps it up to date until `closeOnline`. */
export const openOnline = async ({ game: row }: Timed): Promise<void> => {
  if (gameId === row.id && state().view) return
  closeOnline()
  gameId = row.id
  useOnline.setState({ ...EMPTY })
  try {
    const me = await enter()
    if (gameId !== row.id) return
    playerId = me.id
    accept(row)
    poll()
    void sendBeat()
    timers.push(window.setInterval(() => void sendBeat(), BEAT_MS))
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    await connect(row.id, me.id)
  } catch {
    if (gameId === row.id) useOnline.setState({ link: 'lost' })
  }
}

export const closeOnline = (): void => {
  const old = channel
  channel = null
  gameId = null
  timers.forEach((timer) => clearInterval(timer))
  timers = []
  clearTimeout(flagTimer)
  clearTimeout(pollTimer)
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('online', onVisible)
  if (old) void supabase().then((api) => api.removeChannel(old))
  useOnline.setState({ ...EMPTY })
}

/** When the other player has been gone long enough to claim the game. */
export const claimTime = (goneSince: number): number => goneSince + ABSENCE_LIMIT * 1000 + 500
