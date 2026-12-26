/**
 * Sounds are made in code, by adding up the ringing tones of a small piece of wood or brass.
 * There is nothing to download, and they work offline.
 */
export const SOUNDS = ['move', 'capture', 'check', 'castle', 'right', 'wrong', 'promote', 'end', 'low-time', 'join'] as const
export type SoundName = (typeof SOUNDS)[number]

interface Tone {
  frequency: number
  /** Time for the tone to fall to about a third of its loudness, in seconds. */
  decay: number
  level: number
}

export const RATE = 44_100

const WOOD: readonly Tone[] = [
  { frequency: 196, decay: 0.035, level: 0.75 },
  { frequency: 431, decay: 0.026, level: 0.6 },
  { frequency: 1012, decay: 0.013, level: 0.42 },
  { frequency: 1873, decay: 0.008, level: 0.3 },
  { frequency: 3290, decay: 0.004, level: 0.18 },
]

const bell = (frequency: number, decay: number): readonly Tone[] => [
  { frequency, decay, level: 0.5 },
  { frequency: frequency * 2.76, decay: decay * 0.45, level: 0.16 },
  { frequency: frequency * 5.4, decay: decay * 0.2, level: 0.07 },
]

/** A wooden bar, like a marimba. */
const bar = (frequency: number, decay: number): readonly Tone[] => [
  { frequency, decay, level: 0.62 },
  { frequency: frequency * 3.93, decay: decay * 0.22, level: 0.2 },
  { frequency: frequency * 9.2, decay: decay * 0.08, level: 0.06 },
]

interface Hit {
  at: number
  tones: readonly Tone[]
  gain?: number
  pitch?: number
  /** Loudness of the soft click at the start. */
  click?: number
}

const RECIPES: Record<SoundName, readonly Hit[]> = {
  move: [{ at: 0, tones: WOOD, click: 0.5 }],
  capture: [
    { at: 0, tones: WOOD, pitch: 1.5, gain: 0.8, click: 0.9 },
    { at: 0.042, tones: WOOD, pitch: 0.88, gain: 1.05, click: 0.5 },
  ],
  castle: [
    { at: 0, tones: WOOD, gain: 0.85, click: 0.5 },
    { at: 0.115, tones: WOOD, pitch: 0.92, click: 0.5 },
  ],
  check: [
    { at: 0, tones: WOOD, click: 0.5 },
    { at: 0.03, tones: bell(988, 0.16), gain: 0.55 },
  ],
  promote: [
    { at: 0, tones: WOOD, click: 0.4 },
    { at: 0.05, tones: bar(523, 0.13), gain: 0.7 },
    { at: 0.13, tones: bar(659, 0.13), gain: 0.7 },
    { at: 0.21, tones: bar(988, 0.2), gain: 0.75 },
  ],
  'low-time': [
    { at: 0, tones: bar(1175, 0.03), gain: 0.7, click: 0.4 },
    { at: 0.14, tones: bar(1175, 0.03), gain: 0.7, click: 0.4 },
    { at: 0.28, tones: bar(1175, 0.03), gain: 0.7, click: 0.4 },
  ],
  end: [
    { at: 0, tones: bar(392, 0.3), gain: 0.6 },
    { at: 0.13, tones: bar(494, 0.3), gain: 0.55 },
    { at: 0.26, tones: bar(587, 0.45), gain: 0.6 },
    { at: 0.26, tones: bar(294, 0.45), gain: 0.4 },
  ],
  right: [
    { at: 0, tones: bar(659, 0.09), gain: 0.6 },
    { at: 0.075, tones: bar(988, 0.16), gain: 0.65 },
  ],
  wrong: [
    { at: 0, tones: bar(220, 0.09), gain: 0.75, click: 0.2 },
    { at: 0.1, tones: bar(185, 0.13), gain: 0.75 },
  ],
  join: [
    { at: 0, tones: bell(784, 0.2), gain: 0.5 },
    { at: 0.12, tones: bell(1047, 0.28), gain: 0.5 },
  ],
}

export const renderSound = (name: SoundName): Float32Array<ArrayBuffer> => {
  const hits = RECIPES[name]
  const length = Math.max(...hits.map((hit) => hit.at + 7 * Math.max(...hit.tones.map((tone) => tone.decay)) + 0.02))
  const samples = new Float32Array(Math.ceil(length * RATE))
  let noise = 0x2f6e2b1
  for (const { at, tones, gain = 1, pitch = 1, click = 0 } of hits) {
    const start = Math.round(at * RATE)
    for (const { frequency, decay, level } of tones) {
      // Each sample turns the last one a little further round a shrinking circle. Asking for a sine every time takes far longer.
      const step = (2 * Math.PI * frequency * pitch) / RATE
      const fade = Math.exp(-1 / (decay * RATE))
      const loudest = level * gain * 0.5
      const turn = Math.cos(step) * fade
      const shift = Math.sin(step) * fade
      const count = Math.min(samples.length - start, Math.ceil(Math.log(0.00004 / loudest) / Math.log(fade)))
      let sine = 0
      let cosine = loudest
      for (let index = 0; index < count; index += 1) {
        const attack = index < 40 ? index / 40 : 1
        samples[start + index] = (samples[start + index] as number) + sine * attack
        const next = sine * turn + cosine * shift
        cosine = cosine * turn - sine * shift
        sine = next
      }
    }
    if (click) {
      let last = 0
      const span = Math.round(RATE * 0.006)
      for (let index = 0; index < span && start + index < samples.length; index += 1) {
        noise = (noise * 1664525 + 1013904223) >>> 0
        const white = noise / 2147483648 - 1
        last += (white - last) * 0.45
        samples[start + index] = (samples[start + index] ?? 0) + last * click * gain * 0.4 * (1 - index / span) ** 2
      }
    }
  }
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  const scale = peak ? 0.8 / peak : 0
  for (let index = 0; index < samples.length; index += 1) samples[index] = (samples[index] as number) * scale
  return samples
}
