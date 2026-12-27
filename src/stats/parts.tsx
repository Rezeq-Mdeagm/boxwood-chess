import { MOVE_LABELS } from '../core/index.ts'
import type { MoveLabel } from '../core/index.ts'
import { MARKS } from '../board/marks.ts'
import { MoveMark } from '../board/MoveMark.tsx'
import { total, winShare } from '../progress/game-stats.ts'
import type { OpeningRow, Tally } from '../progress/game-stats.ts'
import { Medal } from '../ui/Medal.tsx'
import { RatingGraph } from '../ui/RatingGraph.tsx'
import type { RatingPoint } from '../ui/RatingGraph.tsx'
import { percent, sayTally } from './numbers.ts'
import './stats.css'

// Pieces of statistics that look the same on your own page and on someone else's.

/** Won, drawn and lost as one bar. The words next to it say the same. */
export const ResultBar = ({ entry }: { entry: Tally }) => (
  <span className="result-bar" aria-hidden="true">
    {(['win', 'draw', 'loss'] as const).map((kind) => entry[kind] > 0 && <i key={kind} data-kind={kind} style={{ flexGrow: entry[kind] }} />)}
  </span>
)

export const ResultRows = ({ rows }: { rows: readonly (readonly [string, Tally])[] }) => (
  <div className="sides">
    {rows.map(([name, entry]) => (
      <div key={name}>
        <p>
          <strong>{name}</strong>
          <span className="muted small">{sayTally(entry)}</span>
        </p>
        <ResultBar entry={entry} />
      </div>
    ))}
  </div>
)

export const MedalFact = ({ name, value }: { name: string; value: number | string }) => (
  <div>
    <dt>{name}</dt>
    <dd>
      <Medal value={value} />
    </dd>
  </div>
)

/** Every kind of move, from the finest to the worst, with how often it was played. */
export const MoveTable = ({ labels }: { labels: Record<MoveLabel, number> }) => {
  const all = MOVE_LABELS.reduce((sum, label) => sum + labels[label], 0)
  const most = Math.max(...MOVE_LABELS.map((label) => labels[label]))
  if (!all) return null
  return (
    <>
      <span className="move-strip" aria-hidden="true">
        {MOVE_LABELS.map((label) => labels[label] > 0 && <i key={label} style={{ flexGrow: labels[label], background: MARKS[label].color }} />)}
      </span>
      <ul className="move-kinds">
        {MOVE_LABELS.map((label) => {
          const { name, meaning, color } = MARKS[label]
          const share = labels[label] / all
          return (
            <li key={label} data-none={!labels[label] || undefined}>
              <MoveMark kind={label} />
              <span className="move-kind-name">
                <strong>{name}</strong>
                <small>{meaning}</small>
              </span>
              <span className="move-kind-count">
                <strong>{labels[label]}</strong>
                <small>{share > 0 && share < 0.01 ? 'under 1%' : percent(share)}</small>
              </span>
              <span className="move-kind-bar" aria-hidden="true">
                <i style={{ width: `${most ? (labels[label] / most) * 100 : 0}%`, background: color }} />
              </span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** The openings someone plays most, with how well they go. */
export const OpeningTable = ({ title, rows }: { title: string; rows: readonly OpeningRow[] }) =>
  rows.length ? (
    <table className="results openings-table">
      <thead>
        <tr>
          <th scope="col">{title}</th>
          <th scope="col">Games</th>
          <th scope="col">Points</th>
          <td />
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 6).map((row) => (
          <tr key={row.name}>
            <th scope="row">{row.name}</th>
            <td>{total(row)}</td>
            <td>{percent(winShare(row))}</td>
            <td className="results-bar">
              <ResultBar entry={row} />
              <span className="visually-hidden">{sayTally(row)}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : null

const MONTH = 30 * 86_400_000

/** How far a rating has come in the last 30 days. Null with nothing to compare. */
export const lately = (points: readonly RatingPoint[], now = Date.now()): number | null => {
  const last = points.at(-1)
  if (!last || points.length < 2) return null
  const before = [...points].reverse().find((point) => point.at < now - MONTH) ?? points[0]
  return before && last.at > now - MONTH ? last.rating - before.rating : null
}

/** One rating: where it stands, its best, how it moves and the whole way there. */
export const RatingCard = ({ title, now, points, best, count, unit }: { title: string; now: number; points: readonly RatingPoint[]; best: number; count: string; unit: string }) => {
  const change = lately(points)
  return (
    <>
      <div className="rating-now">
        <Medal value={now} />
        <div>
          <h2>{title}</h2>
          <p>
            {change !== null && change !== 0 && (
              <strong className={change > 0 ? 'rating-up' : 'rating-down'}>
                {change > 0 ? 'Up' : 'Down'} {Math.abs(change)} in 30 days.{' '}
              </strong>
            )}
            {change === 0 && 'Steady in the last 30 days. '}
            Best {best}, {count}.
          </p>
        </div>
      </div>
      {points.length > 1 && <RatingGraph points={points} label="Over time" unit={unit} />}
    </>
  )
}
