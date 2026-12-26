import { CHOICES } from '../puzzles/library.ts'
import { currentStreak, usePuzzles } from '../puzzles/puzzle-store.ts'
import { themeName } from '../puzzles/themes.ts'
import { dayNumber } from '../puzzles/library.ts'
import { Link } from '../router.tsx'
import { PageHead } from '../ui/controls.tsx'
import './puzzles.css'

export const Puzzles = () => {
  const stats = usePuzzles()
  const streak = currentStreak(stats)
  const doneToday = stats.dailyDay === dayNumber()
  return (
    <main className="page" data-narrow="">
      <PageHead title="Puzzles" />
      <div className="stack" data-gap="large">
        <div className="hub">
          <Link className="hub-card" data-main="" to="/puzzles/daily">
            <strong>Today's puzzle</strong>
            <span>{doneToday ? 'Solved. A new one arrives at midnight UTC.' : 'Everyone gets the same one'}</span>
            <b>
              {streak}
              <small>{streak === 1 ? 'day in a row' : 'days in a row'}</small>
            </b>
          </Link>
          <Link className="hub-card" to="/puzzles/rated">
            <strong>Rated puzzles</strong>
            <span>Matched to your level. The first try counts.</span>
            <b>
              {stats.rating}
              <small>rating</small>
            </b>
          </Link>
          <Link className="hub-card" to="/puzzles/rush">
            <strong>Puzzle rush</strong>
            <span>Three minutes, three mistakes</span>
            <b>
              {stats.rushBest}
              <small>best</small>
            </b>
          </Link>
        </div>
        <section className="stack" aria-label="By theme">
          <h2>Practice one idea</h2>
          <div className="themes">
            {CHOICES.map((theme) => (
              <Link key={theme} className="btn" to={`/puzzles/theme/${theme}`}>
                {theme === 'discoveredAttack' ? 'Discovery' : `${themeName(theme)}${theme.startsWith('mate') ? '' : 's'}`}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}
