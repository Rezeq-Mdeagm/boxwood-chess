import { Game } from './game.ts'
import { PIECE_VALUES } from './material.ts'
import { PIECE_NAMES, colorName, opposite } from './types.ts'
import type { Color, PieceType, PlayedMove, Square } from './types.ts'

// Says in words what a move does. Everything here is read off the board with chess.js.
// If nothing certain can be said, it says less instead of guessing.

export interface Spot {
  square: Square
  type: PieceType
}

export interface MoveFacts {
  /** The piece that was taken had nothing to protect it. */
  free: boolean
  /** Takes on the square where the other side just took something. */
  recapture: boolean
  /** How many legal moves there were to choose from. */
  choices: number
  wasInCheck: boolean
  /** A piece the other side can now win, and how many pawns that is worth after what this move took. */
  offered: (Spot & { net: number }) | null
  /** Two or more pieces the moved piece attacks that are worth more than it, or unprotected. Kings count. */
  fork: Spot[] | null
  /** A piece that can't move, or shouldn't, because of what stands behind it. */
  pin: { front: Spot; behind: Spot } | null
  /** A valuable piece that has to move and give up what stands behind it. */
  skewer: { front: Spot; behind: Spot } | null
  /** A line another piece attacks along now that this one has moved out of the way. */
  opened: { by: Spot; target: Spot } | null
  doubleCheck: boolean
}

const worth = (type: PieceType): number => (type === 'k' ? 100 : PIECE_VALUES[type])

const FILES = 'abcdefgh'
const at = (file: number, rank: number): Square | null =>
  file >= 0 && file < 8 && rank >= 0 && rank < 8 ? (`${FILES[file]}${rank + 1}` as Square) : null
const place = (square: Square): [number, number] => [FILES.indexOf(square[0] as string), Number(square[1]) - 1]

const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const SLANTED = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const
const linesOf = (type: PieceType): readonly (readonly [number, number])[] =>
  type === 'r' ? STRAIGHT : type === 'b' ? SLANTED : type === 'q' ? [...STRAIGHT, ...SLANTED] : []

const around = (square: Square): Square[] => {
  const [file, rank] = place(square)
  return [...STRAIGHT, ...SLANTED].flatMap(([x, y]) => at(file + x, rank + y) ?? [])
}

/** The first two pieces along each line a bishop, rook or queen looks down. */
const looksDown = (game: Game, from: Square, type: PieceType) =>
  linesOf(type).map(([x, y]) => {
    let [file, rank] = place(from)
    const met: (Spot & { color: Color })[] = []
    const passed: Square[] = []
    while (met.length < 2) {
      file += x
      rank += y
      const square = at(file, rank)
      if (!square) break
      passed.push(square)
      const piece = game.pieceAt(square)
      if (piece) met.push({ square, type: piece.type, color: piece.color })
    }
    return { met, passed }
  })

/** What the side to move wins by taking on a square, in pawns, when both sides keep taking back with their cheapest piece. */
const exchange = (game: Game, square: Square): number => {
  const target = game.pieceAt(square)
  if (!target || target.color === game.turn) return 0
  const takers = game
    .attackers(square, game.turn)
    .map((from) => ({ from, value: worth(game.pieceAt(from)?.type ?? 'k') }))
    .sort((a, b) => a.value - b.value)
  for (const { from } of takers) {
    const move = game.legalMoves(from).find((entry) => entry.to === square)
    if (!move) continue
    const next = game.branch()
    next.play(move)
    return Math.max(0, worth(target.type) - exchange(next, square))
  }
  return 0
}

/** The most the side to move can win by taking something, and where. */
export const bestCapture = (game: Game): (Spot & { gain: number }) | null => {
  let best: (Spot & { gain: number }) | null = null
  for (const [square, piece] of game.board()) {
    if (piece.color === game.turn || piece.type === 'k' || !game.attackers(square, game.turn).length) continue
    const gain = exchange(game, square)
    if (gain > (best?.gain ?? 0)) best = { square, type: piece.type, gain }
  }
  return best
}

/** What a piece attacks that is worth more than it, or that nothing protects. The most valuable comes first. */
const targetsFrom = (after: Game, from: Square, mover: Color): Spot[] => {
  const mine = after.pieceAt(from)
  if (!mine) return []
  const targets: Spot[] = []
  for (const [square, piece] of after.board()) {
    if (piece.color === mover || piece.type === 'p' || !after.attackers(square, mover).includes(from)) continue
    const loose = !after.attackers(square, opposite(mover)).length
    if (piece.type === 'k' || worth(piece.type) > worth(mine.type) || loose) targets.push({ square, type: piece.type })
  }
  return targets.sort((a, b) => worth(b.type) - worth(a.type))
}

