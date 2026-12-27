import { useMemo, useState } from 'react'
import { LEVELS } from '../engine/levels.ts'
import type { Outcome } from '../core/index.ts'
import { useAccount } from '../online/account-state.ts'
import { useIdentity } from '../online/identity.ts'
import { allJudged, gameStats, total, winShare } from '../progress/game-stats.ts'
import type { GameStats, OpeningRow } from '../progress/game-stats.ts'
import { useDays } from '../progress/today.ts'
import { CATEGORIES } from '../puzzles/categories.ts'
import { CategoryIcon } from '../puzzles/category-icons.tsx'
import { dayNumber } from '../puzzles/library.ts'
import { successRate, usePuzzles } from '../puzzles/puzzle-store.ts'
import { needsReview, reviewAll, stopReviews, useReviewQueue } from '../review/queue.ts'
import { navigate, usePath } from '../router.tsx'
import type { SavedGame } from '../state/archive.ts'
import { useSettings } from '../state/settings.ts'
import { emptyRecord, useStats } from '../state/stats.ts'
import { MedalFact, MoveTable, RatingCard, ResultBar, ResultRows, average, percent, sayTally } from '../stats/parts.tsx'
import { Box, Button, Choices } from '../ui/controls.tsx'
import { RatingGraph } from '../ui/RatingGraph.tsx'
import { SubTabs } from '../ui/SubTabs.tsx'

const SECTIONS = [
  { id: 'results', name: 'Results' },
  { id: 'moves', name: 'Moves' },
  { id: 'rating', name: 'Rating' },
  { id: 'puzzles', name: 'Puzzles' },
] as const

export const Statistics = ({ games }: { games: SavedGame[] | null }) => {
  const stats = useMemo(() => gameStats(games ?? []), [games])
  const path = usePath().split('/')[3]
  const open = SECTIONS.find((section) => section.id === path)?.id ?? 'results'
  return (
    <div className="stats-page">
      <SubTabs id="stats" label="Kinds of statistics" tabs={SECTIONS} open={open} onPick={(id) => navigate(id === 'results' ? '/profile/stats' : `/profile/stats/${id}`, { replace: true })} />
      <div id="stats-panel" role="tabpanel" aria-labelledby={`stats-${open}`} className="stats">
        {open === 'moves' ? <Moves games={games} stats={stats} /> : open === 'rating' ? <Ratings games={games} /> : open === 'puzzles' ? <PuzzleNumbers /> : <Games games={games} stats={stats} />}
      </div>
    </div>
  )
}

const Games = ({ games, stats }: { games: SavedGame[] | null; stats: GameStats }) => (
  <>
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
            <MedalFact name="games" value={stats.played} />
            <MedalFact name="points won" value={stats.played ? percent(winShare(stats)) : '–'} />
            <MedalFact name="best run of wins" value={stats.bestRun} />
            <MedalFact name="accuracy" value={stats.accuracy.length ? percent(average(stats.accuracy.slice(-20).map((point) => point.rating)) / 100) : '–'} />
          </dl>
          <ResultRows
            rows={[
              ['All games', stats],
              ['With White', stats.white],
              ['With Black', stats.black],
            ]}
          />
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
    <LevelResults />
  </>
)

type Rivals = 'all' | 'computer' | 'online'

/** How many brilliant, good and bad moves you play, from every reviewed game. */
const Moves = ({ games, stats }: { games: SavedGame[] | null; stats: GameStats }) => {
  const [rivals, setRivals] = useState<Rivals>('all')
  const reviewGames = useSettings((state) => state.reviewGames)
  const both = stats.judged.computer.games > 0 && stats.judged.online.games > 0
  const judged = both && rivals !== 'all' ? stats.judged[rivals] : allJudged(stats)
  const moves = Object.values(judged.labels).reduce((sum, count) => sum + count, 0)
  const with_ = (color: 'w' | 'b') => judged.accuracy.filter((point) => point.color === color).map((point) => point.rating)
  const exact = (values: readonly number[]) => (values.length ? percent(average(values) / 100) : '–')
  const queue = useReviewQueue()
  const open = (games ?? []).filter(needsReview).length
  const waiting = queue.waiting.length > 0 || open > 0
  return (
    <>
      {waiting && <ReviewQueue open={open} />}
      <Box className="stack" data-gap="large">
        <h2>Your moves</h2>
        {both && (
          <Choices
            legend="Games against"
            hideLegend
            options={[
              { value: 'all', label: 'All games' },
              { value: 'computer', label: 'Computer' },
              { value: 'online', label: 'People' },
            ]}
            value={rivals}
            onChange={setRivals}
            minWidth={96}
          />
        )}
        {moves > 0 ? (
          <>
            <MoveTable labels={judged.labels} />
            <p className="muted small">
              {moves} moves of yours, from {judged.games === 1 ? 'one reviewed game' : `${judged.games} reviewed games`}.
              {!waiting && reviewGames && ' New games are added by themselves once they end.'}
            </p>
          </>
        ) : (
          <p>Once a game has been reviewed, every move of yours is counted here: brilliant, great, good, and the ones that went wrong.</p>
        )}
      </Box>
      {judged.accuracy.length > 0 && (
        <Box className="stack" data-gap="large">
          <h2>Accuracy</h2>
          <dl className="record-facts" data-three="">
            <MedalFact name="all moves" value={exact(judged.accuracy.map((point) => point.rating))} />
            <MedalFact name="with White" value={exact(with_('w'))} />
            <MedalFact name="with Black" value={exact(with_('b'))} />
          </dl>
          {judged.accuracy.length > 1 && <RatingGraph points={judged.accuracy} label="Game by game" unit="game" measure="Accuracy" limit={100} />}
        </Box>
      )}
    </>
  )
}

