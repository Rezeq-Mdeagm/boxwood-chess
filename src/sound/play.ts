import { afterPaint } from '../after-paint.ts'
import type { PlayedMove } from '../core/index.ts'
import { useSettings } from '../state/settings.ts'
import { RATE, renderSound } from './synth.ts'
import type { SoundName } from './synth.ts'

let context: AudioContext | null = null
const made = new Map<SoundName, Float32Array<ArrayBuffer>>()
const buffers = new Map<SoundName, AudioBuffer>()
/** The ones a game needs first come first. */
const ALL: readonly SoundName[] = ['move', 'capture', 'check', 'castle', 'right', 'wrong', 'promote', 'end', 'low-time', 'join']

const samplesOf = (name: SoundName): Float32Array<ArrayBuffer> => {
  const ready = made.get(name) ?? renderSound(name)
  made.set(name, ready)
  return ready
}

/** Makes one sound at a time while nothing else is going on, so no tap ever has to wait for them. */
const makeAhead = (): void => {
  const next = ALL.find((name) => !made.has(name))
  if (!next) return
  const make = () => {
    samplesOf(next)
    makeAhead()
  }
  if (typeof requestIdleCallback === 'function') requestIdleCallback(make, { timeout: 4000 })
  else setTimeout(make, 120)
}

/**
 * Browsers only allow sound after a tap or key press, so the first one turns it on.
 * Starting it can take a while, so the screen updates first. Safari then wants to be asked
 * again during a tap, which the end of the same tap takes care of.
 */
export const prepareSound = (): void => {
  let starting = false
  const unlock = () => {
    if (context?.state === 'suspended') void context.resume()
    if (starting) return
    starting = true
    afterPaint(() => {
      try {
        context = new AudioContext({ latencyHint: 'interactive' })
        void context.resume()
      } catch {
        // No audio on this device. The game plays silently.
      }
    })
  }
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown'] as const) window.addEventListener(type, unlock, { passive: true })
  setTimeout(makeAhead, 1500)
}

const bufferFor = (name: SoundName): AudioBuffer | null => {
  if (!context) return null
  const ready = buffers.get(name)
  if (ready) return ready
  const samples = samplesOf(name)
  const buffer = context.createBuffer(1, samples.length, RATE)
  buffer.copyToChannel(samples, 0)
  buffers.set(name, buffer)
  return buffer
}

export const playSound = (name: SoundName): void => {
  const { muted, volume } = useSettings.getState()
  lastSound.name = name
  lastSound.count += 1
  if (muted || !volume || !context || context.state === 'closed') return
  const buffer = bufferFor(name)
  if (!buffer) return
  const source = context.createBufferSource()
  source.buffer = buffer
  // No two knocks on a real board sound quite the same.
  if (name === 'move' || name === 'capture') source.playbackRate.value = 0.96 + Math.random() * 0.08
  const gain = context.createGain()
  gain.gain.value = volume ** 1.6
  source.connect(gain).connect(context.destination)
  source.start()
}

/** What was played last, so tests can check the right sound goes with each event. */
export const lastSound: { name: SoundName | null; count: number } = { name: null, count: 0 }

const vibrate = (pattern: number | number[]): void => {
  if (!useSettings.getState().vibration || typeof navigator.vibrate !== 'function') return
  // Browsers refuse before the first tap, and report an error for asking.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
  try {
    navigator.vibrate(pattern)
  } catch {
    // Not every device that has the function can vibrate.
  }
}

export const soundForMove = (move: PlayedMove): SoundName => {
  if (move.check) return 'check'
  if (move.promotion) return 'promote'
  if (move.kind === 'castle-king' || move.kind === 'castle-queen') return 'castle'
  return move.captured ? 'capture' : 'move'
}

export const moveFeedback = (move: PlayedMove): void => {
  const sound = soundForMove(move)
  playSound(sound)
  vibrate(sound === 'move' ? 9 : sound === 'capture' ? [12, 28, 14] : [14, 30, 10])
}

export const signal = (name: 'end' | 'low-time' | 'right' | 'wrong' | 'join'): void => {
  playSound(name)
  vibrate({ end: [30, 60, 40], 'low-time': [20, 40, 20], right: 12, wrong: [22, 40, 22], join: 20 }[name])
}