const forkFrom = (after: Game, from: Square, mover: Color): Spot[] | null => {
  const targets = targetsFrom(after, from, mover)
  return targets.length > 1 ? targets : null
}

const lineTricks = (after: Game, from: Square, mover: Color): Pick<MoveFacts, 'pin' | 'skewer'> => {
  const mine = after.pieceAt(from)
  let pin: MoveFacts['pin'] = null
  let skewer: MoveFacts['skewer'] = null
  if (!mine) return { pin, skewer }
  const enemy = opposite(mover)
  const loose = (spot: Spot) => !after.attackers(spot.square, enemy).length
  for (const { met } of looksDown(after, from, mine.type)) {
    const [front, behind] = met
    if (!front || !behind || front.color === mover || behind.color === mover || front.type === 'p') continue
    const pair = { front: { square: front.square, type: front.type }, behind: { square: behind.square, type: behind.type } }
    if (front.type !== 'k' && worth(behind.type) > worth(front.type) && worth(behind.type) > worth(mine.type)) {
      // A piece that can simply take the attacker isn't pinned.
      if (!after.attackers(from, enemy).includes(front.square)) pin ??= pair
    } else if (
      (front.type === 'k' || worth(front.type) > worth(mine.type)) &&
      behind.type !== 'p' &&
      worth(front.type) > worth(behind.type) &&
      (loose(behind) || worth(behind.type) > worth(mine.type))
    ) {
      skewer ??= pair
    }
  }
  return { pin, skewer }
}

const openedBy = (after: Game, move: PlayedMove): MoveFacts['opened'] => {
  let found: MoveFacts['opened'] = null
  for (const [square, piece] of after.board()) {
    if (piece.color !== move.color || square === move.to) continue
    for (const { met, passed } of looksDown(after, square, piece.type)) {
      const target = met[0]
      if (!target || target.color === move.color || target.type === 'p') continue
      // The line has to run through the square this move left, and only as far as the target.
      const left = passed.indexOf(move.from)
      if (left < 0 || left > passed.indexOf(target.square)) continue
      const loose = !after.attackers(target.square, opposite(move.color)).length
      if (target.type !== 'k' && worth(target.type) <= worth(piece.type) && !loose) continue
      if (!found || worth(target.type) > worth(found.target.type)) {
        found = { by: { square, type: piece.type }, target: { square: target.square, type: target.type } }
      }
    }
  }
  return found
}

/** Looks at a move that has been played. `before` is the game up to that move. */
export const factsOf = (before: Game, move: PlayedMove, previous: PlayedMove | null = null): MoveFacts => {
  const mover = move.color
  const enemy = opposite(mover)
  const after = new Game(move.fenAfter)
  const taken = move.captured ? PIECE_VALUES[move.captured] : 0
  const gained = taken + (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0)
  const loss = move.mate ? null : bestCapture(after)
  const net = loss ? loss.gain - gained : 0
  const king = after.kingSquare(enemy)
  return {
    free: Boolean(move.captured) && move.kind !== 'en-passant' && !before.attackers(move.to, enemy).length,
    recapture: Boolean(move.captured && previous?.captured && previous.to === move.to),
    choices: before.countMoves(),
    wasInCheck: before.inCheck,
    offered: loss && net >= 2 ? { square: loss.square, type: loss.type, net } : null,
    fork: move.mate ? null : forkFrom(after, move.to, mover),
    ...(move.mate ? { pin: null, skewer: null } : lineTricks(after, move.to, mover)),
    opened: openedBy(after, move),
    doubleCheck: Boolean(move.check && king && after.attackers(king, mover).length > 1),
  }
}

// ---- Words ----

const nameOf = (type: PieceType) => PIECE_NAMES[type]
const spotName = ({ type, square }: Spot) => (type === 'k' ? 'the king' : `the ${nameOf(type)} on ${square}`)
const join = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

