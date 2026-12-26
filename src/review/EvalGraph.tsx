import { memo, useMemo, useState } from 'react'
import { MoveMark } from '../board/MoveMark.tsx'
import { formatScore, isSlip, spokenScore, winChance } from '../core/index.ts'
import type { Judged, MoveLabel, PlayedMove } from '../core/index.ts'
import './eval-graph.css'

const HEIGHT = 100

/** The moments worth finding again: everything that went wrong, and everything special. */
const worthShowing = (label: MoveLabel | null): label is MoveLabel => isSlip(label) || label === 'brilliant' || label === 'great'

/**
 * The game as one picture: the pale part is White's chance of winning after each move.
 * A slider lies over it, so tapping, dragging and the arrow keys all jump to a move.
 */
export const EvalGraph = memo(function EvalGraph({
  judged,
  labels,
  moves,
  ply,
  nameOf,
  onView,
}: {
  judged: readonly (Judged | null)[]
  labels: readonly (MoveLabel | null)[]
  moves: readonly PlayedMove[]
  ply: number
  /** "12. Nf3" for the position after a number of half-moves. */
  nameOf: (ply: number) => string
  onView: (ply: number) => void
}) {
  const [hover, setHover] = useState<number | null>(null)
  const last = Math.max(1, judged.length - 1)
  const known = judged.findIndex((entry) => !entry)
  const until = (known < 0 ? judged.length : known) - 1

  const area = useMemo(() => {
    if (until < 0) return ''
    const points = judged.slice(0, until + 1).map((entry, index) => {
      const share = entry ? winChance(entry.score) : 0.5
      return `${((index / last) * 1000).toFixed(1)} ${((1 - share) * HEIGHT).toFixed(1)}`
    })
    return `M0 ${HEIGHT}L${points.join('L')}L${((until / last) * 1000).toFixed(1)} ${HEIGHT}Z`
  }, [judged, last, until])

  const here = judged[ply]
  const pointed = hover === null ? null : judged[hover]
  return (
    <div
      className="graph"
      onPointerMove={(event) => {
        if (event.pointerType !== 'mouse') return
        const box = (event.currentTarget.firstElementChild as HTMLElement).getBoundingClientRect()
        setHover(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))))
      }}
      onPointerLeave={() => setHover(null)}
    >
      <div className="graph-plot">
        <svg viewBox={`0 0 1000 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <rect className="graph-dark" width={(Math.max(0, until) / last) * 1000} height={HEIGHT} />
          <path className="graph-pale" d={area} />
          <line className="graph-even" x1="0" x2="1000" y1={HEIGHT / 2} y2={HEIGHT / 2} />
        </svg>
        {labels.map((label, index) => {
          const after = judged[index + 1]
          return worthShowing(label) && after ? (
            <span key={index} className="graph-slip" style={{ left: `${((index + 1) / last) * 100}%`, top: `${(1 - winChance(after.score)) * 100}%` }}>
              <MoveMark kind={label} />
            </span>
          ) : null
        })}
        {hover !== null && hover !== ply && <span className="graph-line" data-hover="" style={{ left: `${(hover / last) * 100}%` }} />}
        <span className="graph-line" style={{ left: `${(ply / last) * 100}%` }}>
          {here && <b style={{ top: `${(1 - winChance(here.score)) * 100}%` }} />}
        </span>
      </div>
      {hover !== null && pointed && (
        <span className="graph-tip" data-right={hover > last / 2 || undefined} aria-hidden="true">
          <strong>{formatScore(pointed.score)}</strong> {nameOf(hover)}
        </span>
      )}
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={ply}
        aria-label="Position in the game"
        aria-valuetext={`${nameOf(ply)}${here ? `. ${spokenScore(here.score)}` : ''}`}
        disabled={!moves.length}
        onChange={(event) => onView(Number(event.target.value))}
      />
    </div>
  )
})
