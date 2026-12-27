import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PIECE_NAMES, PuzzleRun } from '../../src/core/index.ts'
import { PACK } from '../../src/puzzles/library.ts'
import type { MoveInput, Puzzle } from '../../src/core/index.ts'
import { tapMove } from './helpers.ts'

type Row = [string, string, string, number, number[]]
const folder = `public/puzzle-files/${PACK}`
const index = JSON.parse(readFileSync(`${folder}/index.json`, 'utf8')) as { themes: string[]; files: { file: string }[] }
export const library = new Map<string, Puzzle>()
for (const name of [...index.files.map((file) => file.file), 'daily.json']) {
  for (const [id, fen, moves, rating, themes] of JSON.parse(readFileSync(`${folder}/${name}`, 'utf8')) as Row[]) {
    library.set(id, { id, fen, moves: moves.split(' '), rating, themes: themes.map((theme) => index.themes[theme] as string) })
  }
}

export const current = async (page: Page, not?: string): Promise<Puzzle> => {
  const main = page.locator('main.puzzle')
  if (not) await expect(main).not.toHaveAttribute('data-puzzle', not)
  await expect(main).toHaveAttribute('data-phase', 'play')
  return library.get((await main.getAttribute('data-puzzle')) as string) as Puzzle
}

export const play = async (page: Page, move: MoveInput) => {
  await tapMove(page, move.from, move.to)
  if (move.promotion) {
    await page.getByRole('dialog', { name: /Promote/ }).getByRole('button', { name: PIECE_NAMES[move.promotion] }).click()
  }
}

export const solve = async (page: Page, puzzle: Puzzle) => {
  const run = new PuzzleRun(puzzle)
  while (!run.solved) {
    await expect(page.locator('main.puzzle')).toHaveAttribute('data-phase', /play|retry/)
    const move = run.expected as MoveInput
    await play(page, move)
    run.attempt(move)
    run.reply()
    // The piece slides before the puzzle takes the move, so give it that moment.
    await page.waitForTimeout(150)
  }
}

export const wrongMove = (puzzle: Puzzle): MoveInput => {
  const run = new PuzzleRun(puzzle)
  const listed = puzzle.moves[1]
  return run.game.legalMoves().find((move) => move.uci !== listed && !move.mate && !move.promotion) as MoveInput
}
