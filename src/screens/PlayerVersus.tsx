import { useMemo, useState } from 'react'
import { MOVE_LABELS } from '../core/index.ts'
import type { EndReason } from '../core/index.ts'
import { MARKS } from '../board/marks.ts'
import { MoveMark } from '../board/MoveMark.tsx'
import { NextIcon } from '../menu/icons.tsx'
import { total, winShare } from '../progress/game-stats.ts'
import { reviewThese, useReviewQueue } from '../review/queue.ts'
import { Link } from '../router.tsx'
import type { PastGame, PlayerPage, Relation, Tally } from '../social/api.ts'
import { ChallengeSheet } from '../social/ChallengeSheet.tsx'
import { Name } from '../social/Name.tsx'
import { PlayerPicture } from '../social/PlayerPicture.tsx'
import type { PublicStats } from '../social/public-stats.ts'
import { useSocial } from '../social/social-store.ts'
import { lastRun, ownStats, pointsOf, togetherStats, useSavedGames } from '../social/together.ts'
import type { TogetherStats } from '../social/together.ts'
import { clockWords } from '../social/words.ts'
import { percent } from '../stats/numbers.ts'
import { ResultRows } from '../stats/parts.tsx'
import { Box, Button } from '../ui/controls.tsx'

const NONE: Tally = { win: 0, draw: 0, loss: 0 }
const PAGE = 12

/** You against this player: the score, side by side, and every game you had. */
export const VersusOf = ({ page, stats, relation }: { page: PlayerPage; stats: PublicStats | null; relation: Relation }) => {
  const saved = useSavedGames()
  const [challenging, setChallenging] = useState(false)
  const friend = useSocial((state) => state.data?.friends.find((who) => who.username === page.username) ?? null)
  const versus = page.versus
  const games = useMemo(() => versus?.games ?? [], [versus])
  const [white, black] = [versus?.white ?? NONE, versus?.black ?? NONE]
  const all = { win: white.win + black.win, draw: white.draw + black.draw, loss: white.loss + black.loss }
  const together = useMemo(() => (saved ? togetherStats(saved, games) : null), [saved, games])
  const own = useMemo(() => (saved ? ownStats(saved) : null), [saved])
  if (!versus) return null
  const run = lastRun(games)
  return (
    <>
      <Box className="stack" data-gap="large">
        <h2>Your score</h2>
        {total(all) > 0 ? (
          <>
            <Score page={page} all={all} />
            <ResultRows
              rows={[
                ['All games', all],
                ['You with White', white],
                ['You with Black', black],
              ]}
            />
            {run && (
              <p>
                {run.result === 'win' ? `You won the last ${run.count} games.` : run.result === 'loss' ? `${page.username} won the last ${run.count} games.` : `The last ${run.count} games were draws.`}
              </p>
            )}
          </>
        ) : (
          <>
            <Score page={page} all={null} />
            <p>You haven't finished a game against each other yet.</p>
          </>
        )}
        {relation === 'friends' ? (
          <Button kind="primary" onClick={() => setChallenging(true)}>
            {total(all) ? 'Play again' : 'Play the first one'}
          </Button>
        ) : (
          !total(all) && relation !== 'blocked' && <p className="muted small">Friends can challenge each other. Ask first, with the button above.</p>
        )}
        <ChallengeSheet who={challenging ? friend : null} onClose={() => setChallenging(false)} />
      </Box>
      {own && stats && <SideBySide page={page} mine={own} theirs={stats} />}
      {together && games.length > 0 && <Kinds page={page} together={together} />}
      {games.length > 0 && <GamesTogether games={games} />}
    </>
  )
}

/** Two pictures under the lamp, with the points between them. */
const Score = ({ page, all }: { page: PlayerPage; all: Tally | null }) => {
  const me = useSocial((state) => state.data?.me)
  const [mine, theirs] = all ? [pointsOf(all), pointsOf({ win: all.loss, draw: all.draw, loss: all.win })] : ['0', '0']
  return (
    <div className="score" role="img" aria-label={`You ${mine}, ${page.username} ${theirs}`}>
      <span>
        {me && <PlayerPicture card={me} size={76} dot={false} />}
        <strong>You</strong>
      </span>
      <b>
        {mine}
        <i>:</i>
        {theirs}
      </b>
      <span>
        <PlayerPicture card={page} size={76} dot={false} />
        <strong>
          <Name of={page.username} />
        </strong>
      </span>
    </div>
  )
}

type Pair = readonly [name: string, mine: number | null, theirs: number | null, say?: (value: number) => string]

