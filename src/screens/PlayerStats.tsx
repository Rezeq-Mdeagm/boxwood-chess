import type { ReactNode } from 'react'
import { LEVELS } from '../engine/levels.ts'
import { CrownIcon } from '../menu/icons.tsx'
import { total, winShare } from '../progress/game-stats.ts'
import { TROPHIES, tierOf } from '../progress/trophies.ts'
import { TIER_NAMES } from '../puzzles/categories.ts'
import type { PlayerPage } from '../social/api.ts'
import type { PublicStats } from '../social/public-stats.ts'
import { percent } from '../stats/numbers.ts'
import { MedalFact, MoveTable, OpeningTable, RatingCard, ResultRows } from '../stats/parts.tsx'
import { Box } from '../ui/controls.tsx'
import { HEADS } from '../ui/LevelPicture.tsx'
import { RatingGraph } from '../ui/RatingGraph.tsx'
import { TrophyIcon } from './TrophyList.tsx'

// The sections of a player's page. The numbers from their own devices have been checked for form, not for truth.

interface Of {
  page: PlayerPage
  stats: PublicStats | null
}

const some = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`

const NotYet = ({ children }: { children: ReactNode }) => (
  <Box className="stats-wide">
    <p>{children}</p>
  </Box>
)

export const ResultsOf = ({ page, stats }: Of) => {
  const online = page.record && total(page.record) ? page.record : null
  const all = stats?.games.all
  const played = all ? total(all) : 0
  if (!played && !online) return <NotYet>{page.me ? 'You have' : `${page.username} has`} no finished games yet.</NotYet>
  const crowns = LEVELS.filter((level) => (stats?.levels[level.id]?.win ?? 0) > 0)
  return (
    <>
      <Box className="stack" data-gap="large">
        <h2>All games</h2>
        {all && played > 0 ? (
          <>
            <dl className="record-facts">
              <MedalFact name="games" value={played} />
              <MedalFact name="points won" value={percent(winShare(all))} />
              <MedalFact name="best run of wins" value={stats.games.bestRun} />
              <MedalFact name="accuracy" value={stats.moves.accuracy === null ? '–' : `${stats.moves.accuracy}%`} />
            </dl>
            <ResultRows
              rows={[
                ['All games', all],
                ['With White', stats.games.white],
                ['With Black', stats.games.black],
              ]}
            />
          </>
        ) : (
          <p className="muted">Games against the computer show up after the next visit.</p>
        )}
        {online && <ResultRows rows={[['Against people', online]]} />}
      </Box>
      {crowns.length > 0 && (
        <Box>
          <h2>Beaten opponents</h2>
          <ul className="crowns">
            {LEVELS.map((level) => {
              const won = crowns.includes(level)
              return (
                <li key={level.id} data-won={won || undefined} style={{ ['--head' as string]: HEADS[level.id - 1] }}>
                  <CrownIcon size={18} />
                  <img src={`/menu/level-${level.id}.webp`} width={480} height={655} alt="" loading="lazy" />
                  <span>
                    {level.name}
                    <span className="visually-hidden">{won ? ', beaten' : ', not beaten yet'}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </Box>
      )}
      {stats && stats.openings.w.length + stats.openings.b.length > 0 && (
        <Box className="stack" data-gap="large">
          <h2>Openings</h2>
          <OpeningTable title="With White" rows={stats.openings.w} />
          <OpeningTable title="With Black" rows={stats.openings.b} />
        </Box>
      )}
    </>
  )
}

export const MovesOf = ({ page, stats }: Of) => {
  const moves = stats ? Object.values(stats.moves.labels).reduce((sum, count) => sum + count, 0) : 0
  if (!stats || !moves) return <NotYet>{page.me ? 'None of your games has' : `None of ${page.username}'s games has`} been reviewed yet. After that, every move is counted here by how good it was.</NotYet>
  const { accuracy, white, black, lately, games } = stats.moves
  const said = (value: number | null) => (value === null ? '–' : `${value}%`)
  return (
    <>
      <Box className="stack" data-gap="large">
        <h2>Kinds of moves</h2>
        <MoveTable labels={stats.moves.labels} />
        <p className="muted small">
          {some(moves, 'move')} from {some(games, 'reviewed game')}.
        </p>
      </Box>
      {accuracy !== null && (
        <Box className="stack" data-gap="large">
          <h2>Accuracy</h2>
          <dl className="record-facts" data-three="">
            <MedalFact name="all moves" value={said(accuracy)} />
            <MedalFact name="with White" value={said(white)} />
            <MedalFact name="with Black" value={said(black)} />
          </dl>
          {lately.length > 1 && <RatingGraph points={lately} label="Latest games" unit="game" measure="Accuracy" limit={100} />}
        </Box>
      )}
    </>
  )
}

