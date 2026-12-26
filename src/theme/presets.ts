import { PIECE_SETS } from '../pieces/sets.ts'
import { BACKGROUNDS, BOARDS, HIGHLIGHTS } from './boards.ts'
import { DEFAULT_THEME, boardFields } from './theme.ts'
import type { Theme } from './theme.ts'
import { findProblems } from './visibility.ts'

export interface NamedTheme {
  id: string
  name: string
  theme: Theme
}

const make = (name: string, board: string, changes: Partial<Theme>): NamedTheme => ({
  id: name.toLowerCase().replace(/\s+/g, '-'),
  name,
  theme: { ...DEFAULT_THEME, ...boardFields(board), ...changes },
})

export const PRESETS: readonly NamedTheme[] = [
  make('Study', 'walnut', {}),
  make('Tournament hall', 'club-green', { set: 'tournament', background: 'moss', coordinates: 'outside', frame: 'wide' }),
  make('Sculpture garden', 'marble', { set: 'marble', background: 'graphite', highlight: '#4FA3D9', frame: 'none' }),
  make('Foundry', 'slate', { set: 'metal', background: 'harbor', highlight: '#E8795A' }),
  make('Greenhouse', 'club-green', { set: 'glass', background: 'baize', highlight: '#3FC1A0', texture: 'none' }),
  make('Late arcade', 'midnight', { set: 'neon', background: 'heather', highlight: '#A078E0', frame: 'none' }),
  make('Cartridge', 'plum', { set: 'pixel', background: 'heather', highlight: '#E3B341', frame: 'wide' }),
  make('Paper cut', 'arctic', { set: 'minimal', background: 'harbor', highlight: '#E8795A', frame: 'none' }),
]

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)] as T

/** A random mix that always passes the visibility check. */
export const surpriseTheme = (random: () => number = Math.random): Theme => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const set = pick(PIECE_SETS, random)
    const board = pick(BOARDS, random)
    // Neon is made for dark boards. It works on others, but a surprise should look its best.
    if (set.id === 'neon' && board.id !== 'midnight' && random() < 0.8) continue
    const theme: Theme = {
      ...DEFAULT_THEME,
      ...boardFields(board.id),
      set: set.id,
      background: pick(BACKGROUNDS, random).id,
      highlight: pick(HIGHLIGHTS, random).color,
      frame: pick(['none', 'thin', 'wide'] as const, random),
      coordinates: pick(['inside', 'outside'] as const, random),
      texture: random() < 0.7 ? board.texture : pick(['none', 'grain', 'veins', 'linen'] as const, random),
    }
    if (!findProblems(theme).length) return theme
  }
  return DEFAULT_THEME
}
