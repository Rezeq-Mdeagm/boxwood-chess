import { memo, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent as ReactPointerEvent, Ref } from 'react'
import { PIECE_NAMES, PROMOTION_PIECES, boardFromFen, colorName, premoveTargets } from '../core/index.ts'
import type { BoardMap, Color, MoveInput, Piece, PromotionPiece, Square } from '../core/index.ts'
import type { Coordinates, Frame } from '../theme/theme.ts'
import { SCREEN_ROWS, cellOf, isLight, squareOf } from './geometry.ts'
import { trackAll, trackNext } from './track-pieces.ts'
import type { TrackedPiece } from './track-pieces.ts'
import './board.css'

export interface Shape {
  from: Square
  /** The same as `from` for a circle. */
  to: Square
  tone: 'main' | 'alt' | 'good' | 'bad'
}

/** A small mark on a square: right or wrong in puzzles, move quality in a review. */
export interface Badge {
  square: Square
  kind: 'right' | 'wrong' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'
}

export interface BoardHandle {
  focus: () => void
  clearSelection: () => void
}

export interface BoardProps {
  fen: string
  orientation: Color
  /** Legal destinations for the side to move. Leave it out for a board that only shows a position. */
  destinations?: ReadonlyMap<Square, readonly Square[]>
  /** Sides whose pieces this player may move now. */
  movable?: Color | 'turn' | null
  /** The side that may plan its next move while the other side thinks. */
  premovable?: Color | null
  premove?: MoveInput | null
  lastMove?: { from: Square; to: Square } | null
  check?: Square | null
  hint?: { from: Square; to?: Square } | null
  shapes?: readonly Shape[]
  badge?: Badge | null
  drawable?: boolean
  coordinates?: Coordinates
  frame?: Frame
  onMove?: (move: MoveInput) => void
  onPremove?: (move: MoveInput | null) => void
  label?: string
  ref?: Ref<BoardHandle>
}

const NO_MOVES: ReadonlyMap<Square, readonly Square[]> = new Map()
const NO_SHAPES: readonly Shape[] = []
const MOVE_MS = 180

const reducedMotion = (): boolean =>
  matchMedia('(prefers-reduced-motion: reduce)').matches

const place = (square: Square, orientation: Color): string => {
  const { x, y } = cellOf(square, orientation)
  return `translate3d(${x * 100}%, ${y * 100}%, 0)`
}

interface SquareProps {
  id: string
  square: Square
  label: string
  /** Space-separated state words, matched in the style sheet. */
  state: string
  rank: string
  file: string
  focusable: boolean
  selected: boolean
}

/** One square. It redraws only when its own state changes. */
const BoardSquare = memo(function BoardSquare({ id, square, label, state, rank, file, focusable, selected }: SquareProps) {
  return (
    <div
      id={id}
      role="gridcell"
      className={`sq ${isLight(square) ? 'sq-light' : 'sq-dark'}`}
      data-sq={square}
      data-state={state || undefined}
      aria-label={label}
      aria-selected={selected}
      tabIndex={focusable ? 0 : -1}
    >
      {rank && (
        <span className="coord coord-rank" aria-hidden="true">
          {rank}
        </span>
      )}
      {file && (
        <span className="coord coord-file" aria-hidden="true">
          {file}
        </span>
      )}
    </div>
  )
})

const BoardPiece = memo(function BoardPiece({ piece, transform }: { piece: TrackedPiece; transform: string }) {
  return (
    <div
      className="pc"
      data-id={piece.id}
      data-p={`${piece.color}${piece.type}`}
      data-moved={piece.moved || undefined}
      data-leaving={piece.leaving || undefined}
      style={{ transform }}
    >
      <i />
    </div>
  )
})

interface Drag {
  pointer: number
  from: Square
  element: HTMLElement
  rect: DOMRect
  startX: number
  startY: number
  x: number
  y: number
  moved: boolean
  wasSelected: boolean
  frame: number
  hover: HTMLElement | null
}