const whyMate = (move: PlayedMove): string => {
  const after = new Game(move.fenAfter)
  const loser = opposite(move.color)
  const king = after.kingSquare(loser)
  if (!king) return ''
  const givers = after.attackers(king, move.color)
  if (givers.length > 1) return 'Two pieces give check at once, so only the king could move, and it has nowhere to go.'
  const giver = givers[0] as Square
  const type = after.pieceAt(giver)?.type ?? 'q'
  const near = around(king)
  const crowded = near.every((square) => after.pieceAt(square)?.color === loser)
  if (type === 'n' && crowded) return 'The king is boxed in by its own pieces, and nothing can take the knight.'
  const guard = near.includes(giver) ? after.attackers(giver, move.color).find((square) => square !== giver) : undefined
  if (guard) {
    const by = after.pieceAt(guard)
    if (by) return `The king can't take the ${nameOf(type)} because ${spotName({ square: guard, type: by.type })} protects it.`
  }
  const [file, rank] = place(king)
  const home = loser === 'w' ? 0 : 7
  const ahead = [-1, 0, 1].flatMap((side) => at(file + side, rank + (loser === 'w' ? 1 : -1)) ?? [])
  const wall = ahead.every((square) => after.pieceAt(square)?.color === loser && after.pieceAt(square)?.type === 'p')
  if (rank === home && giver[1] === king[1] && wall) return 'The king is shut in behind its own pawns.'
  return 'Every square the king could go to is covered.'
}

/** A move that gives checkmate if the other side does nothing about it. */
const mateThreat = (move: PlayedMove): PlayedMove | null =>
  move.check ? null : (new Game(move.fenAfter).passed()?.legalMoves().find((entry) => entry.mate) ?? null)

const capturePhrase = (move: PlayedMove, facts: MoveFacts): string => {
  const taken = nameOf(move.captured ?? 'p')
  if (move.kind === 'en-passant') return 'Takes the pawn en passant, right after it moved two squares.'
  if (facts.recapture) return `Takes back on ${move.to}.`
  return facts.free ? `Takes the ${taken} on ${move.to}, which nothing protected.` : `Takes the ${taken} on ${move.to}.`
}

const CENTER = ['d4', 'e4', 'd5', 'e5']

/** What a move without checks, captures or tricks is good for. */
const quietReasons = (before: Game, move: PlayedMove): string[] => {
  const after = new Game(move.fenAfter)
  const mover = move.color
  const enemy = opposite(mover)
  const said: string[] = []
  const piece = nameOf(move.piece)
  const home = mover === 'w' ? '1' : '8'
  const danger = before.passed()
  const lost = danger && bestCapture(danger)
  if (lost && move.piece !== 'k') {
    if (lost.square === move.from && !exchange(after, move.to)) said.push(`Moves the ${piece} out of danger.`)
    else if (lost.square !== move.from && !exchange(after, lost.square)) said.push(`Protects ${spotName(lost)}.`)
  }
  const [target] = targetsFrom(after, move.to, mover)
  if (target && target.type !== 'k' && !exchange(after, move.to)) said.push(`${said.length ? 'It also attacks' : 'Attacks'} ${spotName(target)}.`)
  if (said.length) return said
  if (move.piece === 'p') {
    const [file, rank] = place(move.to)
    const ahead = [...after.board()].some(([square, other]) => {
      const [otherFile, otherRank] = place(square)
      return other.type === 'p' && other.color === enemy && Math.abs(otherFile - file) < 2 && (mover === 'w' ? otherRank > rank : otherRank < rank)
    })
    const steps = mover === 'w' ? 7 - rank : rank
    if (!ahead && steps < 4) return [steps === 1 ? 'The pawn is one step from becoming a queen.' : `Pushes a pawn that no other pawn can stop. It needs ${steps} more steps to become a queen.`]
    const freed = [...after.board()].flatMap(([square, own]) =>
      own.color === mover && (own.type === 'b' || own.type === 'q') && square[1] === home && looksDown(after, square, own.type).some(({ passed }) => passed.includes(move.from))
        ? [nameOf(own.type)]
        : [],
    )
    const center = CENTER.includes(move.to)
    if (center) said.push('Takes space in the center.')
    if (freed.length && center) said.push(`It opens a line for the ${join([...new Set(freed)])}.`)
    return said
  }
  if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === home) return [`Brings the ${piece} into the game.`]
  if (move.piece === 'r') {
    const pawns = [...after.board()].filter(([square, other]) => other.type === 'p' && square[0] === move.to[0])
    if (!pawns.length && move.from[0] !== move.to[0]) return [`Puts the rook on the open ${move.to[0]}-file.`]
  }
  return said
}

