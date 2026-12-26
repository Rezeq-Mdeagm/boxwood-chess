import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Game, findOpening, openingDepth } from '../../src/core/index.ts'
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
