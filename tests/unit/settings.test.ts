import { expect, test } from 'vitest'
import { DEFAULT_SETTINGS, cleanSettings, seatOf, seated } from '../../src/state/settings.ts'
import type { Seat } from '../../src/state/settings.ts'

test('damaged and older settings never break the app', () => {
  expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS)
  expect(cleanSettings('no')).toEqual(DEFAULT_SETTINGS)
  const read = cleanSettings({ look: 'purple', level: 99, volume: -3, side: 'black', name: 7, extra: true })
  expect(read).toEqual({ ...DEFAULT_SETTINGS, level: 8, volume: 0, side: 'black' })
})

test('how two players sit is kept, and read back the same', () => {
  for (const seat of ['side', 'across', 'pass'] satisfies Seat[]) expect(seatOf(cleanSettings({ ...DEFAULT_SETTINGS, ...seated(seat) }))).toBe(seat)
  // Someone whose board has always turned after each move keeps it that way.
  expect(seatOf(cleanSettings({ turnBoard: true }))).toBe('pass')
  expect(seatOf(DEFAULT_SETTINGS)).toBe('side')
})
