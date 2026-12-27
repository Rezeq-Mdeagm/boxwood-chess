import { create } from 'zustand'
import { LABEL_LIMITS, chanceLost } from '../core/index.ts'
import type { Color } from '../core/index.ts'
import type { SavedGame } from '../state/archive.ts'
import { readJson, writeJson } from '../state/storage.ts'

/** A move in one of your reviewed games that gave something away. */
export interface OwnMistake {
  game: string
  /** The half-move that was the mistake, counting from 1. */
  ply: number
  lost: number
}

const KEY = 'boxwood.fixed'
const KEEP = 2000

const nameOf = ({ game, ply }: Pick<OwnMistake, 'game' | 'ply'>) => `${game}:${ply}`

const clean = (saved: unknown): string[] => (Array.isArray(saved) ? saved.filter((entry): entry is string => typeof entry === 'string').slice(-KEEP) : [])

/** The mistakes that have been put right, as "game:ply". */
export const useFixed = create<{ fixed: string[] }>(() => ({ fixed: clean(readJson(KEY)) }))

/** Adds mistakes that were put right, here or on another device. */
export const addFixed = (names: unknown): void => {
  const fixed = [...new Set([...useFixed.getState().fixed, ...clean(names)])].slice(-KEEP)
  useFixed.setState({ fixed })
  writeJson(KEY, fixed)
}

export const markFixed = (game: string, ply: number): void => addFixed([nameOf({ game, ply })])

/** Every mistake and blunder you made in games that have been reviewed, newest game first. */
export const ownMistakes = (games: readonly SavedGame[]): OwnMistake[] =>
  games.flatMap((game) => {
    const { human, review } = game
    if (!human || review?.length !== game.ply + 1) return []
    const first: Color = /\[FEN "\S+ b /.test(game.pgn) ? 'b' : 'w'
    return Array.from({ length: game.ply }, (_, index) => index).flatMap((index) => {
      const mover: Color = index % 2 === (first === 'w' ? 0 : 1) ? 'w' : 'b'
      const [before, after] = [review[index], review[index + 1]]
      if (mover !== human || !before?.best || !after) return []
      const lost = chanceLost(before.score, after.score, mover)
      return lost >= LABEL_LIMITS.mistake ? [{ game: game.id, ply: index + 1, lost }] : []
    })
  })

/** Those that haven't been put right yet. */
export const openMistakes = (games: readonly SavedGame[]): OwnMistake[] => {
  const done = new Set(useFixed.getState().fixed)
  return ownMistakes(games).filter((mistake) => !done.has(nameOf(mistake)))
}
