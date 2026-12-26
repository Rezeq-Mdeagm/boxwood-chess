import type { Game } from './game.ts'
import { parseUci } from './game.ts'
import type { PlayedMove } from './types.ts'

export type TypedMoveResult = { ok: true; move: PlayedMove } | { ok: false; message: string }

const tidy = (text: string): string =>
  text
    .trim()
    .replace(/0/g, 'O')
    .replace(/[+#!?=\s]/g, '')
    .replace(/^o(-?o)(-?o)?$/i, (match) => match.toUpperCase())
    .replace(/^OO$/, 'O-O')
    .replace(/^OOO$/, 'O-O-O')

/**
 * Reads a move the way people type it: Nf3, nf3, e4, exd5, ed5, O-O, 0-0, e8=Q, e8q or e2e4.
 * Matches against the legal moves, so chess.js still decides what is allowed.
 */
export const readTypedMove = (game: Game, text: string): TypedMoveResult => {
  const typed = tidy(text)
  if (!typed) return { ok: false, message: 'Type a move, such as Nf3 or e4.' }
  const legal = game.legalMoves()

  const uci = parseUci(typed)
  if (uci) {
    const matches = legal.filter((move) => move.from === uci.from && move.to === uci.to)
    const exact = matches.find((move) => (move.promotion ?? '') === (uci.promotion ?? ''))
    if (exact) return { ok: true, move: exact }
    if (matches.length) return { ok: false, message: `Add the piece to promote to, such as ${typed}q.` }
  }

  // Try the most exact reading first. A capital B is always a bishop, and a small b may be either.
  const loose = (value: string) => tidy(value).replace(/x/gi, '')
  const readings: ((san: string) => boolean)[] = [
    (san) => tidy(san) === typed,
    (san) => loose(san) === loose(typed),
    (san) => loose(san).toLowerCase() === loose(typed).toLowerCase(),
  ]
  for (const matches of readings) {
    const found = legal.filter((move) => matches(move.san))
    if (found.length === 1 && found[0]) return { ok: true, move: found[0] }
    if (found.length > 1) {
      return { ok: false, message: `That could be ${found.map((move) => move.san).join(' or ')}.` }
    }
  }

  const piece = /^[NBRQK]/i.exec(typed)?.[0]?.toUpperCase()
  const target = /([a-h][1-8])/i.exec(typed.slice(-3))?.[1]?.toLowerCase()
  if (target) {
    const near = legal.filter((move) => move.to === target && (!piece || move.piece === piece.toLowerCase()))
    if (near.length > 1 && piece && near.every((move) => move.piece === near[0]?.piece) && !near[0]?.promotion) {
      return { ok: false, message: `More than one piece can go there. Try ${near.map((move) => move.san).join(' or ')}.` }
    }
    if (near.some((move) => move.promotion)) {
      return { ok: false, message: `Add the piece to promote to, such as ${target}=Q.` }
    }
  }
  return { ok: false, message: `${text.trim()} isn't a legal move here.` }
}
