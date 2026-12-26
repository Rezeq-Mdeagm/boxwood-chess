import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { LEVELS } from '../engine/levels.ts'
import type { Outcome } from '../core/index.ts'
import { gameStats, total, winShare } from '../progress/game-stats.ts'
import type { OpeningRow, Tally } from '../progress/game-stats.ts'
import { useDays } from '../progress/today.ts'
import { dayNumber } from '../puzzles/library.ts'
import { usePuzzles } from '../puzzles/puzzle-store.ts'
import { navigate } from '../router.tsx'
import type { SavedGame } from '../state/archive.ts'
import { emptyRecord, useStats } from '../state/stats.ts'
import { Box, Button } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
import { RatingGraph } from '../ui/RatingGraph.tsx'

const percent = (share: number): string => `${Math.round(share * 100)}%`
const average = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length

/** Won, drawn and lost as one bar, with the numbers under it. */
const ResultBar = ({ entry }: { entry: Tally }) => (
  <span className="result-bar" aria-hidden="true">
    {(['win', 'draw', 'loss'] as const).map((kind) => entry[kind] > 0 && <i key={kind} data-kind={kind} style={{ flexGrow: entry[kind] }} />)}
  </span>
)

const say = ({ win, draw, loss }: Tally): string => `${win} won, ${draw} drawn, ${loss} lost`

