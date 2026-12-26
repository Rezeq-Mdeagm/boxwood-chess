import { dayNumber } from '../puzzles/library.ts'
import { usePuzzles } from '../puzzles/puzzle-store.ts'
import { NextIcon } from '../menu/icons.tsx'
import { Link } from '../router.tsx'
import { Medal } from '../ui/Medal.tsx'
import { activeDays, goalsFor, useDays } from './today.ts'
import './today.css'

export const useGoals = () => {
  const puzzles = usePuzzles()
  const days = useDays((state) => state.days)
  const today = dayNumber()
  return { goals: goalsFor(puzzles, days, today), row: activeDays(puzzles, days, today) }
}

/** Three small things to do each day. */
export const TodayGoals = () => {
  const { goals, row } = useGoals()
  const done = goals.filter((goal) => goal.done).length
  return (
    <section className="box goals" aria-labelledby="goals-title">
      <div className="goals-head">
        <h2 id="goals-title">Today</h2>
        <p>
          {done === goals.length ? 'All done. See you tomorrow.' : `${done} of ${goals.length} done`}
          {row > 1 && (
            <span className="muted small">
              {row} days in a row
            </span>
          )}
        </p>
        <Medal value={row} label={row === 1 ? 'day' : 'days'} />
      </div>
      <ul>
        {goals.map((goal) => (
          <li key={goal.id} data-done={goal.done || undefined}>
            <Link to={goal.to}>
              <span className="goal-tick" aria-hidden="true">
                {goal.done ? '✓' : ''}
              </span>
              <span className="goal-name">
                {goal.name}
                {goal.done && <span className="visually-hidden">, done</span>}
                {goal.count && <small className="muted">{goal.count}</small>}
              </span>
              <NextIcon size={18} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
