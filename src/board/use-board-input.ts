import { useCallback, useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { PIECE_NAMES, boardFromFen, colorName, premoveTargets } from '../core/index.ts'
import type { BoardMap, Color, Destinations, MoveInput, Piece, PromotionPiece, Square } from '../core/index.ts'
import { playSound } from '../sound/play.ts'
import { cellOf, squareOf } from './geometry.ts'
import { trackAll, trackNext } from './track-pieces.ts'
import type { Reach } from './MoveMarks.tsx'
import type { TrackedPiece } from './track-pieces.ts'
import type { BoardProps, Shape } from './types.ts'

const NO_MOVES: Destinations = new Map()
export const NO_SHAPES: readonly Shape[] = []
export const MOVE_MS = 180

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

export interface SquareState {
  /** Space-separated state words, such as "last target". */
  words: string
  /** What a screen reader says about the square. */
  label: string
}

export interface BoardInput {
  turn: Color
  board: BoardMap
  pieces: readonly TrackedPiece[]
  selected: Square | null
  /** Where the selected piece can go. */
  reach: readonly Reach[]
  cursor: Square
  setCursor: (square: Square) => void
  setSelected: (square: Square | null) => void
  promotion: { from: Square; to: Square; premove: boolean } | null
  drawn: readonly Shape[]
  toggleShape: (shape: Shape) => void
  clearShapes: () => void
  canPick: (square: Square) => 'move' | 'premove' | null
  resolveTarget: (from: Square, to: Square) => Square | null
  commit: (from: Square, to: Square, promoteTo?: PromotionPiece, at?: number) => void
  cancelPromotion: () => void
  /** Selects, moves or deselects, the way a tap or the Enter key does. */
  activate: (square: Square) => void
  /** Handles the board's keys. `focus` moves the browser's focus to a square. */
  onKeyDown: (event: KeyboardEvent, focus: (square: Square) => void) => void
  stateOf: (square: Square) => SquareState
}

/** Everything about a board that doesn't depend on how it is drawn. The 2D and 3D boards share it. */
export const useBoardInput = ({
  fen,
  orientation,
  destinations = NO_MOVES,
  movable = null,
  premovable = null,
  premove = null,
  lastMove = null,
  check = null,
  hint = null,
  onMove,
  onPremove,
}: BoardProps): BoardInput => {
  const [picked, setPicked] = useState<Square | null>(null)
  const [cursor, setCursor] = useState<Square>('e2')
  const [promotion, setPromotion] = useState<BoardInput['promotion']>(null)
  const [drawn, setDrawn] = useState<readonly Shape[]>(NO_SHAPES)

  const turn: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w'
  const board = useMemo(() => boardFromFen(fen), [fen])

  // While the player picks a piece to promote to, show the pawn already on its new square.
  const shownBoard = useMemo<BoardMap>(() => {
    if (!promotion || promotion.premove) return board
    const copy = new Map(board)
    const pawn = copy.get(promotion.from)
    copy.delete(promotion.from)
    if (pawn) copy.set(promotion.to, pawn)
    return copy
  }, [board, promotion])

  // Keep each piece's identity across positions so it slides instead of jumping.
  const [tracked, setTracked] = useState(() => ({ board: shownBoard, pieces: trackAll(shownBoard) }))
  let pieces = tracked.pieces
  if (tracked.board !== shownBoard) {
    pieces = trackNext(tracked.pieces, shownBoard)
    setTracked({ board: shownBoard, pieces })
  }
  const hasLeaving = pieces.some((piece) => piece.leaving)
  useEffect(() => {
    if (!hasLeaving) return
    const timer = setTimeout(
      () => setTracked((current) => ({ ...current, pieces: current.pieces.filter((piece) => !piece.leaving) })),
      reducedMotion() ? 0 : MOVE_MS,
    )
    return () => clearTimeout(timer)
  }, [hasLeaving, tracked.board])

  const pickMode = useCallback(
    (piece: Piece | undefined): 'move' | 'premove' | null => {
      if (!piece) return null
      if (movable && piece.color === turn && (movable === 'turn' || movable === turn)) return 'move'
      if (premovable && piece.color === premovable && turn !== premovable) return 'premove'
      return null
    },
    [movable, premovable, turn],
  )
  const canPick = useCallback((square: Square) => pickMode(board.get(square)), [board, pickMode])

  const targetsOf = useCallback(
    (square: Square): readonly Square[] => {
      const mode = canPick(square)
      if (mode === 'move') return destinations.get(square) ?? []
      if (mode === 'premove') return premoveTargets(fen, square)
      return []
    },
    [canPick, destinations, fen],
  )

  // A selection only makes sense while that piece can still be picked up.
  const selected = picked && canPick(picked) ? picked : null
  const reach = useMemo<readonly Reach[]>(() => {
    if (!selected) return []
    const own = board.get(selected)?.color
    return targetsOf(selected).map((square) => {
      const there = board.get(square)
      return { square, takes: there !== undefined && there.color !== own }
    })
  }, [selected, targetsOf, board])

  useEffect(() => {
    if (selected) playSound('pick')
  }, [selected])

  // Drawings belong to one position.
  const [drawnFor, setDrawnFor] = useState(fen)
  if (drawnFor !== fen) {
    setDrawnFor(fen)
    if (drawn.length) setDrawn(NO_SHAPES)
    if (picked && !canPick(picked)) setPicked(null)
    if (promotion) setPromotion(null)
  }

  /** Dropping the king on its own rook also castles, because some players expect it. */
  const resolveTarget = useCallback(
    (from: Square, to: Square): Square | null => {
      const options = targetsOf(from)
      if (options.includes(to)) return to
      const king = board.get(from)
      const rook = board.get(to)
      if (king?.type === 'k' && rook?.type === 'r' && rook.color === king.color && from[0] === 'e' && from[1] === to[1]) {
        const castled = `${to > from ? 'g' : 'c'}${from[1]}` as Square
        if (options.includes(castled)) return castled
      }
      return null
    },
    [board, targetsOf],
  )

  const commit = useCallback(
    (from: Square, to: Square, promoteTo?: PromotionPiece, at?: number) => {
      const piece = board.get(from)
      const mode = pickMode(piece)
      if (!mode) return
      const promotes = piece?.type === 'p' && (to[1] === '8' || to[1] === '1')
      setPicked(null)
      if (promotes && !promoteTo) {
        setPromotion({ from, to, premove: mode === 'premove' })
        return
      }
      setPromotion(null)
      const move: MoveInput = { from, to, ...(promotes && promoteTo ? { promotion: promoteTo } : {}) }
      if (mode === 'premove') onPremove?.(move)
      else onMove?.(move, at)
    },
    [board, pickMode, onMove, onPremove],
  )

  const activate = (square: Square) => {
    setCursor(square)
    if (selected && selected !== square) {
      const target = resolveTarget(selected, square)
      if (target) {
        commit(selected, target)
        return
      }
    }
    if (canPick(square)) setPicked(selected === square ? null : square)
    else {
      setPicked(null)
      if (premove) onPremove?.(null)
    }
  }

  const onKeyDown = (event: KeyboardEvent, focus: (square: Square) => void) => {
    if (promotion) return
    const { x, y } = cellOf(cursor, orientation)
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    const step = steps[event.key]
    if (step && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      event.stopPropagation()
      const next = squareOf(x + step[0], y + step[1], orientation)
      if (!next) return
      setCursor(next)
      focus(next)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      activate(cursor)
      return
    }
    if (event.key === 'Escape' && (picked || premove)) {
      event.preventDefault()
      setPicked(null)
      onPremove?.(null)
    }
  }

  const stateOf = (square: Square): SquareState => {
    const piece = board.get(square)
    const words: string[] = []
    const notes: string[] = []
    if (lastMove && (lastMove.from === square || lastMove.to === square)) {
      words.push('last')
      notes.push('last move')
    }
    if (check === square) {
      words.push('check')
      notes.push('in check')
    }
    if (premove && (premove.from === square || premove.to === square)) {
      words.push('premove')
      notes.push('planned move')
    }
    if (hint && (hint.from === square || hint.to === square)) {
      words.push('hint')
      notes.push('hint')
    }
    if (selected === square) {
      words.push('selected')
      notes.push('selected')
    }
    const move = reach.find((entry) => entry.square === square)
    if (move) {
      words.push(move.takes ? 'capture' : 'target')
      notes.push(move.takes ? 'can capture' : 'can move here')
    }
    const what = piece ? `${colorName(piece.color).toLowerCase()} ${PIECE_NAMES[piece.type]}` : 'empty'
    return { words: words.join(' '), label: [square, what, ...notes].join(', ') }
  }

  return {
    turn,
    board,
    pieces,
    selected,
    reach,
    cursor,
    setCursor,
    setSelected: setPicked,
    promotion,
    drawn,
    toggleShape: (shape) =>
      setDrawn((current) => {
        const without = current.filter((entry) => entry.from !== shape.from || entry.to !== shape.to)
        return without.length < current.length ? without : [...current, shape]
      }),
    clearShapes: () => {
      if (drawn.length) setDrawn(NO_SHAPES)
    },
    canPick,
    resolveTarget,
    commit,
    cancelPromotion: () => setPromotion(null),
    activate,
    onKeyDown,
    stateOf,
  }
}
