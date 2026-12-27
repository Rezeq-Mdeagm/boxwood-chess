import type { Color, EndReason } from '../core/index.ts'
import { OnlineError, currentPlayer, supabase } from '../online/client.ts'

// Everything the app can ask about other players. The database decides who may see and do what.

/** A player as every list shows them. What this player may not know is null. */
export interface Card {
  /** Only for friends and yourself. */
  id: string | null
  username: string
  avatar: string
  /** When a friend saved their own photo. Null without one. */
  photo: number | null
  rating: number | null
  rated_games: number | null
  /** Null unless you are friends and they show it. */
  online: boolean | null
  seen: number | null
  playing: boolean | null
}

export type Relation = 'friends' | 'asked' | 'asks' | 'blocked' | 'none'
export type Visibility = 'everyone' | 'friends' | 'nobody'

export interface Friend extends Card {
  since: number
}
export interface Request extends Card {
  at: number
}
export interface Found extends Card {
  relation: Relation
}
export interface Rival extends Found {
  id: string
  at: number
}

export interface Clock {
  initial_ms: number | null
  increment_ms: number | null
}

export interface Challenge extends Clock {
  id: string
  /** Sent by you. */
  mine: boolean
  who: Card
  /** The side the sender would like. */
  color: Color | 'random'
  rated: boolean
  at: number
  /** The game, once the other one has accepted. */
  game: string | null
}

export interface OpenGame extends Clock {
  code: string
  color: Color
  rival: string | null
  username: string | null
  avatar: string | null
  my_turn: boolean
  ply: number
  rated: boolean
  at: number
}

export interface Social {
  now: number
  me: Card & { visibility: Visibility; show_online: boolean }
  friends: Friend[]
  asks: Request[]
  asked: Request[]
  blocked: string[]
  challenges: Challenge[]
  games: OpenGame[]
  rivals: Rival[]
}

export interface Tally {
  win: number
  draw: number
  loss: number
}

export interface PastGame extends Clock {
  id: string
  color: Color
  winner: Color | null
  reason: EndReason
  ply: number
  rated: boolean
  at: number
}

export interface PlayerPage extends Card {
  me: boolean
  relation: Relation
  /** Whether you may see the statistics. */
  open: boolean
  joined: number | null
  /** Whatever that player's own devices have sent. Check it before showing it. */
  stats: unknown
  /** The rating after each of the last rated games, oldest first. */
  history: [number, number][] | null
  record: Tally | null
  /** Your games against each other, from your side. */
  versus: { white: Tally | null; black: Tally | null; games: PastGame[] } | null
}

export type Board = 'rating' | 'climbers' | 'wins' | 'puzzles' | 'rush' | 'brilliant' | 'trophies'

export interface Ranking {
  rows: { place: number; value: number; who: Card }[]
  mine: { place: number; value: number } | null
  players: number
  /** You don't show yourself to everyone, so you aren't on the list. */
  hidden: boolean
}

const PROBLEMS = {
  'account-needed': 'This needs an account. You can create one on your profile.',
  'bad-request': "The server didn't understand that. Reload the page and try again.",
  missing: 'There is no player with that name.',
  self: "That's you.",
  blocked: 'You have blocked this player. Unblock them first.',
  full: 'You have 200 friends, which is the most you can have.',
  declined: "They didn't accept your last request. You can ask again after a week.",
  'too-many': 'You have 30 open requests. Wait for some answers first.',
  gone: "That isn't open any more.",
  'not-friends': "You aren't friends any more.",
  'enough-rated': 'You two have played ten rated games today. Play a friendly one, or go on tomorrow.',
  'too-soon': 'Give it a moment, then try again.',
  away: "They aren't here any more. Send them a challenge of your own.",
  busy: 'They are in another game right now.',
  playing: 'Finish the game you are in first.',
} as const
export type Problem = keyof typeof PROBLEMS

/** The server said no, for a reason the player can understand. */
export class SocialError extends Error {
  override name = 'SocialError'
  readonly problem: Problem
  constructor(problem: Problem) {
    super(PROBLEMS[problem])
    this.problem = problem
  }
}

const call = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
  const api = await supabase()
  const { data, error } = await api.rpc(name, args)
  // Without a code there was no answer at all.
  if (error) throw error.message === 'account-needed' ? new SocialError('account-needed') : new OnlineError(error.code ? 'server' : 'offline')
  const { problem } = (data ?? {}) as { problem?: string }
  if (problem) throw new SocialError(problem in PROBLEMS ? (problem as Problem) : 'bad-request')
  return data as T
}

/** The same for steps that take an account. Renews the session first, and never makes a guest. */
const callAsMe = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
  if (!(await currentPlayer())) throw new SocialError('account-needed')
  return call<T>(name, args)
}

export const fetchSocial = () => callAsMe<Social>('social')
export const findPlayers = (text: string) => callAsMe<Found[]>('find_players', { p_text: text })
export const askFriend = (username: string) => callAsMe<{ relation: Relation }>('ask_friend', { p_username: username })
export const answerFriend = (username: string, yes: boolean) => callAsMe<{ relation: Relation }>('answer_friend', { p_username: username, p_yes: yes })
export const removeFriend = (username: string) => callAsMe<{ relation: Relation }>('remove_friend', { p_username: username })
export const blockPlayer = (username: string, on: boolean) => callAsMe<{ relation: Relation }>('block_player', { p_username: username, p_on: on })
export const sendChallenge = (username: string, { initial_ms, increment_ms }: Clock, color: Color | 'random', rated: boolean) =>
  callAsMe<{ id: string }>('send_challenge', { p_username: username, p_initial: initial_ms, p_increment: increment_ms, p_color: color, p_rated: rated })
export const answerChallenge = (id: string, yes: boolean) => callAsMe<{ code?: string }>('answer_challenge', { p_id: id, p_yes: yes })
export const cancelChallenge = (id: string) => callAsMe<{ ok: boolean }>('cancel_challenge', { p_id: id })
/** Null when nobody has that name. Works without an account. */
export const fetchPlayer = (username: string) => call<PlayerPage | null>('player_profile', { p_username: username })
export const fetchRanking = (board: Board, friends: boolean) => (friends ? callAsMe : call)<Ranking>('leaderboard', { p_board: board, p_friends: friends })

/** What to say when something didn't work. */
export const wordsFor = (error: unknown): string =>
  error instanceof SocialError || error instanceof OnlineError ? error.message : "Can't reach the server. Check your connection."
