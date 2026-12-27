import { useEffect, useRef } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { PIECE_NAMES, PROMOTION_PIECES, colorName } from '../core/index.ts'
import type { Color, PromotionPiece } from '../core/index.ts'

/** Offers the four pieces a pawn can become. It works with a finger, a mouse, arrow keys or by typing q, r, b or n. */
export const PromotionPicker = ({
  color,
  from,
  turned = false,
  style,
  onPick,
  onCancel,
}: {
  color: Color
  from: 'top' | 'bottom' | 'middle'
  /** The player who picks sits across the table. */
  turned?: boolean
  style?: CSSProperties
  onPick: (piece: PromotionPiece) => void
  onCancel: () => void
}) => {
  const list = useRef<HTMLDivElement>(null)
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
        data-from={from}
        data-turned={turned || undefined}
        style={style}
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
