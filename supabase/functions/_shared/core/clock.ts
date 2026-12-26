// Copied from src/core/clock.ts by scripts/sync-core.mjs. Change the original.
import { opposite } from './types.ts'
import type { Color } from './types.ts'

/** Times are in milliseconds. An untimed game has no time control and no clock. */
export interface TimeControl {
  initial: number
  increment: number
}

export interface ClockState {
  /** Time left when the current turn began. */
  w: number
  b: number
  running: Color | null
  /** When the running side's turn began, on the same time base as `now`. */
  since: number
}

const MINUTE = 60_000

export const TIME_CONTROLS: readonly { id: string; label: string; control: TimeControl | null }[] = [
  { id: 'untimed', label: 'No clock', control: null },
  { id: '1+0', label: '1+0', control: { initial: MINUTE, increment: 0 } },
  { id: '3+2', label: '3+2', control: { initial: 3 * MINUTE, increment: 2000 } },
  { id: '5+0', label: '5+0', control: { initial: 5 * MINUTE, increment: 0 } },
  { id: '10+0', label: '10+0', control: { initial: 10 * MINUTE, increment: 0 } },
  { id: '15+10', label: '15+10', control: { initial: 15 * MINUTE, increment: 10_000 } },
]

export const CUSTOM_LIMITS = { minutes: { min: 1, max: 180 }, increment: { min: 0, max: 180 } } as const

export const customControl = (minutes: number, incrementSeconds: number): TimeControl => {
  const clamp = (value: number, { min, max }: { min: number; max: number }) =>
    Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)))
  return {
    initial: clamp(minutes, CUSTOM_LIMITS.minutes) * MINUTE,
    increment: clamp(incrementSeconds, CUSTOM_LIMITS.increment) * 1000,
  }
}

export const controlLabel = (control: TimeControl | null): string =>
  control ? `${control.initial / MINUTE}+${control.increment / 1000}` : 'No clock'

export const parseControl = (label: string): TimeControl | null => {
  const match = /^(\d{1,3})\+(\d{1,3})$/.exec(label)
  return match ? customControl(Number(match[1]), Number(match[2])) : null
}

/** Neither clock runs until both sides have made their first move, so nobody loses time to a slow start. */
export const FREE_PLIES = 2

export const newClock = (control: TimeControl): ClockState => ({
  w: control.initial,
  b: control.initial,
  running: null,
  since: 0,
})

export const timeLeft = (clock: ClockState, color: Color, now: number): number => {
  const spent = clock.running === color ? Math.max(0, now - clock.since) : 0
  return Math.max(0, clock[color] - spent)
}

/** The clock after `mover` plays the move that brings the game to `ply` half-moves. */
export const pressClock = (
  clock: ClockState,
  control: TimeControl,
  mover: Color,
  ply: number,
  now: number,
): ClockState => {
  const bonus = clock.running === mover ? control.increment : 0
  return {
    ...clock,
    [mover]: timeLeft(clock, mover, now) + bonus,
    running: ply >= FREE_PLIES ? opposite(mover) : null,
    since: now,
  }
}

/** The side whose time has run out, if any. */
export const flaggedSide = (clock: ClockState, now: number): Color | null =>
  clock.running && timeLeft(clock, clock.running, now) <= 0 ? clock.running : null

export const stopClock = (clock: ClockState, now: number): ClockState => ({
  w: timeLeft(clock, 'w', now),
  b: timeLeft(clock, 'b', now),
  running: null,
  since: now,
})

export const startClock = (clock: ClockState, side: Color, now: number): ClockState => ({
  ...clock,
  running: side,
  since: now,
})

/** 9:05, 1:02:03, or 8.4 when under ten seconds. */
export const formatTime = (ms: number): string => {
  if (ms < 10_000) return (Math.floor(Math.max(0, ms) / 100) / 10).toFixed(1)
  const total = Math.ceil(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

/** Time in words, for screen readers. */
export const spokenTime = (ms: number): string => {
  const total = Math.ceil(Math.max(0, ms) / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  const part = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`
  if (!minutes) return part(seconds, 'second')
  return seconds ? `${part(minutes, 'minute')} ${part(seconds, 'second')}` : part(minutes, 'minute')
}
