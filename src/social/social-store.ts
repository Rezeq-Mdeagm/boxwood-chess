import type { RealtimeChannel } from '@supabase/supabase-js'
import { create } from 'zustand'
import { hasBoard } from '../menu/places.ts'
import { endAccount, useSaved } from '../online/account-state.ts'
import { currentPlayer, supabase } from '../online/client.ts'
import { shareName } from '../online/identity.ts'
import { navigate } from '../router.tsx'
import { signal } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import { SocialError, answerChallenge, fetchSocial, wordsFor } from './api.ts'
import type { Card, Challenge, Relation, Social } from './api.ts'
import { useNews } from './news.ts'
import { usePhoto } from './photo.ts'
import { share, watchStats } from './publish.ts'

// Friends, requests and challenges, kept up to date while the app is open.
// News arrives over a private channel. The app also asks every so often, which tells friends that this player is here.

interface SocialState {
  data: Social | null
  /** The last try to reach the server failed, so what is shown may be old. */
  offline: boolean
  /** Someone accepted your challenge, and the game waits for you. */
  ready: { code: string; who: Card } | null
  /** Challenges put aside for now, by id. They stay on the Friends page. */
  aside: readonly string[]
}

const EMPTY: SocialState = { data: null, offline: false, ready: null, aside: [] }

export const useSocial = create<SocialState>(() => EMPTY)

/** Friends see each other as here for 75 seconds after every look. */
const EVERY = 50_000
const EVERY_WHILE_WAITING = { live: 20_000, alone: 4000 }
const AFTER_A_FAILURE = 15_000

/** The current start of the service. Zero while it is off. */
let turn = 0
let turns = 0
let timer = 0
let live = false
let checkedAt = 0
let channel: RealtimeChannel | null = null
let stops: (() => void)[] = []
/** The challenge whose waiting window is open. Its game begins at once. */
let waitingFor: string | null = null

export const isTimed = (clock: { initial_ms: number | null }): boolean => clock.initial_ms !== null

/** Waiting for someone to accept a game with a clock. The server needs to see that this player is still there. */
const holdsOn = (data: Social | null): boolean => Boolean(data?.challenges.some((challenge) => challenge.mine && !challenge.game && isTimed(challenge)))

const plan = () => {
  clearTimeout(timer)
  if (!turn) return
  const { data, offline } = useSocial.getState()
  const waiting = holdsOn(data)
  if (document.visibilityState === 'hidden' && !waiting) return
  timer = window.setTimeout(() => void refreshSocial(), offline ? AFTER_A_FAILURE : waiting ? EVERY_WHILE_WAITING[live ? 'live' : 'alone'] : EVERY)
}

// ---- Games that begin ----

const BEGUN = 'boxwood.begun'
const readBegun = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(BEGUN) ?? '[]') as string[]
  } catch {
    return []
  }
}
const markBegun = (code: string) => {
  try {
    sessionStorage.setItem(BEGUN, JSON.stringify([...readBegun(), code].slice(-20)))
  } catch {
    // Then it may be offered once more after a reload.
  }
}

/** Goes to a game that someone has just accepted, or offers it where going there would interrupt something. */
const beginGames = ({ challenges, games }: Social) => {
  const { ready } = useSocial.getState()
  if (ready && !games.some((game) => game.code === ready.code)) useSocial.setState({ ready: null })
  const begun = readBegun()
  const accepted = challenges.find((challenge) => challenge.mine && challenge.game && !begun.includes(challenge.game))
  if (!accepted?.game) return
  markBegun(accepted.game)
  signal('join')
  announce(`${accepted.who.username} accepted. The game begins.`)
  const free = isTimed(accepted) && !hasBoard(location.pathname) && document.visibilityState === 'visible'
  if (waitingFor === accepted.id || free) navigate(`/play/${accepted.game}`)
  else useSocial.setState({ ready: { code: accepted.game, who: accepted.who } })
}

export const closeReady = (): void => useSocial.setState({ ready: null })

/** While a challenge's own window is open, its game may start by itself. */
export const waitFor = (id: string | null): void => {
  waitingFor = id
}

// ---- News ----

const names = (list: readonly { username: string }[]) => new Set(list.map((entry) => entry.username))

const tellNews = (before: Social | null, now: Social) => {
  const count = now.asks.length + now.challenges.filter((challenge) => !challenge.mine).length + now.games.filter((game) => game.my_turn && !isTimed(game)).length
  useNews.setState({ count, words: count === 1 ? 'one thing is waiting for you' : `${count} things are waiting for you` })
  if (!before) return
  const [asked, wasAsked, friends] = [names(before.asks), names(before.asked), names(before.friends)]
  for (const { username } of now.asks) if (!asked.has(username)) showToast(`${username} would like to be your friend`)
  for (const { username } of now.friends) if (!friends.has(username) && wasAsked.has(username)) showToast(`${username} is your friend now`)
  const known = new Set(before.challenges.map((challenge) => challenge.id))
  for (const challenge of now.challenges) {
    if (challenge.mine || known.has(challenge.id)) continue
    signal('join')
    // Elsewhere a bar with the answer buttons comes up. It would be in the way of a board.
    if (hasBoard(location.pathname)) showToast(`${challenge.who.username} challenges you. It waits under Friends.`)
    else announce(`${challenge.who.username} challenges you to a game`)
  }
}

