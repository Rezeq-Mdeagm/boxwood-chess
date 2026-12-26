import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { controlLabel } from '../core/index.ts'
import type { Outcome } from '../core/index.ts'
import { LEVELS } from '../engine/levels.ts'
import { hasServer, hasSession } from '../online/client.ts'
import { SettingsIcon } from '../menu/icons.tsx'
import { loadIdentity, useIdentity } from '../online/identity.ts'
import { currentStreak, usePuzzles } from '../puzzles/puzzle-store.ts'
import { Link, navigate } from '../router.tsx'
import { showToast } from '../state/announce.ts'
import { deleteFromArchive, listArchive, onArchiveChange } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { resumeGame } from '../state/game-store.ts'
import { emptyRecord, useStats } from '../state/stats.ts'
import { Box, Button, IconButton, PageHead } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
import { RatingGraph } from '../ui/RatingGraph.tsx'
import { AccountPanel } from './AccountPanel.tsx'
import './people.css'
import './profile.css'

const PAGE = 20

export const Profile = () => {
  const [games, setGames] = useState<SavedGame[] | null>(null)
  const puzzles = usePuzzles()
  const me = useIdentity((state) => state.me)
  useEffect(() => {
    let current = true
    const load = () => void listArchive().then((list) => current && setGames(list.filter((game) => game.ply > 0)))
    load()
    const stop = onArchiveChange(load)
    return () => {
      current = false
      stop()
    }
  }, [])
  useEffect(() => {
    if (hasServer && hasSession()) loadIdentity().catch(() => {})
  }, [])

  const online = useMemo(
    () =>
      (games ?? [])
        .filter((game) => game.mode === 'online' && game.rating !== undefined)
        .map((game) => ({ at: game.updatedAt, rating: game.rating as number }))
        .reverse(),
    [games],
  )
  const onlineRating = me?.ratedGames ? me.rating : online.at(-1)?.rating
  const streak = currentStreak(puzzles)

  return (
    <main className="page">
      <PageHead title="Profile">
        <Link className="icon-btn" to="/settings" aria-label="Settings" title="Settings">
          <SettingsIcon />
        </Link>
      </PageHead>
      <div className="profile">
        <Box className="profile-side">
          <AccountPanel />
          <dl className="facts">
            <Fact name="Online rating" value={onlineRating ?? '–'} note={onlineRating ? `${me?.ratedGames ?? online.length} rated` : 'Play a quick match'} />
            <Fact name="Puzzle rating" value={puzzles.rated ? puzzles.rating : '–'} note={puzzles.rated ? `${puzzles.solved} solved` : 'Try a rated puzzle'} />
            <Fact name="Daily puzzle" value={streak} note={`${streak === 1 ? 'day' : 'days'} in a row, best ${puzzles.bestStreak}`} />
            <Fact name="Puzzle rush" value={puzzles.rushBest} note="best score" />
          </dl>
          {online.length > 1 && <RatingGraph points={online} label="Online rating" unit="game" />}
          {puzzles.history.length > 1 && <RatingGraph points={puzzles.history} label="Puzzle rating" unit="puzzle" />}
          {online.length < 2 && puzzles.history.length < 2 && (
            <p className="muted">Your rating graphs start after two quick matches or two rated puzzles.</p>
          )}
        </Box>
        <div className="profile-main">
          <LevelResults />
          <Games games={games} />
        </div>
      </div>
    </main>
  )
}

const Fact = ({ name, value, note }: { name: string; value: number | string; note: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>
      <Medal value={value} />
      <span>{note}</span>
    </dd>
  </div>
)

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
            const played = record.win + record.draw + record.loss
            return (
              <tr key={level.id} data-none={!played || undefined}>
                <th scope="row">
                  <img src={`/menu/level-${level.id}.webp`} width={480} height={655} alt="" loading="lazy" />
                  <span>{level.id}</span> {level.name}
                </th>
                <td>{record.win}</td>
                <td>{record.draw}</td>
                <td>{record.loss}</td>
                <td className="results-bar" aria-hidden="true">
                  <span>
                    {(['win', 'draw', 'loss'] as const).map((kind) => record[kind] > 0 && <i key={kind} data-kind={kind} style={{ flexGrow: record[kind] }} />)}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

const REASONS: Record<Outcome['reason'], string> = {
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
  aborted: '',
  'both-left': '',
  imported: '',
}

const resultOf = (game: SavedGame): { word: string; tone: 'win' | 'loss' | 'even' } => {
  const { outcome, human } = game
  if (!outcome) return { word: game.mode === 'import' ? 'Unfinished' : 'Not finished', tone: 'even' }
  const why = REASONS[outcome.reason]
  if (!outcome.winner) return { word: why ? `Draw ${why}` : outcome.reason === 'imported' ? 'Draw' : 'Canceled', tone: 'even' }
  if (!human) return { word: `${outcome.winner === 'w' ? 'White' : 'Black'} won ${why}`.trim(), tone: 'even' }
  return outcome.winner === human ? { word: `Won ${why}`, tone: 'win' } : { word: `Lost ${why}`, tone: 'loss' }
}

const Games = ({ games }: { games: SavedGame[] | null }) => {
  const [shown, setShown] = useState(PAGE)
  const [asked, setAsked] = useState<string | null>(null)
  const open = (game: SavedGame) => {
    if (!game.outcome && game.mode !== 'import' && resumeGame(game)) navigate('/game')
    else navigate(`/review/${game.id}`)
  }
  return (
    <section className="box" aria-labelledby="games-title">
      <div className="games-head">
        <h2 id="games-title">Saved games</h2>
        <Button onClick={() => navigate('/import')}>
          <Plus aria-hidden="true" size={20} />
          Import
        </Button>
      </div>
      {games && !games.length && <p className="muted">Every game you play is kept here. You can also paste in a game from somewhere else.</p>}
      <ul className="games">
        {games?.slice(0, shown).map((game) => {
          const result = resultOf(game)
          const rival = game.human ? game.players[game.human === 'w' ? 'b' : 'w'] : `${game.players.w} vs ${game.players.b}`
          const date = new Date(game.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          return (
            <li key={game.id}>
              <button type="button" className="game-row" onClick={() => open(game)}>
                <span className="player-side" data-color={game.human ?? 'w'} aria-hidden="true" />
                <span className="game-row-text">
                  <strong>{rival}</strong>
                  <span>
                    <b data-tone={result.tone}>{result.word}</b>
                    {game.ratingChange !== undefined && ` (${game.ratingChange >= 0 ? '+' : '−'}${Math.abs(game.ratingChange)})`}
                  </span>
                </span>
                <span className="game-row-facts">
                  {date}
                  <br />
                  {Math.ceil(game.ply / 2)} {game.ply > 2 ? 'moves' : 'move'}
                  {game.control ? `, ${controlLabel(game.control)}` : ''}
                </span>
              </button>
              {asked === game.id ? (
                <Button
                  kind="danger"
                  autoFocus
                  onBlur={() => setAsked(null)}
                  onClick={() => {
                    setAsked(null)
                    void deleteFromArchive(game.id).then(() => showToast('Game deleted'))
                  }}
                >
                  Delete?
                </Button>
              ) : (
                <IconButton bare label={`Delete the game against ${rival}`} onClick={() => setAsked(game.id)}>
                  <Trash2 aria-hidden="true" size={20} />
                </IconButton>
              )}
            </li>
          )
        })}
      </ul>
      {games && games.length > shown && (
        <Button wide onClick={() => setShown(shown + PAGE)}>
          Show more
        </Button>
      )}
    </section>
  )
}
