import { controlLabel } from '../core/index.ts'
import type { Card, Challenge, Clock } from './api.ts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const longDate = (at: number): string => new Date(at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

const some = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

/** "12 minutes ago". Both times are the server's. */
export const ago = (at: number, now: number): string => {
  const past = now - at
  if (past < 2 * MINUTE) return 'a moment ago'
  if (past < HOUR) return `${some(Math.floor(past / MINUTE), 'minute')} ago`
  if (past < DAY) return `${some(Math.floor(past / HOUR), 'hour')} ago`
  if (past < 2 * DAY) return 'yesterday'
  if (past < 30 * DAY) return `${Math.floor(past / DAY)} days ago`
  return `on ${new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`
}

/** Whether a friend is here, as far as they let you know. Null when they don't show it. */
export const hereWords = (card: Pick<Card, 'online' | 'playing' | 'seen'>, now: number): string | null =>
  card.playing ? 'Playing a game' : card.online ? 'Here now' : card.seen ? `Last here ${ago(card.seen, now)}` : null

export const clockWords = ({ initial_ms, increment_ms }: Clock): string => (initial_ms === null ? 'No clock' : controlLabel({ initial: initial_ms, increment: increment_ms ?? 0 }))

/** What someone would be getting into. */
export const challengeWords = (challenge: Pick<Challenge, 'initial_ms' | 'increment_ms' | 'rated' | 'color' | 'mine'>): string => {
  const { color, mine, rated } = challenge
  const side = color === 'random' ? 'The sides are drawn.' : `You play ${(color === 'w') === mine ? 'White' : 'Black'}.`
  return `${clockWords(challenge)}, ${rated ? 'rated' : 'friendly'}. ${side}`
}