export const Board = memo(function Board({
  fen,
  orientation,
  destinations = NO_MOVES,
  movable = null,
  premovable = null,
  premove = null,
  lastMove = null,
  check = null,
  hint = null,
  shapes = NO_SHAPES,
  badge = null,
  drawable = false,
  coordinates = 'inside',
  frame = 'none',
  onMove,
  onPremove,
  label = 'Chessboard',
  ref,
}: BoardProps) {
  const uid = useId()
  const grid = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const drawing = useRef<{ from: Square; tone: Shape['tone'] } | null>(null)
  const [selected, setSelected] = useState<Square | null>(null)
  const [cursor, setCursor] = useState<Square>('e2')
  const [promotion, setPromotion] = useState<{ from: Square; to: Square; premove: boolean } | null>(null)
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
      () =>
        setTracked((current) => ({ ...current, pieces: current.pieces.filter((piece) => !piece.leaving) })),
      reducedMotion() ? 0 : MOVE_MS,
    )
    return () => clearTimeout(timer)
  }, [hasLeaving, tracked.board])

  // Turning the board moves every piece at once, so skip the slide for that one frame.
  const [turnedFor, setTurnedFor] = useState(orientation)
  const turning = turnedFor !== orientation
  useEffect(() => {
    if (!turning) return
    const frameId = requestAnimationFrame(() => requestAnimationFrame(() => setTurnedFor(orientation)))
    return () => cancelAnimationFrame(frameId)
  }, [turning, orientation])

  const canPick = useCallback(
    (piece: Piece | undefined): 'move' | 'premove' | null => {
      if (!piece) return null
      if (movable && piece.color === turn && (movable === 'turn' || movable === turn)) return 'move'
      if (premovable && piece.color === premovable && turn !== premovable) return 'premove'
      return null
    },
    [movable, premovable, turn],
  )

  const targetsOf = useCallback(
    (square: Square): readonly Square[] => {
      const mode = canPick(board.get(square))
      if (mode === 'move') return destinations.get(square) ?? []
      if (mode === 'premove') return premoveTargets(fen, square)
      return []
    },
    [board, canPick, destinations, fen],
  )

  // A selection only makes sense while that piece can still be picked up.
  const active = selected && canPick(board.get(selected)) ? selected : null
  const targets = useMemo(() => (active ? targetsOf(active) : []), [active, targetsOf])

  // Drawings belong to one position.
  const [drawnFor, setDrawnFor] = useState(fen)
  if (drawnFor !== fen) {
    setDrawnFor(fen)
    if (drawn.length) setDrawn(NO_SHAPES)
    if (selected && !canPick(board.get(selected))) setSelected(null)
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
    (from: Square, to: Square, promoteTo?: PromotionPiece) => {
      const piece = board.get(from)
      const mode = canPick(piece)
      if (!mode) return
      const promotes = piece?.type === 'p' && (to[1] === '8' || to[1] === '1')
      if (promotes && !promoteTo) {
        setPromotion({ from, to, premove: mode === 'premove' })
        setSelected(null)
        return
      }
      setSelected(null)
      setPromotion(null)
      const move: MoveInput = { from, to, ...(promotes && promoteTo ? { promotion: promoteTo } : {}) }
      if (mode === 'premove') onPremove?.(move)
      else onMove?.(move)
    },
    [board, canPick, onMove, onPremove],
  )

  useImperativeHandle(ref, () => ({
    focus: () => grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(),
    clearSelection: () => setSelected(null),
  }))

  // ---- Dragging. The position lives outside React so that a drag never waits for a render. ----

  const squareAt = useCallback(
    (x: number, y: number, rect: DOMRect): Square | null =>
      squareOf(
        Math.floor(((x - rect.left) / rect.width) * 8),
        Math.floor(((y - rect.top) / rect.height) * 8),
        orientation,
      ),
    [orientation],
  )

  const setHover = (state: Drag, element: HTMLElement | null) => {
    if (state.hover === element) return
    state.hover?.removeAttribute('data-hover')
    element?.setAttribute('data-hover', '')
    state.hover = element
  }

  const endDrag = useCallback((slideBack: boolean) => {
    const state = drag.current
    if (!state) return
    drag.current = null
    cancelAnimationFrame(state.frame)
    setHover(state, null)
    state.element.removeAttribute('data-dragging')
    if (slideBack) {
      state.element.setAttribute('data-returning', '')
      state.element.style.transform = state.element.dataset['home'] ?? ''
      setTimeout(() => state.element.removeAttribute('data-returning'), MOVE_MS)
    }
  }, [])

  useLayoutEffect(() => {
    // If the piece in hand was captured or the board changed under it, let go.
    const state = drag.current
    if (state && !canPick(board.get(state.from))) endDrag(true)
  }, [board, canPick, endDrag])
  useEffect(() => () => cancelAnimationFrame(drag.current?.frame ?? 0), [])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = grid.current
    if (!element || !event.isPrimary || promotion) return
    const rect = element.getBoundingClientRect()
    const square = squareAt(event.clientX, event.clientY, rect)
    if (!square) return
    if (event.button === 2) {
      if (drawable) drawing.current = { from: square, tone: event.shiftKey || event.altKey ? 'alt' : 'main' }
      return
    }
    if (event.button !== 0) return
    if (drawn.length) setDrawn(NO_SHAPES)
    if (active && active !== square) {
      const target = resolveTarget(active, square)
      if (target) {
        event.preventDefault()
        commit(active, target)
        return
      }
    }
    if (!canPick(board.get(square))) {
      setSelected(null)
      if (premove) onPremove?.(null)
      return
    }
    const piece = pieces.find((entry) => entry.square === square && !entry.leaving)
    const target = layer.current?.querySelector<HTMLElement>(`[data-id="${piece?.id}"]`)
    if (!target) return
    event.preventDefault()
    if (premove) onPremove?.(null)
    element.setPointerCapture(event.pointerId)
    target.dataset['home'] = place(square, orientation)
    drag.current = {
      pointer: event.pointerId,
      from: square,
      element: target,
      rect,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      wasSelected: active === square,
      frame: 0,
      hover: null,
    }
    setSelected(square)
    setCursor(square)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    if (!state || event.pointerId !== state.pointer) return
    state.x = event.clientX
    state.y = event.clientY
    if (!state.moved) {
      const slack = event.pointerType === 'mouse' ? 3 : 6
      if (Math.hypot(state.x - state.startX, state.y - state.startY) < slack) return
      state.moved = true
      state.element.setAttribute('data-dragging', event.pointerType === 'mouse' ? 'mouse' : 'touch')
    }
    if (state.frame) return
    state.frame = requestAnimationFrame(() => {
      state.frame = 0
      if (drag.current !== state) return
      const size = state.rect.width / 8
      const x = state.x - state.rect.left - size / 2
      const y = state.y - state.rect.top - size / 2
      state.element.style.transform = `translate3d(${x}px, ${y}px, 0)`
      const over = squareAt(state.x, state.y, state.rect)
      setHover(state, over ? (grid.current?.querySelector<HTMLElement>(`[data-sq="${over}"]`) ?? null) : null)
    })
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button === 2 && drawing.current && grid.current) {
      const { from, tone } = drawing.current
      drawing.current = null
      const to = squareAt(event.clientX, event.clientY, grid.current.getBoundingClientRect())
      if (!to) return
      setDrawn((current) => {
        const without = current.filter((shape) => shape.from !== from || shape.to !== to)
        return without.length < current.length ? without : [...current, { from, to, tone }]
      })
      return
    }
    const state = drag.current
    if (!state || event.pointerId !== state.pointer) return
    if (!state.moved) {
      drag.current = null
      if (state.wasSelected) setSelected(null)
      return
    }
    const over = squareAt(event.clientX, event.clientY, state.rect)
    const target = over && over !== state.from ? resolveTarget(state.from, over) : null
    // A premove is only a plan, so its piece goes home and waits.
    const planning = canPick(board.get(state.from)) === 'premove'
    endDrag(!target || planning)
    if (target) commit(state.from, target)
  }

  const onPointerCancel = () => {
    drawing.current = null
    endDrag(true)
  }

  // ---- Keyboard and screen readers ----

  const activate = (square: Square) => {
    setCursor(square)
    if (active && active !== square) {
      const target = resolveTarget(active, square)
      if (target) {
        commit(active, target)
        return
      }
    }
    if (canPick(board.get(square))) setSelected(active === square ? null : square)
    else {
      setSelected(null)
      if (premove) onPremove?.(null)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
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
      grid.current?.querySelector<HTMLElement>(`[data-sq="${next}"]`)?.focus()
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      activate(cursor)
      return
    }
    if (event.key === 'Escape' && (selected || premove)) {
      event.preventDefault()
      setSelected(null)
      onPremove?.(null)
    }
  }

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    // Screen readers press a square without a pointer. Everything else was handled on pointer down.
    if (event.detail !== 0) return
    const square = (event.target as HTMLElement).closest<HTMLElement>('[data-sq]')?.dataset['sq'] as Square | undefined
    if (square) activate(square)
  }

  // ---- Drawing ----

  const interactive = Boolean(movable || premovable)
  const squareProps = (square: Square, x: number, y: number): SquareProps => {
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
    if (active === square) {
      words.push('selected')
      notes.push('selected')
    }
    if (targets.includes(square)) {
      const takes = board.has(square) && (board.get(square) as Piece).color !== board.get(active as Square)?.color
      words.push(takes ? 'capture' : 'target')
      notes.push(takes ? 'can capture' : 'can move here')
    }
    const what = piece ? `${colorName(piece.color).toLowerCase()} ${PIECE_NAMES[piece.type]}` : 'empty'
    const inside = coordinates === 'inside'
    return {
      id: `${uid}-${square}`,
      square,
      label: [`${square}`, what, ...notes].join(', '),
      state: words.join(' '),
      rank: inside && x === 0 ? (square[1] as string) : '',
      file: inside && y === 7 ? (square[0] as string) : '',
      focusable: interactive && square === cursor,
      selected: active === square,
    }
  }

  const allShapes = useMemo(() => [...shapes, ...drawn], [shapes, drawn])

  return (
    <div className="board" data-frame={frame} data-coordinates={coordinates}>
      <div className="board-box">
        {coordinates === 'outside' && (
          <>
            <div className="edge edge-ranks" aria-hidden="true">
              {SCREEN_ROWS.map((y) => (
                <span key={y}>{squareOf(0, y, orientation)?.[1]}</span>
              ))}
            </div>
            <div className="edge edge-files" aria-hidden="true">
              {SCREEN_ROWS.map((x) => (
                <span key={x}>{squareOf(x, 7, orientation)?.[0]}</span>
              ))}
            </div>
          </>
        )}
        <div
          ref={grid}
          className="board-grid"
          role="grid"
          aria-label={label}
          aria-readonly={!interactive}
          data-interactive={interactive || undefined}
          data-turning={turning || undefined}
          onPointerDown={interactive || drawable ? onPointerDown : undefined}
          onPointerMove={interactive ? onPointerMove : undefined}
          onPointerUp={interactive || drawable ? onPointerUp : undefined}
          onPointerCancel={onPointerCancel}
          onContextMenu={drawable ? (event) => event.preventDefault() : undefined}
          onKeyDown={interactive ? onKeyDown : undefined}
          onClick={interactive ? onClick : undefined}
        >
          {SCREEN_ROWS.map((y) => (
            <div className="board-row" role="row" key={y}>
              {SCREEN_ROWS.map((x) => {
                const square = squareOf(x, y, orientation) as Square
                return <BoardSquare key={square} {...squareProps(square, x, y)} />
              })}
            </div>
          ))}
          <div className="board-texture" aria-hidden="true" />
          <div className="board-pieces" ref={layer} aria-hidden="true">
            {pieces.map((piece) => (
              <BoardPiece key={piece.id} piece={piece} transform={place(piece.square, orientation)} />
            ))}
          </div>
          {allShapes.length > 0 && <Shapes shapes={allShapes} orientation={orientation} />}
          {badge && <BadgeMark key={`${badge.square}${badge.kind}`} badge={badge} orientation={orientation} />}
          {promotion && (
            <PromotionPicker
              square={promotion.to}
              color={board.get(promotion.from)?.color ?? turn}
              orientation={orientation}
              onPick={(piece) => commit(promotion.from, promotion.to, piece)}
              onCancel={() => setPromotion(null)}
            />
          )}
        </div>
      </div>
    </div>
  )
})

