/**
 * Sounds are made in code, by adding up the ringing tones of a small piece of wood or brass.
 * There is nothing to download, and they work offline.
 */
export const SOUNDS = [
  'move', 'capture', 'tap', 'back', 'pick', 'check', 'castle', 'right', 'wrong', 'promote', 'mate', 'win', 'lose', 'end', 'low-time', 'join',
  'brilliant', 'medal',
] as const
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

/** Checkmate, and the music for winning and losing, are built from more than struck wood. See `compose`. */
type Composed = 'mate' | 'win' | 'lose'

const RECIPES: Record<Exclude<SoundName, Composed>, readonly Hit[]> = {
  // The menus are made of wood too: a small block pressed down, and one let go.
  tap: [{ at: 0, tones: WOOD, pitch: 1.62, click: 0.55 }],
  back: [{ at: 0, tones: WOOD, pitch: 1.18, click: 0.35 }],
  pick: [{ at: 0, tones: WOOD, pitch: 2.1, gain: 0.7, click: 1.1 }],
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
  // Glass, for a brilliant or tricky move.
  brilliant: [
    { at: 0, tones: bar(659, 0.12), gain: 0.55 },
    { at: 0.055, tones: bell(1319, 0.2), gain: 0.42 },
    { at: 0.11, tones: bell(1661, 0.22), gain: 0.4 },
    { at: 0.165, tones: bell(1976, 0.26), gain: 0.4 },
    { at: 0.235, tones: bell(2637, 0.42), gain: 0.42 },
  ],
  medal: [
    { at: 0, tones: bar(523, 0.2), gain: 0.6 },
    { at: 0.1, tones: bar(659, 0.2), gain: 0.6 },
    { at: 0.2, tones: bar(784, 0.24), gain: 0.62 },
    { at: 0.33, tones: bar(1047, 0.42), gain: 0.66 },
    { at: 0.33, tones: bell(2093, 0.4), gain: 0.3 },
  ],
}

/** Adds one struck sound to the mix. */
const strike = (samples: Float32Array, { at, tones, gain = 1, pitch = 1, click = 0 }: Hit, seed = 0x2f6e2b1): void => {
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
  if (!click) return
  let noise = seed
  let last = 0
  const span = Math.round(RATE * 0.006)
  for (let index = 0; index < span && start + index < samples.length; index += 1) {
    noise = (noise * 1664525 + 1013904223) >>> 0
    const white = noise / 2147483648 - 1
    last += (white - last) * 0.45
    samples[start + index] = (samples[start + index] as number) + last * click * gain * 0.4 * (1 - index / span) ** 2
  }
}

/** A drum: a deep tone that drops in pitch as it dies away. The squashing adds overtones a phone's speaker can play. */
const drum = (samples: Float32Array, at: number, pitch: number, decay: number, gain: number, drop = 1.9): void => {
  const start = Math.round(at * RATE)
  let phase = 0
  for (let index = 0; start + index < samples.length; index += 1) {
    const time = index / RATE
    const loudness = Math.exp(-time / decay)
    if (loudness < 0.0002) return
    phase += (2 * Math.PI * pitch * (1 + (drop - 1) * Math.exp(-time / 0.028))) / RATE
    const body = Math.sin(phase) + 0.42 * Math.sin(phase * 1.5 + 0.4) * Math.exp(-time / (decay * 0.45))
    samples[start + index] = (samples[start + index] as number) + Math.tanh(body * 1.7) * loudness * gain * 0.55 * Math.min(1, index / 60)
  }
}

/** A burst of noise, for the crack of wood on wood. It is what a small speaker can play of a heavy slam. */
const crack = (samples: Float32Array, at: number, decay: number, gain: number, dullness: number, seed = 0x6d2b79f): void => {
  const start = Math.round(at * RATE)
  let noise = seed
  let low = 0
  let lower = 0
  for (let index = 0; start + index < samples.length; index += 1) {
    const loudness = Math.exp(-index / (decay * RATE))
    if (loudness < 0.0005) return
    noise = (noise * 1664525 + 1013904223) >>> 0
    low += (noise / 2147483648 - 1 - low) * dullness
    lower += (low - lower) * 0.05
    samples[start + index] = (samples[start + index] as number) + (low - lower) * loudness * gain * Math.min(1, index / 12)
  }
}

