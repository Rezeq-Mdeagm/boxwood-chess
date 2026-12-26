import { afterPaint } from '../after-paint.ts'
import type { Color, Outcome, PlayedMove } from '../core/index.ts'
import { useSettings } from '../state/settings.ts'
import { RATE, renderSound } from './synth.ts'
import type { SoundName } from './synth.ts'

let context: AudioContext | null = null
const made = new Map<SoundName, Float32Array<ArrayBuffer>>()
const buffers = new Map<SoundName, AudioBuffer>()

const samplesOf = (name: SoundName): Float32Array<ArrayBuffer> => {
  const ready = made.get(name) ?? renderSound(name)
  made.set(name, ready)
  return ready
}

/** Makes every sound in the background, so no tap has to wait for one. If that fails, each is made when it is first needed. */
const makeAhead = (): void => {
  try {
    const worker = new Worker(new URL('./make-sounds.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ name: SoundName; samples: Float32Array<ArrayBuffer> }>) => {
      if (!made.has(data.name)) made.set(data.name, data.samples)
    }
    worker.onerror = () => worker.terminate()
  } catch {
    // Nothing is lost. The first move makes its own sound.
  }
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
  // Menus click like the wooden blocks they are made of.
  document.addEventListener('click', ({ target }) => {
    if (!(target instanceof Element)) return
    const control = target.closest('a, button, summary, label')
    // A label passes its click on to its box, so only the box counts. The board and the move list have sounds of their own.
    if (!control || (control.matches('label') && !target.matches('input')) || control.closest('.board, .moves')) return
    playSound(control.matches('[aria-label="Back"], [aria-label="Close"]') ? 'back' : 'tap')
  })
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

/** Every sound is made equally loud. These ones should stay in the background. */
const SOFT: Partial<Record<SoundName, number>> = { tap: 0.4, back: 0.4, pick: 0.22, win: 0.85, lose: 0.8 }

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
  gain.gain.value = volume ** 1.6 * (SOFT[name] ?? 1)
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
  if (move.mate) return 'mate'
  if (move.check) return 'check'
  if (move.promotion) return 'promote'
  if (move.kind === 'castle-king' || move.kind === 'castle-queen') return 'castle'
  return move.captured ? 'capture' : 'move'
}

/** `light` keeps a checkmate to a knock and a bell, for puzzles, where there can be one every few seconds. */
export const moveFeedback = (move: PlayedMove, light = false): void => {
  const sound = light && move.mate ? 'check' : soundForMove(move)
  playSound(sound)
  vibrate(sound === 'move' ? 9 : sound === 'capture' ? [12, 28, 14] : sound === 'mate' ? [45, 400, 30, 50, 12] : [14, 30, 10])
}

export const signal = (name: 'end' | 'win' | 'lose' | 'low-time' | 'right' | 'wrong' | 'join' | 'brilliant' | 'medal'): void => {
  playSound(name)
  const pattern = { end: [30, 60, 40], win: [30, 60, 30, 60, 70], lose: 60, 'low-time': [20, 40, 20], right: 12, wrong: [22, 40, 22], join: 20, brilliant: [12, 40, 12, 40, 24], medal: [20, 50, 40] }
  vibrate(pattern[name])
}

/** The music at the end of a game. `me` is the player's side, or null when two people share this device. */
export const endMusic = (outcome: Outcome, me: Color | null): void => {
  const name = !outcome.winner ? 'end' : me && outcome.winner !== me ? 'lose' : 'win'
  // After a checkmate, the king has to hit the board first.
  window.setTimeout(() => signal(name), outcome.reason === 'checkmate' ? 780 : 260)
}
