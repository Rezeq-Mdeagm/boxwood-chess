export type Texture = 'none' | 'grain' | 'veins' | 'linen'

export interface BoardStyle {
  id: string
  name: string
  light: string
  dark: string
  texture: Texture
  /** Outline for the black pieces, on boards dark enough to swallow them. */
  blackOutline?: string
}

export const BOARDS: readonly BoardStyle[] = [
  { id: 'walnut', name: 'Walnut', light: '#EAD7B7', dark: '#A9784F', texture: 'grain' },
  { id: 'club-green', name: 'Club green', light: '#EDEFD8', dark: '#6B8E5A', texture: 'none' },
  { id: 'slate', name: 'Slate', light: '#D9DEE4', dark: '#73849A', texture: 'none' },
  { id: 'arctic', name: 'Arctic', light: '#EEF4F7', dark: '#8FB3C9', texture: 'none' },
  { id: 'marble', name: 'Marble', light: '#F2F0EB', dark: '#9A9C9E', texture: 'veins' },
  { id: 'sandstone', name: 'Sandstone', light: '#F1E3C6', dark: '#CDA070', texture: 'none' },
  { id: 'rosewood', name: 'Rosewood', light: '#E9CDB4', dark: '#A4614F', texture: 'grain' },
  { id: 'plum', name: 'Plum', light: '#E9E3F0', dark: '#8A78AE', texture: 'none' },
  { id: 'midnight', name: 'Midnight', light: '#7F8BA8', dark: '#36415C', texture: 'none', blackOutline: '#C9D2E6' },
  { id: 'high-contrast', name: 'High contrast', light: '#FFFFFF', dark: '#7A7A7A', texture: 'none' },
]

export const TEXTURES: readonly { id: Texture; name: string }[] = [
  { id: 'none', name: 'Plain' },
  { id: 'grain', name: 'Wood grain' },
  { id: 'veins', name: 'Marble veins' },
  { id: 'linen', name: 'Linen' },
]

/** Room colors behind the board. Each one is a hue that light and dark modes both build from. */
export interface Background {
  id: string
  name: string
  hue: number
  chroma: number
}

export const BACKGROUNDS: readonly Background[] = [
  { id: 'baize', name: 'Baize', hue: 163, chroma: 0.032 },
  { id: 'harbor', name: 'Harbor', hue: 235, chroma: 0.034 },
  { id: 'umber', name: 'Umber', hue: 58, chroma: 0.03 },
  { id: 'heather', name: 'Heather', hue: 312, chroma: 0.034 },
  { id: 'moss', name: 'Moss', hue: 118, chroma: 0.036 },
  { id: 'graphite', name: 'Graphite', hue: 260, chroma: 0.004 },
]

export const HIGHLIGHTS: readonly { id: string; name: string; color: string }[] = [
  { id: 'brass', name: 'Brass', color: '#E3B341' },
  { id: 'fern', name: 'Fern', color: '#6FB35C' },
  { id: 'sky', name: 'Sky', color: '#4FA3D9' },
  { id: 'coral', name: 'Coral', color: '#E8795A' },
  { id: 'violet', name: 'Violet', color: '#A078E0' },
  { id: 'mint', name: 'Mint', color: '#3FC1A0' },
]
