import { memo, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { afterPaint } from '../after-paint.ts'
import type { Color, Square } from '../core/index.ts'
import { MoveMark } from './MoveMark.tsx'
import { PromotionPicker } from './PromotionPicker.tsx'
import { MoveMarks, farFrom } from './MoveMarks.tsx'
import { SCREEN_ROWS, cellOf, isLight, squareOf } from './geometry.ts'
import type { TrackedPiece } from './track-pieces.ts'
import type { Badge, BoardProps, Shape } from './types.ts'
import { MOVE_MS, NO_SHAPES, useBoardInput } from './use-board-input.ts'
import type { BoardInput } from './use-board-input.ts'
import './board.css'

const place = (square: Square, orientation: Color): string => {
  const { x, y } = cellOf(square, orientation)
  return `translate3d(${x * 100}%, ${y * 100}%, 0)`
}

/** Added to where a piece stands, if its player sits across the table. */
const AROUND = ' rotate(180deg)'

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
      {rank && <span className="coord coord-rank" data-text={rank} aria-hidden="true" />}
      {file && <span className="coord coord-file" data-text={file} aria-hidden="true" />}
    </div>
  )
})

interface PieceProps {
  piece: TrackedPiece
  transform: string
  picked: boolean
  /** How far away the picked piece that could capture this one stands, or 0. */
  threat: number
  fallen: 'left' | 'right' | undefined
}