const Shapes = ({ shapes, orientation }: { shapes: readonly Shape[]; orientation: Color }) => (
  <svg className="board-shapes" viewBox="0 0 8 8" aria-hidden="true">
    {shapes.map((shape) => {
      const from = cellOf(shape.from, orientation)
      const to = cellOf(shape.to, orientation)
      const key = `${shape.from}${shape.to}${shape.tone}`
      if (shape.from === shape.to) {
        return <circle key={key} data-tone={shape.tone} cx={from.x + 0.5} cy={from.y + 0.5} r={0.44} />
      }
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
      const tip = length - 0.12
      return (
        <path
          key={key}
          data-tone={shape.tone}
          transform={`translate(${from.x + 0.5} ${from.y + 0.5}) rotate(${angle})`}
          d={`M.3 -.085H${tip - 0.36}V-.25L${tip} 0L${tip - 0.36} .25V.085H.3Z`}
        />
      )
    })}
  </svg>
)

const BADGE_TEXT: Record<Badge['kind'], string> = {
  right: '✓',
  wrong: '✕',
  best: '★',
  good: '✓',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
}

const BadgeMark = ({ badge, orientation }: { badge: Badge; orientation: Color }) => {
  const { x, y } = cellOf(badge.square, orientation)
  return (
    <span
      className="badge"
      data-kind={badge.kind}
      data-edge={x === 7 || undefined}
      data-top={y === 0 || undefined}
      style={{ left: `${x * 12.5}%`, top: `${y * 12.5}%` }}
      aria-hidden="true"
    >
      <b>{BADGE_TEXT[badge.kind]}</b>
    </span>
  )
}

