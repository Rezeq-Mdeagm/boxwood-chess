import { describe, expect, it } from 'vitest'
import { RATE, SOUNDS, renderSound } from '../../src/sound/synth.ts'

describe('sounds', () => {
  it.each(SOUNDS)('%s starts at once, is loud enough and fades out completely', (name) => {
    const samples = renderSound(name)
    let peak = 0
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
    expect(peak).toBeCloseTo(0.8, 3)
    // Something can be heard within the first hundredth of a second, and nothing is cut off at the end.
    expect(samples.slice(0, RATE / 100).some((sample) => Math.abs(sample) > 0.1)).toBe(true)
    expect(samples.slice(-200).every((sample) => Math.abs(sample) < 0.002)).toBe(true)
    expect(samples.length / RATE).toBeLessThan(4)
  })

  it('are all different', () => {
    const shapes = SOUNDS.map((name) => Array.from(renderSound(name).slice(0, 4000), (sample) => sample.toFixed(3)).join())
    expect(new Set(shapes).size).toBe(SOUNDS.length)
  })
})