/** Goes through the games that nobody has looked at yet, while you do something else. */
const ReviewQueue = ({ open }: { open: number }) => {
  const { waiting, done, share } = useReviewQueue()
  const all = waiting.length + done
  return (
    <Box className="review-queue stats-wide">
      <h2>{waiting.length ? 'Reviewing your games' : `${open} ${open === 1 ? "game hasn't" : "games haven't"} been reviewed`}</h2>
      {waiting.length ? (
        <>
          <label className="field">
            <span className="field-label" role="status">
              Game {done + 1} of {all}
            </span>
            <progress className="progress" max={all} value={done + share} />
          </label>
          <p className="muted small">You can leave this page. It waits while you play, and goes on by itself.</p>
          <Button onClick={stopReviews}>Stop</Button>
        </>
      ) : (
        <>
          <p>The engine looks at every move, so it can be counted here. A game takes about 20 seconds, and you can do something else meanwhile.</p>
          <Button kind="primary" onClick={() => void reviewAll()}>
            {open === 1 ? 'Review it' : 'Review them all'}
          </Button>
        </>
      )}
    </Box>
  )
}

const longDate = (at: number) => new Date(at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

const Ratings = ({ games }: { games: SavedGame[] | null }) => {
  const puzzles = usePuzzles()
  const me = useIdentity((state) => state.me)
  const signedIn = useAccount((state) => state.username !== null && !state.ended)
  const online = useMemo(
    () => (games ?? []).filter((game) => game.mode === 'online' && game.rating !== undefined).map((game) => ({ at: game.updatedAt, rating: game.rating as number })).reverse(),
    [games],
  )
  const now = me?.ratedGames ? me.rating : online.at(-1)?.rating
  const first = Math.min(...(games ?? []).map((game) => game.createdAt), signedIn && me?.joined ? me.joined : Infinity)
  return (
    <>
      <Box className="stack" data-gap="large">
        {now !== undefined ? (
          <RatingCard title="Online rating" now={now} points={online} best={Math.max(now, ...online.map((point) => point.rating))} count={`${Math.max(me?.ratedGames ?? 0, online.length)} rated games`} unit="game" />
        ) : (
          <>
            <h2>Online rating</h2>
            <p>It starts at 1200 and moves with every rated game: a quick match, or a rated challenge to a friend.</p>
            <Button kind="primary" onClick={() => navigate('/people')}>
              Play people
            </Button>
          </>
        )}
      </Box>
      <Box className="stack" data-gap="large">
        {puzzles.rated ? (
          <RatingCard title="Puzzle rating" now={puzzles.rating} points={puzzles.history} best={Math.max(puzzles.rating, ...puzzles.history.map((entry) => entry.rating))} count={`${puzzles.rated} rated puzzles`} unit="puzzle" />
        ) : (
          <>
            <h2>Puzzle rating</h2>
            <p>Solve a few rated puzzles, and their level follows yours.</p>
            <Button kind="primary" onClick={() => navigate('/puzzles/rated')}>
              Try a rated puzzle
            </Button>
          </>
        )}
      </Box>
      {Number.isFinite(first) && (
        <Box className="stats-wide">
          <p>{signedIn && me?.joined ? `You joined Boxwood on ${longDate(me.joined)}.` : `Your first saved game is from ${longDate(first)}.`}</p>
        </Box>
      )}
    </>
  )
}

const PuzzleNumbers = () => {
  const puzzles = usePuzzles()
  const tried = CATEGORIES.map((category) => ({ category, record: puzzles.categories[category.id] }))
    .flatMap(({ category, record }) => (record && record.tried >= 3 ? [{ category, record, rate: successRate(record) ?? 0 }] : []))
    .sort((a, b) => b.rate - a.rate || b.record.tried - a.record.tried)
  const lists = tried.length >= 6 ? ([['What you do best', tried.slice(0, 3)], ['Worth practicing', tried.slice(-3).reverse()]] as const) : tried.length ? ([['By category', tried]] as const) : []
  const all = puzzles.solved + puzzles.failed
  return (
    <>
      <Box className="stack" data-gap="large">
        <h2>Your puzzles</h2>
        {all ? (
          <dl className="record-facts">
            <MedalFact name="solved" value={puzzles.solved} />
            <MedalFact name="first try" value={percent(puzzles.solved / all)} />
            <MedalFact name="best rush" value={Math.max(puzzles.rushBest, puzzles.rushLongBest)} />
            <MedalFact name="best streak" value={puzzles.streakBest} />
          </dl>
        ) : (
          <p>Solve a few puzzles, and this page shows what you are good at.</p>
        )}
        <dl className="plain-facts">
          <div>
            <dt>Daily puzzle, days in a row</dt>
            <dd>{puzzles.bestStreak} at best</dd>
          </div>
          <div>
            <dt>Brilliant moves found</dt>
            <dd>{puzzles.brilliant}</dd>
          </div>
          <div>
            <dt>Tricky moves found</dt>
            <dd>{puzzles.tricky}</dd>
          </div>
        </dl>
        <Button onClick={() => navigate('/puzzles')}>Go to the puzzles</Button>
      </Box>
      {lists.length > 0 && (
        <Box className="stack" data-gap="large">
          {lists.map(([title, rows]) => (
            <div key={title}>
              <h2>{title}</h2>
              <ul className="kind-rows">
                {rows.map(({ category, record, rate }) => (
                  <li key={category.id}>
                    <CategoryIcon id={category.id} size={30} />
                    <strong>{category.name}</strong>
                    <span>
                      <strong>{percent(rate)}</strong> <span className="muted small">of {record.tried}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Box>
      )}
    </>
  )
}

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
              <span className="visually-hidden">{sayTally(row)}</span>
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
