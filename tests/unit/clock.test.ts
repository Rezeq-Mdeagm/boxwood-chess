import { describe, expect, it } from 'vitest'
import {
  canStillMate,
  controlLabel,
  customControl,
  flaggedSide,
  formatTime,
  newClock,
  parseControl,
  pressClock,
  spokenTime,
  startClock,
  stopClock,
  timeLeft,
  timeoutOutcome,
} from '../../src/core/index.ts'

const control = { initial: 180_000, increment: 2000 }

describe('clocks', () => {
  it('starts only after both sides have moved once', () => {
    let clock = newClock(control)
    clock = pressClock(clock, control, 'w', 1, 50_000)
    expect(clock.running).toBeNull()
    expect(timeLeft(clock, 'b', 90_000)).toBe(180_000)
    clock = pressClock(clock, control, 'b', 2, 90_000)
    expect(clock).toEqual({ w: 180_000, b: 180_000, running: 'w', since: 90_000 })
  })

  it('takes off the time used, then adds the increment', () => {
    let clock = startClock(newClock(control), 'w', 0)
    expect(timeLeft(clock, 'w', 10_000)).toBe(170_000)
    expect(timeLeft(clock, 'b', 10_000)).toBe(180_000)
    clock = pressClock(clock, control, 'w', 3, 10_000)
    expect(clock).toEqual({ w: 172_000, b: 180_000, running: 'b', since: 10_000 })
  })

  it('flags the running side only, and never goes below zero', () => {
    const clock = startClock({ ...newClock(control), w: 500 }, 'w', 1000)
    expect(flaggedSide(clock, 1499)).toBeNull()
    expect(flaggedSide(clock, 1500)).toBe('w')
    expect(timeLeft(clock, 'w', 99_999)).toBe(0)
    expect(flaggedSide(stopClock(clock, 1200), 99_999)).toBeNull()
  })

  it('ignores a device clock that jumps backwards', () => {
    const clock = startClock(newClock(control), 'w', 5000)
    expect(timeLeft(clock, 'w', 1000)).toBe(180_000)
  })

  it('reads and writes time controls, keeping custom ones in range', () => {
    expect(controlLabel(control)).toBe('3+2')
    expect(parseControl('15+10')).toEqual({ initial: 900_000, increment: 10_000 })
    expect(parseControl('nonsense')).toBeNull()
    expect(customControl(0, 999)).toEqual({ initial: 60_000, increment: 180_000 })
    expect(customControl(Number.NaN, Number.NaN)).toEqual({ initial: 60_000, increment: 0 })
  })

  it('formats times for eyes and for ears', () => {
    expect(formatTime(180_000)).toBe('3:00')
    expect(formatTime(59_001)).toBe('1:00')
    expect(formatTime(9940)).toBe('9.9')
    expect(formatTime(0)).toBe('0.0')
    expect(formatTime(3_723_000)).toBe('1:02:03')
    expect(spokenTime(61_000)).toBe('1 minute 1 second')
    expect(spokenTime(45_000)).toBe('45 seconds')
  })
})

describe('running out of time', () => {
  it.each([
    ['a lone king', '4k3/8/8/8/8/8/8/Q3K3 w - - 0 1', 'b', false],
    ['a king and queen', '4k3/8/8/8/8/8/8/Q3K3 w - - 0 1', 'w', true],
    ['a king and one bishop against a queen', '3qk3/8/8/8/8/8/8/2B1K3 w - - 0 1', 'w', false],
    ['a king and one knight against a queen', '3qk3/8/8/8/8/8/8/1N2K3 w - - 0 1', 'w', false],
    ['a king and one knight against a rook', '3rk3/8/8/8/8/8/8/1N2K3 w - - 0 1', 'w', true],
    ['a king and one bishop against a pawn', '4k3/p7/8/8/8/8/8/2B1K3 w - - 0 1', 'w', true],
    ['two knights', '4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1', 'w', true],
    ['two bishops on different shades', '4k3/8/8/8/8/8/8/2BBK3 w - - 0 1', 'w', true],
    ['a single pawn', '4k3/8/8/8/8/8/P7/4K3 w - - 0 1', 'w', true],
  ] as const)('%s can still give checkmate: %s', (_name, fen, color, expected) => {
    expect(canStillMate(fen, color)).toBe(expected)
  })

  it('loses, unless the other side has too few pieces to give checkmate', () => {
    const fen = '4k3/8/8/8/8/8/8/Q3K3 w - - 0 1'
    expect(timeoutOutcome(fen, 'b')).toEqual({ winner: 'w', reason: 'timeout' })
    expect(timeoutOutcome(fen, 'w')).toEqual({ winner: null, reason: 'timeout-insufficient' })
  })
})