interface Horn {
  at: number
  length: number
  pitch: number
  gain: number
  /** How brassy it gets at its loudest. Low values sound like a soft horn far away. */
  bright?: number
  attack?: number
  release?: number
}

/** A brass note. One wave bends another, and bends it more as the note gets louder, which is what brass does. */
const horn = (samples: Float32Array, { at, length, pitch, gain, bright = 3.2, attack = 0.045, release = 0.16 }: Horn): void => {
  const start = Math.round(at * RATE)
  const end = Math.min(samples.length - start, Math.round((length + release * 6) * RATE))
  // Two players are never perfectly in tune.
  for (const [detune, side] of [[0.9985, 0.55], [1.0017, 0.45]] as const) {
    let phase = side * 3
    for (let index = 0; index < end; index += 1) {
      const time = index / RATE
      const rise = 1 - Math.exp(-time / attack)
      const hold = 0.78 + 0.22 * Math.exp(-time / 0.18)
      const fall = time > length ? Math.exp(-(time - length) / release) : 1
      const loudness = rise * hold * fall
      const sway = 1 + 0.0028 * Math.sin(2 * Math.PI * 5.1 * time) * Math.min(1, time / 0.5)
      phase += (2 * Math.PI * pitch * detune * sway) / RATE
      samples[start + index] =
        (samples[start + index] as number) + Math.sin(phase + bright * loudness * Math.sin(phase + 0.3)) * loudness * gain * side * 0.4
    }
  }
}

/** Takes out anything too slow to hear, which would only use up loudness. */
const steady = (samples: Float32Array): void => {
  let before = 0
  let out = 0
  for (let index = 0; index < samples.length; index += 1) {
    const now = samples[index] as number
    out = now - before + out * 0.9955
    before = now
    samples[index] = out
  }
}

/** The echo of a room, from a few delays that feed back into themselves. */
const room = (samples: Float32Array, wet: number, tail: number): void => {
  const dry = samples.slice()
  for (const [delay, share] of [[1557, 0.27], [1617, 0.25], [1911, 0.25], [2203, 0.23]] as const) {
    const feedback = 10 ** ((-3 * delay) / (RATE * tail))
    const line = new Float32Array(delay)
    let dull = 0
    for (let index = 0; index < samples.length; index += 1) {
      const place = index % delay
      const out = line[place] as number
      // Walls take the high tones first.
      dull += (out - dull) * 0.42
      line[place] = (dry[index] as number) + dull * feedback
      samples[index] = (samples[index] as number) + out * share * wet
    }
  }
}

const NOTE = { C2: 65.41, G2: 98, A2: 110, C3: 130.81, Eb3: 155.56, G3: 196, Ab3: 207.65, C4: 261.63, D4: 293.66, Eb4: 311.13, E4: 329.63, G4: 392, C5: 523.25, E5: 659.26, G5: 783.99, C6: 1046.5, E6: 1318.5, G6: 1568 }

