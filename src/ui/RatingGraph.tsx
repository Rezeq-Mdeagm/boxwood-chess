import { useMemo, useState } from 'react'
import './rating-graph.css'

export interface RatingPoint {
  at: number
  rating: number
}

const day = (at: number, long = false): string =>
  new Date(at).toLocaleDateString('en-US', long ? { year: 'numeric', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' })

const niceStep = (span: number): number => [10, 20, 25, 50, 100, 200, 250, 500, 1000].find((step) => span / step <= 3) ?? 1000

/**
 * A rating over time. Every game or puzzle takes the same width, because progress comes from playing, not from waiting.
 * A slider lies over the graph, so a mouse, a finger and the arrow keys can all read it.
 */
export const RatingGraph = ({ points, label, unit, measure = 'Rating', limit = Infinity }: { points: readonly RatingPoint[]; label: string; unit: string; measure?: string; limit?: number }) => {
  const [at, setAt] = useState<number | null>(null)
  const last = points.length - 1
  const { low, high, ticks, line } = useMemo(() => {
    const values = points.map((point) => point.rating)
    const [min, max] = [Math.min(...values), Math.max(...values)]
    const step = niceStep(Math.max(20, max - min))
    const bottom = Math.floor((min - 4) / step) * step
    const top = Math.min(limit, Math.ceil((max + 4) / step) * step)
    const place = (value: number) => (1 - (value - bottom) / (top - bottom)) * 100
    return {
      low: bottom,
      high: top,
      ticks: Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, index) => bottom + index * step),
      line: points.map((point, index) => `${((index / Math.max(1, last)) * 1000).toFixed(1)} ${place(point.rating).toFixed(2)}`).join('L'),
    }
  }, [points, last, limit])
  const place = (value: number) => (1 - (value - low) / (high - low)) * 100
  const shown = points[at ?? last]
  const end = points[last]
  if (!shown || !end || points.length < 2) return null
  const index = at ?? last
  return (
    <figure className="rating">
      <figcaption>
        <strong>{label}</strong>
        <span aria-live="polite">
          <b>{shown.rating}</b> {day(shown.at, true)}
        </span>
      </figcaption>
      <div className="rating-frame">
        <div className="rating-ticks" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ top: `${place(tick)}%` }}>
              {tick}
            </span>
          ))}
        </div>
        <div className="rating-plot" onPointerLeave={() => setAt(null)}>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
            {ticks.map((tick) => (
              <line key={tick} className="rating-grid" x1="0" x2="1000" y1={place(tick)} y2={place(tick)} />
            ))}
            <path className="rating-area" d={`M0 100L${line}L1000 100Z`} />
            <path className="rating-line" d={`M${line}`} />
          </svg>
          {at !== null && <span className="rating-cross" style={{ left: `${(index / last) * 100}%` }} />}
          <span className="rating-dot" style={{ left: `${(index / last) * 100}%`, top: `${place(shown.rating)}%` }} />
          <input
            type="range"
            min={0}
            max={last}
            value={index}
            aria-label={`${label}, one ${unit} at a time`}
            aria-valuetext={`${shown.rating} on ${day(shown.at, true)}`}
            onChange={(event) => setAt(Number(event.target.value))}
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect()
              setAt(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))))
            }}
            onBlur={() => setAt(null)}
          />
        </div>
        <div className="rating-dates" aria-hidden="true">
          <span>{day(points[0]?.at ?? 0)}</span>
          <span>{day(end.at)}</span>
        </div>
      </div>
      <details>
        <summary>See the numbers</summary>
        <div className="rating-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">{measure}</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().slice(0, 100).map((point) => (
                <tr key={point.at}>
                  <td>{day(point.at, true)}</td>
                  <td>{point.rating}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