export const RatingsOf = ({ page, stats }: Of) => {
  const online = (page.history ?? []).map(([at, rating]) => ({ at, rating }))
  const rated = page.rated_games ?? 0
  const puzzles = stats?.puzzles
  return (
    <>
      <Box className="stack" data-gap="large">
        {rated > 0 && page.rating !== null ? (
          <RatingCard title="Online rating" now={page.rating} points={online} best={Math.max(page.rating, ...online.map((point) => point.rating))} count={some(rated, 'rated game')} unit="game" />
        ) : (
          <>
            <h2>Online rating</h2>
            <p>No rated games yet. Everyone starts at 1200.</p>
          </>
        )}
      </Box>
      <Box className="stack" data-gap="large">
        {puzzles?.rated ? (
          <RatingCard title="Puzzle rating" now={puzzles.rating} points={puzzles.history} best={Math.max(puzzles.best, puzzles.rating)} count={some(puzzles.rated, 'rated puzzle')} unit="puzzle" />
        ) : (
          <>
            <h2>Puzzle rating</h2>
            <p>No rated puzzles yet.</p>
          </>
        )}
      </Box>
    </>
  )
}

export const PuzzlesOf = ({ page, stats }: Of) => {
  const puzzles = stats?.puzzles
  const tried = puzzles ? puzzles.solved + puzzles.failed : 0
  const won = stats ? TROPHIES.flatMap((trophy) => (stats.trophies.won[trophy.id] ? [{ trophy, step: stats.trophies.won[trophy.id] as number }] : [])) : []
  if (!stats || (!tried && !won.length)) return <NotYet>{page.me ? 'You have' : `${page.username} has`} no puzzles or trophies to show yet.</NotYet>
  return (
    <>
      {puzzles && tried > 0 && (
        <Box className="stack" data-gap="large">
          <h2>Puzzles</h2>
          <dl className="record-facts">
            <MedalFact name="solved" value={puzzles.solved} />
            <MedalFact name="first try" value={percent(puzzles.solved / tried)} />
            <MedalFact name="best rush" value={puzzles.rush} />
            <MedalFact name="best streak" value={puzzles.streak} />
          </dl>
          <dl className="plain-facts">
            <div>
              <dt>Daily puzzle, days in a row</dt>
              <dd>{puzzles.daily} at best</dd>
            </div>
            <div>
              <dt>Brilliant moves found</dt>
              <dd>{puzzles.brilliant}</dd>
            </div>
            <div>
              <dt>Tricky moves found</dt>
              <dd>{puzzles.tricky}</dd>
            </div>
            <div>
              <dt>Lessons done</dt>
              <dd>{stats.learn.lessons}</dd>
            </div>
          </dl>
        </Box>
      )}
      {won.length > 0 && (
        <Box>
          <h2>
            {won.length} of {TROPHIES.length} trophies
          </h2>
          <ul className="won-trophies">
            {won.map(({ trophy, step }) => {
              const tier = tierOf(trophy, step)
              return (
                <li key={trophy.id} className="trophy" data-won="" data-tier={tier}>
                  <span className="category-coin">
                    <TrophyIcon id={trophy.id} />
                  </span>
                  <span className="trophy-text">
                    <strong>{trophy.name}</strong>
                    <span>{TIER_NAMES[tier]}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </Box>
      )}
    </>
  )
}