interface News {
  kind: 'asks' | 'friends' | 'challenge' | 'accepted' | 'declined' | 'quiet'
  who?: string
}

const hear = ({ kind, who }: News) => {
  if (kind === 'declined' && who) showToast(`${who} can't play right now`)
  void refreshSocial()
}

// ---- Looking ----

const look = async (): Promise<void> => {
  const run = turn
  if (!run) return
  try {
    const data = await fetchSocial()
    if (run !== turn) return
    checkedAt = Date.now()
    const { data: before } = useSocial.getState()
    useSocial.setState({ data, offline: false })
    tellNews(before, data)
    beginGames(data)
    void shareNow()
  } catch (error) {
    if (run !== turn) return
    if (error instanceof SocialError && error.problem === 'account-needed') return endAccount()
    useSocial.setState({ offline: true })
  }
  plan()
}

const shareNow = async () => {
  const { data } = useSocial.getState()
  const changed = data && (await share(data))
  const { data: latest } = useSocial.getState()
  if (changed && latest) useSocial.setState({ data: { ...latest, me: { ...latest.me, ...changed } } })
}

let line: Promise<void> = Promise.resolve()
let next: Promise<void> | null = null

/** Asks for everything again. What was changed before this call is in the answer. */
export const refreshSocial = (): Promise<void> => {
  next ??= line.then(() => {
    next = null
    return look()
  })
  line = next
  return next
}

const connect = async (run: number) => {
  try {
    const [api, me] = await Promise.all([supabase(), currentPlayer()])
    if (!me || run !== turn) return
    await api.realtime.setAuth()
    if (run !== turn) return
    channel = api.channel(`player:${me.id}`, { config: { private: true } })
    channel
      .on('broadcast', { event: 'news' }, ({ payload }) => hear(payload as News))
      .subscribe((status) => {
        if (run !== turn) return
        const before = live
        live = status === 'SUBSCRIBED'
        // Something may have happened before the channel was open.
        if (live && !before) void refreshSocial()
        else plan()
      })
  } catch {
    // Asking every so often does the job too.
  }
}

const onVisible = () => {
  if (document.visibilityState === 'visible' && Date.now() - checkedAt > 5000) void refreshSocial()
  else plan()
}
const onOnline = () => {
  if (!channel) void connect(turn)
  void refreshSocial()
}

/** Starts looking after friends. Call it once someone is signed in. Returns a way to stop. */
export const startSocial = (): (() => void) => {
  turns += 1
  turn = turns
  const run = turn
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onOnline)
  stops = [
    watchStats(),
    // A new picture or photo shows up at once, not only at the next look.
    useSaved.subscribe((now, before) => {
      if (now.state === 'saved' && before.state !== 'saved') void shareNow()
    }),
    usePhoto.subscribe(({ photo, gone }) => {
      if (gone || (photo && !photo.at)) void shareNow()
    }),
    () => document.removeEventListener('visibilitychange', onVisible),
    () => window.removeEventListener('online', onOnline),
  ]
  void refreshSocial()
  void connect(run)
  return () => {
    if (run === turn) stopSocial()
  }
}

const stopSocial = () => {
  turn = 0
  clearTimeout(timer)
  for (const stop of stops) stop()
  stops = []
  const old = channel
  channel = null
  live = false
  if (old) void supabase().then((api) => api.removeChannel(old))
  useSocial.setState(EMPTY)
  useNews.setState({ count: 0, words: '' })
}

// ---- Steps ----

/** How things stand by the latest news, which is newer than what the page was loaded with. */
export const relationIn = (data: Social | null, username: string): Relation | null => {
  if (!data) return null
  const has = (list: readonly { username: string }[]) => list.some((entry) => entry.username === username)
  return has(data.friends) ? 'friends' : has(data.asks) ? 'asks' : has(data.asked) ? 'asked' : data.blocked.includes(username) ? 'blocked' : 'none'
}

/** Runs one step, says what went wrong, and brings everything up to date. Resolves with whether it worked. */
export const doSocial = async (step: () => Promise<unknown>, done?: string): Promise<boolean> => {
  try {
    await step()
    if (done) showToast(done)
    return true
  } catch (error) {
    showToast(wordsFor(error))
    return false
  } finally {
    void refreshSocial()
  }
}

export const putAside = (id: string): void => useSocial.setState(({ aside }) => ({ aside: [...aside, id] }))

/** Accepts a challenge and goes to the board, or says no. */
export const answer = (challenge: Challenge, yes: boolean): Promise<boolean> =>
  doSocial(async () => {
    if (yes) await shareName().catch(() => {})
    const { code } = await answerChallenge(challenge.id, yes)
    if (!code) return
    markBegun(code)
    navigate(`/play/${code}`)
  })
