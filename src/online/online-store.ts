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
  outcomeOf,
  parseUci,
  pressClock,
  seatOf,
  timeLeft,
  toUci,
  turnFromFen,
} from '../core/index.ts'
import type { ClockState, Color, GameRow, MoveInput, PlayedMove } from '../core/index.ts'
import { moveFeedback, signal } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import { saveToArchive } from '../state/archive.ts'
import { removeKey, writeJson } from '../state/storage.ts'
import { OnlineError, beat, clockOffset, enter, fetchGame, play, supabase } from './client.ts'
import type { Timed } from './client.ts'

export const RESUME_KEY = 'boxwood.online'

export interface OnlineView {
  row: GameRow
  me: Color
  /** The game on this player's screen, including a move the server hasn't confirmed yet. */
  game: Game
  clock: ClockState | null
}

interface OnlineState {
  view: OnlineView | null
  problem: string | null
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
}

const EMPTY: OnlineState = {
  view: null,
  problem: null,
  pending: null,
  premove: null,
  link: 'connecting',
  offset: 0,
  goneSince: null,
  message: null,
  busy: false,
}

export const useOnline = create<OnlineState>(() => EMPTY)

const BEAT_MS = 10_000
const POLL_MS = 1500
/** Silence longer than two missed beats means the other player has probably dropped. */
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
  useOnline.setState({ view, pending: nextPending, offset: clockOffset(), problem: null })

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
    announce(`${(me === 'w' ? row.black_name : row.white_name) ?? 'Your friend'} has joined. The game begins.`)
  }
  if (before?.row.status === 'active' && row.status === 'finished') finished(row, me)
  if (row.draw_offer && row.draw_offer !== me && before?.row.draw_offer !== row.draw_offer) {
    signal('join')
    announce('Your opponent offers a draw')
  }
  if (row.rematch_offer && row.rematch_offer !== me && !before?.row.rematch_offer) {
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

/** Online games are kept on the device too, for the profile page and reviews. */
const keep = (row: GameRow, me: Color) => {
  const outcome = outcomeOf(row)
  if (!outcome || row.ply === 0) return
  const game = Game.fromUci(moveList(row))
  const control = controlOf(row)
  const players = { w: row.white_name ?? 'White', b: row.black_name ?? 'Black' }
  const change = me === 'w' ? row.white_change : row.black_change
  void saveToArchive({
    id: row.id,
    mode: 'online',
    createdAt: Date.parse(row.created_at),
    updatedAt: Date.parse(row.finished_at ?? row.updated_at),
    pgn: game.toPgn({
      headers: {
        Event: row.rated ? 'Rated online game' : 'Online game with a friend',
        Site: 'Boxwood',
        Date: row.created_at.slice(0, 10).replace(/-/g, '.'),
        Round: '-',
        White: players.w,
        Black: players.b,
        TimeControl: control ? `${control.initial / 1000}+${control.increment / 1000}` : '-',
      },
      outcome,
    }),
    ply: row.ply,
    players,
    control,
    clock: null,
    clockHistory: [],
    outcome,
    human: me,
    ...(change === null ? {} : { ratingChange: change }),
  })
}

/** Lets the home screen offer a way back into a running game. */
const remember = (row: GameRow) => {
  if (row.status === 'active') writeJson(RESUME_KEY, { id: row.id, at: Date.now() })
  else removeKey(RESUME_KEY)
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
    if (row) accept(row)
    else if (!state().view) useOnline.setState({ problem: "This game doesn't exist, or you aren't playing in it." })
  } catch {
    if (gameId === id && !state().view) useOnline.setState({ problem: "Can't reach the server. Check your connection." })
  }
}

const heardFrom = () => {
  if (state().goneSince !== null) useOnline.setState({ goneSince: null })
}

const sendBeat = async () => {
  const id = gameId
  if (!id || state().view?.row.status !== 'active') return
  const silence = await beat(id).catch(() => null)
  if (gameId !== id) return
  useOnline.setState({ offset: clockOffset() })
  if (silence === null) return
  if (silence > QUIET) useOnline.setState({ goneSince: Date.now() - silence * 1000 })
  else if (state().goneSince !== null && silence < QUIET / 2) heardFrom()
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
    .on('presence', { event: 'leave' }, ({ key }) => {
      const here = channel?.presenceState() ?? {}
      if (key !== player && !here[key] && state().view?.row.status === 'active') {
        useOnline.setState({ goneSince: Date.now() })
        void sendBeat()
      }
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

/** Opens an online game, or comes back to one after a refresh or a lost connection. */
export const openOnline = async (id: string): Promise<void> => {
  if (gameId === id && state().view) return
  closeOnline()
  gameId = id
  useOnline.setState({ ...EMPTY })
  try {
    const me = await enter()
    if (gameId !== id) return
    playerId = me.id
    await refresh()
    if (gameId !== id || !state().view) return
    void connect(id, me.id).catch(() => {
      useOnline.setState({ link: 'lost' })
    })
    poll()
    void sendBeat()
    timers.push(window.setInterval(() => void sendBeat(), BEAT_MS))
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
  } catch (error) {
    if (gameId === id) useOnline.setState({ problem: (error as Error).message })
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
}

export const canClaimAt = (goneSince: number): number => goneSince + ABSENCE_LIMIT * 1000 + 500

export const onlineTurn = (view: OnlineView): Color => turnFromFen(view.game.fen)
