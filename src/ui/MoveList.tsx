import { ChevronLeft, ChevronRight } from 'lucide-react'
import { memo, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { PlayedMove } from '../core/index.ts'
import { IconButton } from './controls.tsx'
import './move-list.css'

export type MoveTag = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

interface MoveListProps {
  moves: readonly PlayedMove[]
  /** Half-moves shown on the board: 0 is the starting position. */
  current: number
  live: boolean
  onView: (ply: number | null) => void
  startsWithBlack?: boolean
  firstNumber?: number
  tags?: readonly (MoveTag | null)[]
  /** What the button back to the latest position says. */
  liveLabel?: string
  empty?: ReactNode
}

const TAG_MARKS: Partial<Record<MoveTag, string>> = { inaccuracy: '?!', mistake: '?', blunder: '??' }

/** The moves in standard notation: a strip on phones, two columns on wide screens. */
export const MoveList = memo(function MoveList({
  moves,
  current,
  live,
  onView,
  startsWithBlack = false,
  firstNumber = 1,
  tags,
  liveLabel = 'Return to game',
  empty = 'No moves yet',
}: MoveListProps) {
  const scroller = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const list = scroller.current
    const active = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!list) return
    if (!active) {
      list.scrollTo({ left: 0, top: 0 })
      return
    }
    // Scroll the list only. scrollIntoView would also move the page.
    const box = list.getBoundingClientRect()
    const item = active.getBoundingClientRect()
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    list.scrollTo({
      left: list.scrollLeft + item.left - box.left - box.width / 2 + item.width / 2,
      top: list.scrollTop + item.top - box.top - box.height / 2 + item.height / 2,
      behavior,
    })
  }, [current, moves.length])

  const rows = useMemo(() => {
    const result: { number: number; white: number | null; black: number | null }[] = []
    let index = 0
    let number = firstNumber
    if (startsWithBlack && moves.length) {
      result.push({ number, white: null, black: 0 })
      index = 1
      number += 1
    }
    for (; index < moves.length; index += 2, number += 1) {
      result.push({ number, white: index, black: index + 1 < moves.length ? index + 1 : null })
    }
    return result
  }, [moves.length, startsWithBlack, firstNumber])

  const cell = (index: number | null) => {
    if (index === null) return <span className="move move-gap">…</span>
    const move = moves[index]
    if (!move) return null
    const tag = tags?.[index]
    return (
      <button
        type="button"
        className="move"
        data-tag={tag ?? undefined}
        aria-current={index + 1 === current ? 'true' : undefined}
        onClick={() => onView(index + 1)}
      >
        {move.san}
        {tag && TAG_MARKS[tag] && <b>{TAG_MARKS[tag]}</b>}
        {tag && <span className="visually-hidden">, {tag}</span>}
      </button>
    )
  }

  return (
    <div className="moves">
      <IconButton label="Previous move" disabled={current <= 0} onClick={() => onView(current - 1)}>
        <ChevronLeft aria-hidden="true" />
      </IconButton>
      {rows.length ? (
        <ol className="moves-list" ref={scroller} aria-label="Moves" tabIndex={-1}>
          {rows.map((row) => (
            <li key={row.number}>
              <span className="move-number">{row.number}.</span>
              {cell(row.white)}
              {row.black !== null && cell(row.black)}
            </li>
          ))}
        </ol>
      ) : (
        <p className="moves-empty muted">{empty}</p>
      )}
      <IconButton label="Next move" disabled={current >= moves.length} onClick={() => onView(current + 1)}>
        <ChevronRight aria-hidden="true" />
      </IconButton>
      {!live && (
        <button type="button" className="btn moves-live" data-kind="primary" onClick={() => onView(null)}>
          {liveLabel}
        </button>
      )}
    </div>
  )
})