interface PromotionPickerProps {
  square: Square
  color: Color
  orientation: Color
  onPick: (piece: PromotionPiece) => void
  onCancel: () => void
}

const PromotionPicker = ({ square, color, orientation, onPick, onCancel }: PromotionPickerProps) => {
  const list = useRef<HTMLDivElement>(null)
  const { x, y } = cellOf(square, orientation)
  const fromTop = y === 0
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }, [])
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
      return
    }
    const buttons = [...(list.current?.querySelectorAll<HTMLElement>('button') ?? [])]
    const index = buttons.indexOf(document.activeElement as HTMLElement)
    const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    if (move) {
      event.preventDefault()
      buttons[(index + move + buttons.length) % buttons.length]?.focus()
    }
    const typed = PROMOTION_PIECES.find((piece) => piece === event.key.toLowerCase())
    if (typed) onPick(typed)
  }
  return (
    <div
      className="promotion"
      onPointerDown={(event) => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onCancel()
      }}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <div
        ref={list}
        className="promotion-list"
        role="dialog"
        aria-label={`Promote the ${colorName(color).toLowerCase()} pawn to`}
        data-from={fromTop ? 'top' : 'bottom'}
        style={{ left: `${x * 12.5}%` }}
        onKeyDown={onKeyDown}
      >
        {PROMOTION_PIECES.map((piece) => (
          <button
            key={piece}
            type="button"
            aria-label={PIECE_NAMES[piece]}
            onClick={(event) => {
              event.stopPropagation()
              onPick(piece)
            }}
          >
            <span className="pc-still" data-p={`${color}${piece}`} />
          </button>
        ))}
      </div>
    </div>
  )
}