/** The same numbers for both. The better one is set in brass. */
const SideBySide = ({ page, mine, theirs }: { page: PlayerPage; mine: PublicStats; theirs: PublicStats }) => {
  const me = useSocial((state) => state.data?.me)
  const share = (stats: PublicStats) => (total(stats.games.all) ? Math.round(winShare(stats.games.all) * 100) : null)
  const rated = (rating: number | null | undefined, games: number | null | undefined) => (games ? (rating ?? null) : null)
  const outOf100 = (value: number) => `${value}%`
  const pairs: Pair[] = [
    ['Online rating', rated(me?.rating, me?.rated_games), rated(page.rating, page.rated_games)],
    ['Puzzle rating', mine.puzzles.rating || null, theirs.puzzles.rating || null],
    ['Points won', share(mine), share(theirs), outOf100],
    ['Accuracy', mine.moves.accuracy, theirs.moves.accuracy, outOf100],
    ['Brilliant moves', mine.moves.labels.brilliant, theirs.moves.labels.brilliant],
    ['Puzzles solved', mine.puzzles.solved, theirs.puzzles.solved],
    ['Best puzzle rush', mine.puzzles.rush, theirs.puzzles.rush],
    ['Trophies', Object.keys(mine.trophies.won).length, Object.keys(theirs.trophies.won).length],
  ]
  const shown = pairs.filter(([, a, b]) => a || b)
  if (!shown.length) return null
  return (
    <Box>
      <h2>Side by side</h2>
      <table className="side-by-side">
        <thead>
          <tr>
            <td />
            <th scope="col">You</th>
            <th scope="col">
              <Name of={page.username} />
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map(([name, a, b, say = String]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td data-better={(a ?? -1) > (b ?? -1) || undefined}>{a === null ? '–' : say(a)}</td>
              <td data-better={(b ?? -1) > (a ?? -1) || undefined}>{b === null ? '–' : say(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Box>
  )
}

/** What kinds of moves each of you played in your games together. Yours grow to the left, theirs to the right. */
const Kinds = ({ page, together }: { page: PlayerPage; together: TogetherStats }) => {
  const { reviewed, open, mine, theirs } = together
  const waiting = useReviewQueue((state) => state.waiting)
  const running = open.some((id) => waiting.includes(id))
  const most = Math.max(1, ...MOVE_LABELS.flatMap((label) => [mine.labels[label], theirs.labels[label]]))
  const said = (value: number | null) => (value === null ? '–' : percent(value / 100))
  return (
    <Box className="stack" data-gap="large">
      <h2>Moves in your games</h2>
      {reviewed > 0 ? (
        <table className="kinds">
          <thead>
            <tr>
              <th scope="col">You</th>
              <td>
                <span className="muted small">{reviewed === 1 ? 'one reviewed game' : `${reviewed} reviewed games`}</span>
              </td>
              <th scope="col">
                <Name of={page.username} />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="kinds-accuracy">
              <td>{said(mine.accuracy)}</td>
              <th scope="row">Accuracy</th>
              <td>{said(theirs.accuracy)}</td>
            </tr>
            {MOVE_LABELS.map((label) => (
              <tr key={label} data-none={!mine.labels[label] && !theirs.labels[label] ? '' : undefined}>
                <KindBar count={mine.labels[label]} most={most} color={MARKS[label].color} />
                <th scope="row">
                  <MoveMark kind={label} />
                  <span>{MARKS[label].name}</span>
                </th>
                <KindBar count={theirs.labels[label]} most={most} color={MARKS[label].color} />
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>Once your games have been reviewed, you see here who plays more brilliant moves, and who makes more mistakes.</p>
      )}
      {open.length > 0 &&
        (running ? (
          <p role="status" className="muted">
            Reviewing your games. You can leave this page.
          </p>
        ) : (
          <Button onClick={() => void reviewThese(open)}>{open.length === 1 ? `Review one ${reviewed ? 'more ' : ''}game` : `Review ${open.length} ${reviewed ? 'more ' : ''}games`}</Button>
        ))}
    </Box>
  )
}

const KindBar = ({ count, most, color }: { count: number; most: number; color: string }) => (
  <td>
    <span className="kind-bar">
      <b>{count}</b>
      <i style={{ width: `${(count / most) * 100}%`, background: color }} aria-hidden="true" />
    </span>
  </td>
)

const HOW: Partial<Record<EndReason, string>> = {
  checkmate: 'by checkmate',
  stalemate: 'by stalemate',
  'insufficient-material': 'too few pieces',
  threefold: 'by repetition',
  'fifty-moves': 'fifty-move rule',
  timeout: 'on time',
  'timeout-insufficient': 'on time, too few pieces',
  resignation: 'by resignation',
  agreement: 'by agreement',
  abandoned: 'the other side left',
}

const GamesTogether = ({ games }: { games: readonly PastGame[] }) => {
  const [shown, setShown] = useState(PAGE)
  return (
    <Box>
      <h2>Your games together</h2>
      <ul className="people-list">
        {games.slice(0, shown).map((game) => {
          const result = game.winner === null ? 'Draw' : game.winner === game.color ? 'Won' : 'Lost'
          const moves = Math.ceil(game.ply / 2)
          return (
            <li key={game.id}>
              <Link className="game-row" to={`/review/${game.id}`}>
                <span className="player-side" data-color={game.color} aria-hidden="true" />
                <span className="game-row-text">
                  <strong>
                    <span data-tone={result === 'Won' ? 'win' : result === 'Lost' ? 'loss' : undefined}>{result}</span> {HOW[game.reason] ?? ''}
                  </strong>
                  <span>
                    {game.rated ? 'Rated' : 'Friendly'}, {clockWords(game).toLowerCase()}
                  </span>
                </span>
                <span className="game-row-facts">
                  {new Date(game.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  <br />
                  {moves} {moves === 1 ? 'move' : 'moves'}
                </span>
                <NextIcon size={18} />
              </Link>
            </li>
          )
        })}
      </ul>
      {games.length > shown && (
        <Button wide onClick={() => setShown(shown + PAGE)}>
          Show more
        </Button>
      )}
    </Box>
  )
}