export const Statistics = ({ games }: { games: SavedGame[] | null }) => {
  const stats = useMemo(() => gameStats(games ?? []), [games])
  const puzzles = usePuzzles()
  const online = useMemo(
    () => (games ?? []).filter((game) => game.mode === 'online' && game.rating !== undefined).map((game) => ({ at: game.updatedAt, rating: game.rating as number })).reverse(),
    [games],
  )
  const accuracy = stats.accuracy.slice(-20)
  return (
    <div className="stats">
      <Box className="stack" data-gap="large">
        <h2>Your games</h2>
        {games && !stats.played ? (
          <>
            <p>Finish a game against the computer or online, and this page starts to fill.</p>
            <Button kind="primary" onClick={() => navigate('/computer')}>
              Play a game
            </Button>
          </>
        ) : (
          <>
            <dl className="record-facts">
              <Fact name="games" value={stats.played} />
              <Fact name="points won" value={stats.played ? percent(winShare(stats)) : '–'} />
              <Fact name="best run of wins" value={stats.bestRun} />
              <Fact name="accuracy" value={accuracy.length ? `${Math.round(average(accuracy.map((point) => point.rating)))}%` : '–'} />
            </dl>
            <div className="sides">
              {([['All games', stats], ['With White', stats.white], ['With Black', stats.black]] as const).map(([name, entry]) => (
                <div key={name}>
                  <p>
                    <strong>{name}</strong>
                    <span className="muted small">{say(entry)}</span>
                  </p>
                  <ResultBar entry={entry} />
                </div>
              ))}
            </div>
            {!accuracy.length && stats.played > 0 && <p className="muted small">Review a game to see how accurate your moves are.</p>}
          </>
        )}
      </Box>
      <Fortnight games={games ?? []} />
      {stats.openings.w.length + stats.openings.b.length > 0 && (
        <Box className="stack" data-gap="large">
          <h2>Your openings</h2>
          <OpeningTable title="With White" rows={stats.openings.w} />
          <OpeningTable title="With Black" rows={stats.openings.b} />
        </Box>
      )}
      {stats.endings.length > 0 && (
        <Box>
          <h2>How your games end</h2>
          <table className="results">
            <thead>
              <tr>
                <th scope="col">Ending</th>
                <th scope="col">Won</th>
                <th scope="col">Drawn</th>
                <th scope="col">Lost</th>
              </tr>
            </thead>
            <tbody>
              {stats.endings.map((entry) => (
                <tr key={entry.reason}>
                  <th scope="row">{ENDINGS[entry.reason]}</th>
                  <td>{entry.win}</td>
                  <td>{entry.draw}</td>
                  <td>{entry.loss}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      )}
      {(accuracy.length > 1 || puzzles.history.length > 1 || online.length > 1) && (
        <Box className="stack" data-gap="large">
          <h2>Over time</h2>
          {accuracy.length > 1 && <RatingGraph points={stats.accuracy} label="Accuracy in reviewed games" unit="game" />}
          {online.length > 1 && <RatingGraph points={online} label="Online rating" unit="game" />}
          {puzzles.history.length > 1 && <RatingGraph points={puzzles.history} label="Puzzle rating" unit="puzzle" />}
        </Box>
      )}
      <LevelResults />
    </div>
  )
}

const Fact = ({ name, value }: { name: string; value: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>
      <Medal value={value as string | number} />
    </dd>
  </div>
)

/** The last two weeks, one column a day. Games and puzzles have a row each, because they come in very different numbers. */
const Fortnight = ({ games }: { games: readonly SavedGame[] }) => {
  const puzzles = usePuzzles((state) => state.days)
  const log = useDays((state) => state.days)
  const today = dayNumber()
  const days = Array.from({ length: 14 }, (_, index) => today - 13 + index)
  const finished = new Map<number, number>()
  for (const game of games) if (game.outcome && game.mode !== 'import') finished.set(dayNumber(game.updatedAt), (finished.get(dayNumber(game.updatedAt)) ?? 0) + 1)
  const rows = [
    { name: 'Games', values: days.map((day) => Math.max(finished.get(day) ?? 0, log[day]?.games ?? 0)) },
    { name: 'Puzzles solved', values: days.map((day) => puzzles[day]?.[0] ?? 0) },
  ]
  const nameOf = (day: number) => new Date(day * 86_400_000).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
  return (
    <Box className="stack" data-gap="large">
      <h2>The last two weeks</h2>
      {rows.map(({ name, values }) => {
        const most = Math.max(...values)
        return (
          <figure className="days" key={name}>
            <figcaption>
              <strong>{name}</strong>
              <span className="muted small">
                {values.reduce((sum, value) => sum + value, 0)} in all{most ? `, ${most} on the best day` : ''}
              </span>
            </figcaption>
            <ol>
              {values.map((value, index) => (
                <li key={days[index]} title={`${nameOf(days[index] as number)}: ${value}`}>
                  <i style={{ height: `${most ? (value / most) * 100 : 0}%` }} data-none={!value || undefined} />
                  <span className="visually-hidden">
                    {nameOf(days[index] as number)}: {value}
                  </span>
                </li>
              ))}
            </ol>
          </figure>
        )
      })}
      <p className="days-scale muted small" aria-hidden="true">
        <span>{new Date((days[0] as number) * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>
        <span>Today</span>
      </p>
    </Box>
  )
}

const OpeningTable = ({ title, rows }: { title: string; rows: readonly OpeningRow[] }) =>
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
              <span className="visually-hidden">{say(row)}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : null

const ENDINGS: Record<Outcome['reason'], string> = {
  checkmate: 'Checkmate',
  stalemate: 'Stalemate',
  'insufficient-material': 'Too few pieces',
  threefold: 'Repetition',
  'fifty-moves': 'Fifty-move rule',
  timeout: 'Time ran out',
  'timeout-insufficient': 'Time, too few pieces',
  resignation: 'Resignation',
  agreement: 'Agreed draw',
  abandoned: 'Someone left',
  aborted: 'Canceled',
  'both-left': 'Both left',
  imported: 'Imported',
}

const LevelResults = () => {
  const records = useStats((state) => state.levels)
  return (
    <section className="box" aria-labelledby="levels-title">
      <h2 id="levels-title">Against the computer</h2>
      <table className="results">
        <thead>
          <tr>
            <th scope="col">Level</th>
            <th scope="col">Won</th>
            <th scope="col">Drawn</th>
            <th scope="col">Lost</th>
            <td />
          </tr>
        </thead>
        <tbody>
          {LEVELS.map((level) => {
            const record = { ...emptyRecord(), ...records[level.id] }
            return (
              <tr key={level.id} data-none={!total(record) || undefined}>
                <th scope="row">
                  <img src={`/menu/level-${level.id}.webp`} width={480} height={655} alt="" loading="lazy" />
                  <span>{level.id}</span> {level.name}
                </th>
                <td>{record.win}</td>
                <td>{record.draw}</td>
                <td>{record.loss}</td>
                <td className="results-bar">
                  <ResultBar entry={record} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