const BoardPiece = memo(function BoardPiece({ piece, transform, picked, threat, fallen }: PieceProps) {
  return (
    <div
      className="pc"
      data-id={piece.id}
      data-p={`${piece.color}${piece.type}`}
      data-moved={piece.moved || undefined}
      data-leaving={piece.leaving || undefined}
      data-picked={picked || undefined}
      data-threat={threat || undefined}
      data-fallen={fallen}
      style={{ transform, ...(threat ? { ['--far' as string]: threat } : {}) }}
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
  /** Keeps a turned piece turned while it is in the air. */
  turn: string
}

interface Latest {
  pieces: readonly TrackedPiece[]
  commit: BoardInput['commit']
  stand: (piece: TrackedPiece, square?: Square) => string
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
}

/** The 2D board. */
export const Board = memo(function Board(props: BoardProps) {
  const {
    orientation,
    turned = null,
    movable = null,
    premovable = null,
    premove = null,
    shapes = NO_SHAPES,
    badge = null,
    coins,
    drawable = false,
    coordinates = 'inside',
    frame = 'none',
    check = null,
    mate = false,
    lastMove = null,
    onPremove,
    label = 'Chessboard',
    ref,
  } = props
  const uid = useId()
  const grid = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const drawing = useRef<{ from: Square; tone: Shape['tone'] } | null>(null)
  const input = useBoardInput(props)
  const { board, pieces, promotion, selected, reach, cursor, drawn, canPick, resolveTarget, commit } = input

  // Turning the board moves every piece at once, so skip the slide for that one frame.
  const [turnedFor, setTurnedFor] = useState(orientation)
  const turning = turnedFor !== orientation
  useEffect(() => {
    if (!turning) return
    const frameId = requestAnimationFrame(() => requestAnimationFrame(() => setTurnedFor(orientation)))
    return () => cancelAnimationFrame(frameId)
  }, [turning, orientation])

  const around = (color: Color | undefined) => (turned && color === turned ? AROUND : '')
  const stand = (piece: TrackedPiece, square = piece.square) => place(square, orientation) + around(piece.color)

  // ---- Playing a move ----

  /** What the last drawn board knew. A move that waits for the screen must not use anything older. */
  const latest = useRef<Latest | null>(null)
  useLayoutEffect(() => {
    latest.current = { pieces, commit, stand, onPointerDown }
  })
  /** A move whose piece is already sliding, but which hasn't been played yet. */
  const unplayed = useRef<(() => void) | null>(null)

  /**
   * Starts the slide, lets the screen update, and only then plays the move. The rest of the app
   * has plenty to do after a move, and on a slow phone a tap would have to wait for all of it.
   */
  const play = (from: Square, to: Square) => {
    const type = board.get(from)?.type
    const promotes = type === 'p' && /[18]$/.test(to)
    if (promotes || canPick(from) !== 'move') {
      commit(from, to)
      return
    }
    const at = Date.now()
    const steps: [Square, Square][] = [[from, to]]
    // Castling moves both pieces together.
    if (type === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      const [start, end] = to[0] === 'g' ? ['h', 'f'] : ['a', 'd']
      steps.push([`${start}${from[1]}` as Square, `${end}${from[1]}` as Square])
    }
    const moving = steps.flatMap(([start, end]) => {
      const piece = pieces.find((entry) => entry.square === start && !entry.leaving)
      const element = layer.current?.querySelector<HTMLElement>(`[data-id="${piece?.id}"]`)
      if (!piece || !element) return []
      element.setAttribute('data-moved', 'true')
      element.style.transform = stand(piece, end)
      return [{ id: piece.id, element }]
    })
    const finish = () => {
      if (unplayed.current !== finish) return
      unplayed.current = null
      if (!layer.current) return
      latest.current?.commit(from, to, undefined, at)
      // Everything now stands where the game says. After a refused move, that is back where it came from.
      requestAnimationFrame(() => {
        const now = latest.current
        for (const { id, element } of moving) {
          const piece = now?.pieces.find((entry) => entry.id === id)
          if (now && piece) element.style.transform = now.stand(piece)
        }
      })
    }
    unplayed.current = finish
    afterPaint(finish)
  }

  const focusSquare = (square: Square) => grid.current?.querySelector<HTMLElement>(`[data-sq="${square}"]`)?.focus()

  useImperativeHandle(ref, () => ({
    focus: () => grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(),
    clearSelection: () => input.setSelected(null),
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
    for (const [square, over] of [[state.hover, false], [element, true]] as const) {
      if (!square) continue
      square.toggleAttribute('data-hover', over)
      grid.current?.querySelector(`.marks:not([data-leaving]) [data-at="${square.dataset['sq']}"]`)?.toggleAttribute('data-hover', over)
    }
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
    if (state && !canPick(state.from)) endDrag(true)
  }, [board, canPick, endDrag])
  useEffect(() => () => cancelAnimationFrame(drag.current?.frame ?? 0), [])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (unplayed.current) {
      // A very quick tap. Play the last move first, then look at this one again.
      flushSync(unplayed.current)
      latest.current?.onPointerDown(event)
      return
    }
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
    input.clearShapes()
    if (selected && selected !== square) {
      const target = resolveTarget(selected, square)
      if (target) {
        event.preventDefault()
        play(selected, target)
        return
      }
    }
    if (!canPick(square)) {
      input.setSelected(null)
      if (premove) onPremove?.(null)
      return
    }
    const piece = pieces.find((entry) => entry.square === square && !entry.leaving)
    const target = layer.current?.querySelector<HTMLElement>(`[data-id="${piece?.id}"]`)
    if (!piece || !target) return
    event.preventDefault()
    if (premove) onPremove?.(null)
    element.setPointerCapture(event.pointerId)
    target.dataset['home'] = stand(piece)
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
      wasSelected: selected === square,
      frame: 0,
      hover: null,
      turn: around(piece.color),
    }
    input.setSelected(square)
    input.setCursor(square)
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
      state.element.style.transform = `translate3d(${x}px, ${y}px, 0)${state.turn}`
      const over = squareAt(state.x, state.y, state.rect)
      setHover(state, over ? (grid.current?.querySelector<HTMLElement>(`[data-sq="${over}"]`) ?? null) : null)
    })
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button === 2 && drawing.current && grid.current) {
      const { from, tone } = drawing.current
      drawing.current = null
      const to = squareAt(event.clientX, event.clientY, grid.current.getBoundingClientRect())
      if (to) input.toggleShape({ from, to, tone })
      return
    }
    const state = drag.current
    if (!state || event.pointerId !== state.pointer) return
    if (!state.moved) {
      drag.current = null
      if (state.wasSelected) input.setSelected(null)
      return
    }
    const over = squareAt(event.clientX, event.clientY, state.rect)
    const target = over && over !== state.from ? resolveTarget(state.from, over) : null
    // A premove is only a plan, so its piece goes home and waits.
    const planning = canPick(state.from) === 'premove'
    endDrag(!target || planning)
    if (target) play(state.from, target)
  }

  const onPointerCancel = () => {
    drawing.current = null
    endDrag(true)
  }

  // ---- Keyboard and screen readers ----

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    // Screen readers press a square without a pointer. Everything else was handled on pointer down.
    if (event.detail !== 0) return
    const square = (event.target as HTMLElement).closest<HTMLElement>('[data-sq]')?.dataset['sq'] as Square | undefined
    if (square) input.activate(square)
  }

  // ---- Drawing ----

  const interactive = Boolean(movable || premovable)
  const squareProps = (square: Square, x: number, y: number): SquareProps => {
    const { words, label: spoken } = input.stateOf(square)
    const inside = coordinates === 'inside'
    return {
      id: `${uid}-${square}`,
      square,
      label: spoken,
      state: words,
      rank: inside && x === 0 ? (square[1] as string) : '',
      file: inside && y === 7 ? (square[0] as string) : '',
      focusable: interactive && square === cursor,
      selected: selected === square,
    }
  }

  const allShapes = useMemo(() => [...shapes, ...drawn], [shapes, drawn])

  // A checkmated king falls away from the piece that got it, but never off the edge of the board.
  const fallen = (square: Square): 'left' | 'right' | undefined => {
    if (!mate || square !== check) return undefined
    const king = cellOf(square, orientation).x
    const from = lastMove ? cellOf(lastMove.to, orientation).x : king
    const right = king === 0 || (king !== 7 && from <= king)
    // To a king that stands upside down, left is right.
    return right === (board.get(square)?.color === turned) ? 'left' : 'right'
  }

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
          onKeyDown={interactive ? (event) => input.onKeyDown(event, focusSquare) : undefined}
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
          <MoveMarks from={selected} type={selected ? board.get(selected)?.type : undefined} moves={reach} orientation={orientation} />
          {coins?.map(({ square, taken }) => (
            <span key={square} className="board-coin" data-taken={taken || undefined} style={{ transform: place(square, orientation) }} aria-hidden="true">
              <img src="/menu/medal.webp" alt="" draggable={false} />
            </span>
          ))}
          <div className="board-pieces" ref={layer} aria-hidden="true">
            {pieces.map((piece) => (
              <BoardPiece
                key={piece.id}
                piece={piece}
                transform={stand(piece)}
                picked={selected === piece.square && !piece.leaving}
                threat={selected && !piece.leaving && reach.some((move) => move.takes && move.square === piece.square) ? farFrom(selected, piece.square) : 0}
                fallen={piece.leaving ? undefined : fallen(piece.square)}
              />
            ))}
          </div>
          {allShapes.length > 0 && <Shapes shapes={allShapes} orientation={orientation} />}
          {badge && <BadgeMark key={`${badge.square}${badge.kind}`} badge={badge} orientation={orientation} />}
          {promotion && (
            <PromotionPicker
              color={board.get(promotion.from)?.color ?? input.turn}
              from={cellOf(promotion.to, orientation).y === 0 ? 'top' : 'bottom'}
              turned={Boolean(around(board.get(promotion.from)?.color))}
              style={{ left: `${cellOf(promotion.to, orientation).x * 12.5}%` }}
              onPick={(piece) => commit(promotion.from, promotion.to, piece)}
              onCancel={input.cancelPromotion}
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
      <MoveMark kind={badge.kind} />
    </span>
  )
}
