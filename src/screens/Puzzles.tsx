import { useEffect, useState } from 'react'
import { Game, opposite, turnFromFen } from '../core/index.ts'
import type { Color } from '../core/index.ts'
import { ClockIcon, ReviewIcon, THEME_ICONS } from '../menu/icons.tsx'
import { CHOICES, dayNumber, loadDaily } from '../puzzles/library.ts'
import { currentStreak, usePuzzles } from '../puzzles/puzzle-store.ts'
import { themeName } from '../puzzles/themes.ts'
import { Link } from '../router.tsx'
import { Box, PageHead } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
import { StillBoard } from '../ui/StillBoard.tsx'
import './puzzles.css'

/** The position you will be asked about: the puzzle after the move that sets it up. */
const usePreview = () => {
  const [preview, setPreview] = useState<{ fen: string; side: Color } | null>(null)
  useEffect(() => {
    let current = true
    loadDaily().then(
      (puzzle) => {
        if (!current) return
        const game = Game.fromFen(puzzle.fen)
        const side = opposite(turnFromFen(puzzle.fen))
        if (puzzle.moves[0]) game.play(puzzle.moves[0])
        setPreview({ fen: game.fen, side })
      },
      // Without a connection the board simply stays empty. The puzzle screen explains why.
      () => {},
    )
    return () => {
      current = false
    }
  }, [])
  return preview
}

const ThemeTile = ({ theme }: { theme: (typeof CHOICES)[number] }) => {
  const mate = /^mateIn(\d)$/.exec(theme)?.[1]
  const Icon = THEME_ICONS[mate ? 'mate' : theme]
  return (
    <Link className="tile" to={`/puzzles/theme/${theme}`}>
      <span className="theme-picture" aria-hidden="true">
        {Icon && <Icon />}
        {mate && <b>{mate}</b>}
      </span>
      {theme === 'discoveredAttack' ? 'Discovery' : `${themeName(theme)}${mate ? '' : 's'}`}
    </Link>
  )
}

export const Puzzles = () => {
  const stats = usePuzzles()
  const preview = usePreview()
  const streak = currentStreak(stats)
  const doneToday = stats.dailyDay === dayNumber()
  return (
    <main className="page">
      <PageHead title="Puzzles" />
      <div className="hub">
        <Box className="today">
          <Link className="today-link" to="/puzzles/daily">
            <span className="today-board">
              <StillBoard fen={preview?.fen ?? '8/8/8/8/8/8/8/8 w - - 0 1'} orientation={preview?.side ?? 'w'} />
            </span>
            <span className="today-text">
              <strong>Today's puzzle</strong>
              <span>
                {doneToday
                  ? 'Solved. A new one arrives at midnight UTC.'
                  : preview
                    ? `${preview.side === 'w' ? 'White' : 'Black'} to move. Everyone gets the same one.`
                    : 'Everyone gets the same one.'}
              </span>
              <span className="today-streak">
                {streak > 0 ? (
                  <>
                    <Medal value={streak} /> {streak === 1 ? 'day in a row' : 'days in a row'}
                  </>
                ) : (
                  'Solve it to start a streak'
                )}
              </span>
              <span className="btn" data-kind={doneToday ? undefined : 'primary'} aria-hidden="true">
                {doneToday ? 'Look at it again' : 'Solve it'}
              </span>
            </span>
          </Link>
        </Box>
        <div className="hub-modes">
          <Link className="plank mode" to="/puzzles/rated">
            <span className="icon-btn" aria-hidden="true">
              <ReviewIcon />
            </span>
            <span className="mode-text">
              <strong>Rated puzzles</strong>
              <span>Matched to your level. The first try counts.</span>
            </span>
            <Medal value={stats.rating} label="rating" />
          </Link>
          <Link className="plank mode" to="/puzzles/rush">
            <span className="icon-btn" aria-hidden="true">
              <ClockIcon />
            </span>
            <span className="mode-text">
              <strong>Puzzle rush</strong>
              <span>Three minutes, three mistakes</span>
            </span>
            <Medal value={stats.rushBest} label="best" />
          </Link>
        </div>
        <Box className="hub-themes stack">
          <h2>Practice one idea</h2>
          <div className="themes">
            {CHOICES.map((theme) => (
              <ThemeTile key={theme} theme={theme} />
            ))}
          </div>
        </Box>
      </div>
    </main>
  )
}