/** What a move does, from the most telling fact to the least. At most three sentences. */
export const explainMove = (before: Game, move: PlayedMove, previous: PlayedMove | null = null, facts = factsOf(before, move, previous)): string[] => {
  if (move.mate) return ['Checkmate.', whyMate(move)].filter(Boolean)
  const said: string[] = []
  const piece = nameOf(move.piece)
  const { offered, fork, pin, skewer, opened } = facts
  if (move.kind === 'castle-king' || move.kind === 'castle-queen') said.push('Castles: the king reaches safety and the rook joins the game.')
  if (offered) {
    const mine = offered.square === move.to
    if (mine) said.push(`Gives up the ${nameOf(offered.type)}${move.captured ? ` for a ${nameOf(move.captured)}` : ''}.`)
    else said.push(`${move.captured ? `${capturePhrase(move, facts)} ` : ''}Leaves ${spotName(offered)} to be taken.`)
  } else if (move.captured) said.push(capturePhrase(move, facts))
  if (move.promotion) said.push(`The pawn becomes a ${nameOf(move.promotion)}.`)
  if (facts.doubleCheck) said.push('Double check: two pieces attack the king, so it has to move.')
  else if (opened?.target.type === 'k') said.push(`The ${piece} steps aside, and ${spotName(opened.by)} gives check.`)
  if (fork) said.push(`The ${move.promotion ? nameOf(move.promotion) : piece} attacks ${join(fork.map(spotName))} at the same time.`)
  else if (skewer) {
    said.push(
      skewer.front.type === 'k'
        ? `The king has to step away, and then ${spotName(skewer.behind)} falls.`
        : `It attacks ${spotName(skewer.front)}, and ${spotName(skewer.behind)} stands right behind it.`,
    )
  } else if (pin) {
    said.push(
      pin.behind.type === 'k'
        ? `It pins ${spotName(pin.front)}: moving it would leave the king in check.`
        : `It pins ${spotName(pin.front)} to ${spotName(pin.behind)}.`,
    )
  }
  if (opened && opened.target.type !== 'k') said.push(`It opens the line from ${spotName(opened.by)} to ${spotName(opened.target)}.`)
  if (!said.length && facts.wasInCheck && facts.choices > 1) said.push(move.piece === 'k' ? 'The king steps out of check.' : 'Blocks the check.')
  if (said.length < 3) {
    const threat = mateThreat(move)
    if (threat) said.push(`It threatens checkmate with ${threat.san}.`)
  }
  if (said.length < 3 && move.check && !facts.doubleCheck && opened?.target.type !== 'k' && !fork) said.push('It gives check, so the reply is limited.')
  if (!said.length) said.push(...quietReasons(before, move))
  return said.slice(0, 3)
}

/** The other side's answer in a line of play. */
export const explainReply = (before: Game, move: PlayedMove, previous: PlayedMove | null = null): string[] => {
  const facts = factsOf(before, move, previous)
  const who = colorName(move.color)
  const said: string[] = []
  if (move.mate) return ['Checkmate.', whyMate(move)].filter(Boolean)
  if (facts.wasInCheck && move.piece === 'k' && !move.captured) said.push('The king steps out of check.')
  else if (facts.wasInCheck && !move.captured) said.push(`Blocks the check with the ${nameOf(move.piece)}.`)
  else if (move.captured) said.push(capturePhrase(move, facts))
  if (facts.choices === 1) said.push('It was the only legal move.')
  else if (!said.length) said.push(`${who}'s best try, but it doesn't solve the problem.`)
  return said
}

/** How a right move in a puzzle deserves to be marked. */
export type PuzzleMark = 'brilliant' | 'tricky' | 'mate' | 'best'

/**
 * Brilliant gives something up and still wins. Tricky is easy to overlook: no check and no capture,
 * a pawn that becomes less than a queen, or a pawn taken en passant.
 */
export const markMove = (move: PlayedMove, facts: MoveFacts): PuzzleMark => {
  if (facts.offered) return 'brilliant'
  if (move.mate) return 'mate'
  if ((move.promotion && move.promotion !== 'q') || move.kind === 'en-passant') return 'tricky'
  if (!move.check && !move.captured && !move.promotion && facts.choices > 1) return 'tricky'
  return 'best'
}

/** Why a move that isn't the answer doesn't work, when the board alone can tell. */
export const explainMiss = (move: PlayedMove): string | null => {
  const after = new Game(move.fenAfter)
  const outcome = after.outcome()
  if (outcome?.reason === 'stalemate') return 'That leaves no legal move, so the game would be a draw by stalemate.'
  const who = colorName(after.turn)
  const mate = after.legalMoves().find((entry) => entry.mate)
  if (mate) return `${who} answers with ${mate.san}, and that is checkmate.`
  const loss = bestCapture(after)
  const gained = move.captured ? PIECE_VALUES[move.captured] : 0
  if (loss && loss.gain - gained >= 2) return `${who} can win ${spotName(loss)}.`
  return null
}
