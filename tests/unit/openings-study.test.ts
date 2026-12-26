import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Game, bookMoves, findOpening, openingDepth } from '../../src/core/index.ts'
import type { OpeningBook } from '../../src/core/index.ts'
import { OPENINGS } from '../../src/learn/openings.ts'

const book = JSON.parse(readFileSync('public/openings.json', 'utf8')) as OpeningBook

describe('the openings to study', () => {
  it('have their own ids', () => {
    expect(new Set(OPENINGS.map((study) => study.id)).size).toBe(OPENINGS.length)
    expect(OPENINGS.length).toBeGreaterThan(20)
  })

  for (const study of OPENINGS) {
    it(`${study.name}: every line is legal and ends in a named position of the list`, () => {
      const names = new Set<string>()
      for (const line of study.lines) {
        const game = new Game()
        for (const san of line.moves.split(' ')) expect(game.play(san), `${line.id}: ${san}`).not.toBeNull()
        expect(openingDepth(book, game), line.id).toBe(game.ply)
        const { name } = findOpening(book, game)!
        expect(study.family.some((family) => name.startsWith(family)), `${line.id} is ${name}`).toBe(true)
        names.add(name)
        // The side that is learning has something to play.
        expect(game.moves.filter((move) => move.color === study.side).length).toBeGreaterThanOrEqual(3)
      }
      // The small board shows the start of the first line.
      expect(study.show).toBeLessThanOrEqual((study.lines[0]?.moves.split(' ').length ?? 0))
    })
  }
})

describe('openings on the analysis board', () => {
  it('are named, with the busiest first', () => {
    const first = bookMoves(book, new Game())
    expect(first.slice(0, 2).map(({ san, name }) => `${san} ${name}`)).toEqual(["e4 King's Pawn Game", "d4 Queen's Pawn Game"])
    const game = new Game()
    game.play('e4')
    const answers = bookMoves(book, game)
    expect(answers.slice(0, 6).map((move) => move.name)).toEqual(expect.arrayContaining(['Sicilian Defense', 'French Defense', 'Caro-Kann Defense']))
    // Far from any opening there is nothing to name.
    expect(bookMoves(book, new Game('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'))).toEqual([])
  })
})
