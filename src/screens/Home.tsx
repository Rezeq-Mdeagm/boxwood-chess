import { Palette, Settings2, UserRound } from 'lucide-react'
import { useMemo } from 'react'
import { readResume } from '../online/resume.ts'
import { Link } from '../router.tsx'
import { readCurrent } from '../state/archive.ts'
import './home.css'

interface Mode {
  to: string
  title: string
  note: string
  pieces: readonly string[]
}

const MODES: readonly Mode[] = [
  { to: '/computer', title: 'Play the computer', note: 'Eight levels, from first game to full strength', pieces: ['wn'] },
  { to: '/people', title: 'Play people', note: 'On this device, by link, or matched online', pieces: ['wk', 'bk'] },
  { to: '/puzzles', title: 'Puzzles', note: "Today's puzzle, and thousands more", pieces: ['bq'] },
]

export const Home = () => {
  const current = useMemo(readCurrent, [])
  const online = useMemo(readResume, [])
  const unfinished = current && !current.outcome && current.ply > 0 ? current : null
  return (
    <main className="home">
      <header className="home-head">
        <h1>Boxwood</h1>
        <nav aria-label="Your board and profile">
          <Link className="icon-btn" to="/board" aria-label="Board and pieces" title="Board and pieces">
            <Palette aria-hidden="true" />
          </Link>
          <Link className="icon-btn" to="/profile" aria-label="Profile" title="Profile">
            <UserRound aria-hidden="true" />
          </Link>
          <Link className="icon-btn" to="/settings" aria-label="Settings" title="Settings">
            <Settings2 aria-hidden="true" />
          </Link>
        </nav>
      </header>
      <div className="home-board">
        <div className="home-grain" aria-hidden="true" />
        {MODES.map((mode) => (
          <Link key={mode.to} to={mode.to} className="mode">
            <span className="mode-art" aria-hidden="true">
              {mode.pieces.map((piece) => (
                <span key={piece} className="pc-still" data-p={piece} />
              ))}
            </span>
            <span className="mode-text">
              <strong>{mode.title}</strong>
              <span>{mode.note}</span>
            </span>
          </Link>
        ))}
      </div>
      {online ? (
        <Link className="continue" to={`/play/${online.code}`}>
          <strong>{online.waiting ? 'Return to your invitation' : 'Return to your online game'}</strong>
        </Link>
      ) : unfinished ? (
        <Link className="continue" to="/game">
          <strong>Continue your game</strong>
          <span>
            {unfinished.mode === 'computer' ? `Level ${unfinished.level}` : 'Two players'}, move{' '}
            {Math.ceil(unfinished.ply / 2)}
          </span>
        </Link>
      ) : null}
    </main>
  )
}