const compose: Record<Composed, () => Float32Array<ArrayBuffer>> = {
  // The mating piece slams down. The king rocks, falls on its side and rattles to a stop.
  mate: () => {
    const samples = new Float32Array(Math.ceil(1.5 * RATE))
    drum(samples, 0, 92, 0.13, 0.75, 2.6)
    crack(samples, 0, 0.03, 1.5, 0.5)
    crack(samples, 0, 0.11, 0.5, 0.16)
    strike(samples, { at: 0, tones: WOOD, pitch: 0.86, gain: 1.7, click: 1.2 })
    strike(samples, { at: 0.014, tones: WOOD, pitch: 1.36, gain: 1.1, click: 0.8 })
    // The king rocks once before it goes over.
    strike(samples, { at: 0.27, tones: WOOD, pitch: 1.62, gain: 0.34, click: 0.4 }, 0x51ab3)
    for (const [index, [at, gain]] of ([[0.46, 1.5], [0.548, 0.8], [0.61, 0.55], [0.655, 0.38], [0.69, 0.26], [0.718, 0.17], [0.74, 0.1]] as const).entries()) {
      strike(samples, { at, tones: WOOD, pitch: 1.16 + index * 0.06, gain, click: gain * 0.9 }, 0x1f3 * (index + 3))
    }
    crack(samples, 0.46, 0.022, 0.7, 0.6, 0x1b873)
    drum(samples, 0.46, 120, 0.06, 0.35, 1.8)
    room(samples, 0.34, 0.75)
    return samples
  },
  // Three short notes and a long one, over drums, with small bells on top.
  win: () => {
    const samples = new Float32Array(Math.ceil(3.1 * RATE))
    for (const [at, gain] of [[0, 0.4], [0.17, 0.3], [0.34, 0.36], [0.51, 0.7]] as const) drum(samples, at, NOTE.G2, at > 0.5 ? 0.3 : 0.11, gain, 1.5)
    for (const [at, pitch] of [[0, NOTE.G4], [0.17, NOTE.C5], [0.34, NOTE.E5]] as const) {
      horn(samples, { at, length: 0.11, pitch, gain: 0.62, bright: 3.4, attack: 0.018, release: 0.05 })
      horn(samples, { at, length: 0.11, pitch: pitch / 2, gain: 0.34, bright: 2.6, attack: 0.02, release: 0.05 })
    }
    for (const [pitch, gain] of [[NOTE.C3, 0.42], [NOTE.G3, 0.36], [NOTE.E4, 0.36], [NOTE.C5, 0.42], [NOTE.G5, 0.5]] as const) {
      horn(samples, { at: 0.51, length: 0.78, pitch, gain, bright: 3.1, attack: 0.03, release: 0.2 })
    }
    for (const [at, pitch, gain] of [[0.53, NOTE.C6, 0.34], [0.62, NOTE.E6, 0.3], [0.71, NOTE.G6, 0.3], [0.8, NOTE.C6 * 2, 0.24]] as const) {
      strike(samples, { at, tones: bell(pitch, 0.42), gain })
    }
    steady(samples)
    room(samples, 0.5, 1.5)
    return samples
  },
  // Two falling notes and a low, soft chord.
  lose: () => {
    const samples = new Float32Array(Math.ceil(3.2 * RATE))
    drum(samples, 0, NOTE.G2, 0.34, 0.4, 1.35)
    for (const [at, length, pitch, gain] of [[0, 0.3, NOTE.G4, 0.5], [0.36, 0.3, NOTE.Eb4, 0.5], [0.72, 1.05, NOTE.C4, 0.56]] as const) {
      horn(samples, { at, length, pitch, gain: gain * 1.3, bright: 2.3, attack: 0.05, release: 0.2 })
      horn(samples, { at, length, pitch: pitch / 2, gain: gain * 0.5, bright: 2, attack: 0.06, release: 0.22 })
    }
    drum(samples, 0.72, NOTE.C2 * 1.18, 0.42, 0.5, 1.35)
    for (const [pitch, gain] of [[NOTE.C3, 0.3], [NOTE.Ab3 / 2, 0.16], [NOTE.Eb3, 0.28], [NOTE.G3, 0.26]] as const) {
      horn(samples, { at: 0.72, length: 1.0, pitch, gain, bright: 1.5, attack: 0.12, release: 0.32 })
    }
    steady(samples)
    room(samples, 0.55, 1.6)
    return samples
  },
}

export const renderSound = (name: SoundName): Float32Array<ArrayBuffer> => {
  let samples: Float32Array<ArrayBuffer>
  if (name === 'mate' || name === 'win' || name === 'lose') samples = compose[name]()
  else {
    const hits = RECIPES[name]
    const length = Math.max(...hits.map((hit) => hit.at + 7 * Math.max(...hit.tones.map((tone) => tone.decay)) + 0.02))
    samples = new Float32Array(Math.ceil(length * RATE))
    for (const hit of hits) strike(samples, hit)
  }
  // The same loudness for all of them, and an end that fades to nothing instead of stopping.
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  const scale = peak ? 0.8 / peak : 0
  const fade = Math.min(samples.length, Math.round(RATE * 0.12))
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = (samples[index] as number) * scale * Math.min(1, (samples.length - 1 - index) / fade)
  }
  return samples
}
