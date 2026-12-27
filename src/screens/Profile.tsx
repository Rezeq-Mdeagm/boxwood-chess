import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { controlLabel } from '../core/index.ts'
import type { Outcome } from '../core/index.ts'
import { hasServer } from '../online/client.ts'
import { BoardIcon, ChartIcon, CupIcon, PlayerIcon, SettingsIcon } from '../menu/icons.tsx'
import { peekIdentity, useIdentity } from '../online/identity.ts'
import { TodayGoals } from '../progress/TodayGoals.tsx'
import { digestedGames, useTrophies } from '../progress/trophy-store.ts'
import { currentStreak, usePuzzles } from '../puzzles/puzzle-store.ts'
import { Link, navigate, usePath } from '../router.tsx'
import { showToast } from '../state/announce.ts'
import { listArchive, onArchiveChange } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { discardGame, resumeGame } from '../state/game-store.ts'
import { Box, Button, IconButton, PageHead } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
import { Tabs } from '../ui/Tabs.tsx'
import { AccountPanel } from './AccountPanel.tsx'
import { Statistics } from './Statistics.tsx'
import { TrophyList, TrophyRow, useTrophyProgress } from './TrophyList.tsx'
import './learn.css'
import './people.css'
import './puzzles.css'
import './profile.css'

const PAGE = 20

const TABS = [
  { id: 'overview', name: 'Overview', icon: <PlayerIcon /> },
  { id: 'stats', name: 'Statistics', icon: <ChartIcon /> },
  { id: 'trophies', name: 'Trophies', icon: <CupIcon /> },
  { id: 'games', name: 'Games', icon: <BoardIcon /> },
] as const

export const Profile = () => {
  const [games, setGames] = useState<SavedGame[] | null>(null)
  const path = usePath().split('/')[2]
  const open = TABS.find((tab) => tab.id === path)?.id ?? 'overview'
  useEffect(() => {
    let current = true
    const load = async () => {
      const list = (await listArchive()).filter((game) => game.ply > 0)
      if (current) setGames(list)
      // Games from before the statistics existed are read once, a few at a time.
      if (list.some((game) => game.outcome && (!game.digest || (game.review && !game.summary?.labels)))) {
        const digested = (await digestedGames()).filter((game) => game.ply > 0)
        if (current) setGames(digested)
      }
    }
    void load()
    const stop = onArchiveChange(() => void load())
    return () => {
      current = false
      stop()
    }
  }, [])
  useEffect(() => {
    if (hasServer) peekIdentity().catch(() => {})
  }, [])
  return (
    <main className="page">
      <PageHead title="Profile">
        <Link className="icon-btn" to="/settings" aria-label="Settings" title="Settings">
          <SettingsIcon />
        </Link>
      </PageHead>
      <div className="learn">
        <Tabs label="Your profile" tabs={TABS} open={open} onPick={(id) => navigate(id === 'overview' ? '/profile' : `/profile/${id}`, { replace: true })}>
          {open === 'stats' ? <Statistics games={games} /> : open === 'trophies' ? <TrophyList games={games} /> : open === 'games' ? <Games games={games} /> : <Overview games={games} />}
        </Tabs>
      </div>
    </main>
  )
}

const Overview = ({ games }: { games: SavedGame[] | null }) => {
  const puzzles = usePuzzles()
  const me = useIdentity((state) => state.me)
  const trophies = useTrophyProgress(games)
  const won = useTrophies((state) => state.won)
  const online = (games ?? []).find((game) => game.mode === 'online' && game.rating !== undefined)?.rating
  const onlineRating = me?.ratedGames ? me.rating : online
  const latest = trophies.filter((entry) => entry.step).sort((a, b) => (won[b.trophy.id]?.at ?? 0) - (won[a.trophy.id]?.at ?? 0))
  // With nothing won yet, show what is closest.
  const near = [...trophies].filter((entry) => entry.next).sort((a, b) => b.share - a.share)
  const streak = currentStreak(puzzles)
  return (
    <div className="profile">
      <Box className="profile-account">
        <AccountPanel />
      </Box>
      <div className="profile-main">
        <TodayGoals />
        <Box>
          <div className="games-head">
            <h2>{latest.length ? 'Latest trophies' : 'Your first trophies'}</h2>
            <Button onClick={() => navigate('/profile/trophies', { replace: true })}>All</Button>
          </div>
          <ul className="trophies">
            {(latest.length ? latest : near).slice(0, 3).map((entry) => (
              <TrophyRow key={entry.trophy.id} entry={entry} />
            ))}
          </ul>
        </Box>
      </div>
      <Box className="profile-side">
        <dl className="facts">
          <Fact name="Online rating" value={onlineRating ?? '–'} note={onlineRating ? `${me?.ratedGames ?? ''} rated`.trim() : 'Play a quick match'} />
          <Fact name="Puzzle rating" value={puzzles.rated ? puzzles.rating : '–'} note={puzzles.rated ? `${puzzles.solved} solved` : 'Try a rated puzzle'} />
          <Fact name="Daily puzzle" value={streak} note={`${streak === 1 ? 'day' : 'days'} in a row, best ${puzzles.bestStreak}`} />
          <Fact name="Puzzle rush" value={puzzles.rushBest} note="best score" />
        </dl>
      </Box>
    </div>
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
    <>
    <Box>
      <h2>Tools</h2>
      <div className="tools">
        <Link className="tile tool" to="/explore">
          <Search aria-hidden="true" />
          <strong>Analysis board</strong>
          <small>Move both sides and see what the engine thinks</small>
        </Link>
        <Link className="tile tool" to="/setup">
          <Pencil aria-hidden="true" />
          <strong>Set up a position</strong>
          <small>Place the pieces yourself, then play or study it</small>
        </Link>
        <Link className="tile tool" to="/import">
          <Plus aria-hidden="true" />
          <strong>Import games</strong>
          <small>Paste a game or a position from somewhere else</small>
        </Link>
      </div>
    </Box>
    <section className="box" aria-labelledby="games-title">
      <h2 id="games-title">Saved games</h2>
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
                    void discardGame(game.id).then(() => showToast('Game deleted'))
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
    </>
  )
}
