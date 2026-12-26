import { describe, expect, it } from 'vitest'
import { Game, boardFromFen } from '../../src/core/index.ts'
import { trackAll, trackNext } from '../../src/board/track-pieces.ts'
import { PIECE_SETS, drawnSvg } from '../../src/pieces/sets.ts'
import { PIECE_CODES } from '../../src/pieces/types.ts'
import { BOARDS } from '../../src/theme/boards.ts'
import { contrast, difference, mix, readableOn, toOklab, fromOklab } from '../../src/theme/color.ts'
import { PRESETS, surpriseTheme } from '../../src/theme/presets.ts'
import { themeFromCode, themeToCode } from '../../src/theme/share.ts'
import { DEFAULT_THEME, boardFields, boardVars, cleanTheme, themePaint } from '../../src/theme/theme.ts'
import type { Theme } from '../../src/theme/theme.ts'
import { findProblems, fixTheme } from '../../src/theme/visibility.ts'

const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}

describe('colors', () => {
  it('measures contrast the WCAG way', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
    expect(difference('#123456', '#123456')).toBe(0)
  })

  it('converts to OKLab and back without drifting', () => {
    for (const color of ['#e3bd84', '#4a2c1c', '#ffffff', '#000000', '#bfe3f2']) expect(fromOklab(toOklab(color))).toBe(color)
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff')
  })

  it('always finds readable text for a background', () => {
    const random = seeded(4)
    for (let index = 0; index < 300; index += 1) {
      const background = `#${Math.floor(random() * 16777216).toString(16).padStart(6, '0')}`
      const wanted = `#${Math.floor(random() * 16777216).toString(16).padStart(6, '0')}`
      expect(contrast(background, readableOn(background, wanted))).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('themes', () => {
  it('has the ten boards, eight sets and eight ready-made themes from the brief', () => {
    expect(BOARDS.map((board) => [board.name, board.light, board.dark])).toEqual([
      ['Walnut', '#EAD7B7', '#A9784F'],
      ['Club green', '#EDEFD8', '#6B8E5A'],
      ['Slate', '#D9DEE4', '#73849A'],
      ['Arctic', '#EEF4F7', '#8FB3C9'],
      ['Marble', '#F2F0EB', '#9A9C9E'],
      ['Sandstone', '#F1E3C6', '#CDA070'],
      ['Rosewood', '#E9CDB4', '#A4614F'],
      ['Plum', '#E9E3F0', '#8A78AE'],
      ['Midnight', '#7F8BA8', '#36415C'],
      ['High contrast', '#FFFFFF', '#7A7A7A'],
    ])
    expect(PIECE_SETS.map((set) => set.id).sort()).toEqual(['glass', 'marble', 'metal', 'minimal', 'neon', 'pixel', 'tournament', 'wood'])
    expect(PRESETS).toHaveLength(8)
    expect(DEFAULT_THEME).toMatchObject({ set: 'wood', board: 'walnut' })
  })

  it('keeps every set visible on every board', () => {
    for (const set of PIECE_SETS) {
      for (const board of BOARDS) {
        const theme: Theme = { ...DEFAULT_THEME, ...boardFields(board.id), set: set.id }
        expect(findProblems(theme), `${set.name} on ${board.name}`).toEqual([])
      }
    }
    for (const preset of PRESETS) expect(findProblems(preset.theme), preset.name).toEqual([])
  })

  it('outlines the black pieces in the pale color on Midnight only', () => {
    const outline = (board: string) => themePaint({ ...DEFAULT_THEME, ...boardFields(board) }).b.outline
    expect(outline('midnight')).toBe('#C9D2E6')
    for (const board of BOARDS.filter((entry) => entry.id !== 'midnight')) expect(outline(board.id)).not.toBe('#C9D2E6')
  })

  it('writes board coordinates and home screen text with enough contrast', () => {
    for (const board of BOARDS) {
      const vars = boardVars({ ...DEFAULT_THEME, ...boardFields(board.id) }, null)
      expect(contrast(board.light, vars['--coord-on-light'] as string)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(board.dark, vars['--coord-on-dark'] as string)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(board.dark, vars['--ink-on-dark'] as string)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('notices pieces that are hard to see, and one tap fixes them', () => {
    const hidden: Theme = { ...DEFAULT_THEME, set: 'tournament', whiteFill: '#EAD7B7', whiteOutline: '#E5D0AE' }
    expect(findProblems(hidden).map((problem) => problem.message)).toContain("White's pieces are hard to see on the light squares.")
    expect(findProblems(fixTheme(hidden))).toEqual([])
    const alike: Theme = { ...DEFAULT_THEME, whiteFill: '#555555', blackFill: '#505050' }
    expect(findProblems(alike).some((problem) => problem.kind === 'sides')).toBe(true)
    expect(findProblems(fixTheme(alike))).toEqual([])
  })

  it('fixes any mix of colors a player can pick', () => {
    const random = seeded(21)
    const color = () => `#${Math.floor(random() * 16777216).toString(16).padStart(6, '0')}`
    for (let index = 0; index < 400; index += 1) {
      const theme: Theme = {
        ...DEFAULT_THEME,
        set: PIECE_SETS[index % PIECE_SETS.length]!.id,
        light: color(),
        dark: color(),
        whiteFill: random() < 0.7 ? color() : null,
        blackFill: random() < 0.7 ? color() : null,
        whiteOutline: random() < 0.5 ? color() : null,
        blackOutline: random() < 0.5 ? color() : null,
      }
      expect(findProblems(fixTheme(theme)), JSON.stringify(theme)).toEqual([])
    }
  })

  it('never surprises anyone with pieces they cannot see', () => {
    const random = seeded(8)
    for (let index = 0; index < 200; index += 1) expect(findProblems(surpriseTheme(random))).toEqual([])
  })

  it('shares a theme in a link and ignores anything harmful in one', () => {
    const theme: Theme = { ...DEFAULT_THEME, ...boardFields('plum'), set: 'pixel', whiteFill: '#ABCDEF', pieceSize: 88 }
    expect(themeFromCode(themeToCode('Été ♞', theme))).toEqual({ name: 'Été ♞', theme })
    expect(themeFromCode('not a code')).toBeNull()
    const bad = btoa(JSON.stringify({ n: 5, light: 'url(evil)', set: '../../x', pieceSize: 9e9, board: 'nope', frame: 'giant' }))
    expect(themeFromCode(bad)).toEqual({ name: 'Shared theme', theme: { ...DEFAULT_THEME, pieceSize: 100 } })
    expect(cleanTheme(null)).toEqual(DEFAULT_THEME)
  })

  it('draws all twelve pieces of every drawn set', () => {
    for (const set of PIECE_SETS.filter((entry) => entry.kind === 'drawn')) {
      for (const code of PIECE_CODES) {
        const svg = drawnSvg(set.id, code, set.paint[code[0] as 'w' | 'b'])
        expect(svg.length).toBeGreaterThan(300)
        expect(svg).not.toMatch(/NaN|undefined/)
      }
    }
  })
})

describe('pieces keep their identity as they move', () => {
  const place = (pieces: readonly { id: number; square: string; leaving: boolean }[]) =>
    new Map(pieces.filter((piece) => !piece.leaving).map((piece) => [piece.square, piece.id]))

  it('follows moves, captures, castling, en passant and promotion through random games', () => {
    const random = seeded(77)
    for (let round = 0; round < 12; round += 1) {
      const game = new Game()
      let pieces = trackAll(game.board())
      while (game.ply < 120 && !game.outcome()) {
        const before = place(pieces)
        const moves = game.legalMoves()
        const move = moves[Math.floor(random() * moves.length)]!
        game.play(move)
        pieces = trackNext(pieces, game.board())
        const after = place(pieces)
        expect(after.size).toBe(game.board().size)
        expect(after.get(move.to), move.san).toBe(before.get(move.from))
        expect(pieces.filter((piece) => piece.leaving)).toHaveLength(move.captured ? 1 : 0)
        expect(new Set(pieces.map((piece) => piece.id)).size).toBe(pieces.length)
      }
    }
  })

  it('puts a piece back when a move is refused', () => {
    const start = boardFromFen(new Game().fen)
    const game = new Game()
    const first = trackAll(start)
    game.play('e4')
    const moved = trackNext(first, game.board())
    const back = trackNext(moved, start)
    expect(place(back)).toEqual(place(first))
  })
})
