import { useState } from 'react'
import { NextIcon } from '../menu/icons.tsx'
import { setPuzzleStats, usePuzzles } from '../puzzles/puzzle-store.ts'
import { Link, navigate } from '../router.tsx'
import { readCurrent } from '../state/archive.ts'
import { useSettings } from '../state/settings.ts'
import { readJson, writeJson } from '../state/storage.ts'
import { Sheet } from '../ui/controls.tsx'
import { useGoals } from './TodayGoals.tsx'
import { useDays } from './today.ts'
import './welcome.css'

const WELCOMED = 'boxwood.welcomed'

/** Where someone starts, by how well they say they play. */
const STARTS = [
  { id: 'new', figure: 1, title: "I'm new to chess", note: 'Begin with short lessons', level: 1, coach: true, puzzles: 700, to: '/learn' },
  { id: 'rules', figure: 2, title: 'I know the rules', note: 'An easy opponent, and a coach beside you', level: 2, coach: true, puzzles: 1000, to: '/computer' },
  { id: 'sometimes', figure: 4, title: 'I play now and then', note: 'An opponent who punishes mistakes', level: 4, coach: false, puzzles: 1300, to: '/computer' },
  { id: 'club', figure: 6, title: 'I play a lot', note: 'A strong opponent', level: 6, coach: false, puzzles: 1700, to: '/computer' },
] as const

/** A small brass plate on the main menu. It welcomes newcomers, and later shows a lamp for each of today's goals. */
export const TodayPlate = () => {
  const { goals, row } = useGoals()
  const active = useDays((state) => Object.keys(state.days).length > 0)
  const tried = usePuzzles((state) => state.solved + state.failed > 0)
  const [newcomer, setNewcomer] = useState(() => !readJson<boolean>(WELCOMED) && !readCurrent())
  const [open, setOpen] = useState(false)
  if (newcomer && !active && !tried) {
    const begin = (start: (typeof STARTS)[number] | null) => {
      writeJson(WELCOMED, true)
      setOpen(false)
      setNewcomer(false)
      if (!start) return
      useSettings.getState().set({ level: start.level, coach: start.coach })
      if (!usePuzzles.getState().rated) setPuzzleStats({ rating: start.puzzles })
      navigate(start.to)
    }
    return (
      <>
        <button type="button" className="today-plate" onClick={() => setOpen(true)}>
          New here? Find your level
          <NextIcon size={16} />
        </button>
        <Sheet title="How well do you play?" open={open} onClose={() => setOpen(false)}>
          <div className="starts">
            {STARTS.map((start) => (
              <button key={start.id} type="button" className="tile start" onClick={() => begin(start)}>
                <img src={`/menu/level-${start.figure}.webp`} width={480} height={655} alt="" draggable={false} />
                <span>
                  <strong>{start.title}</strong>
                  <small>{start.note}</small>
                </span>
              </button>
            ))}
            <button type="button" className="starts-skip" onClick={() => begin(null)}>
              I'll look around myself
            </button>
          </div>
        </Sheet>
      </>
    )
  }
  const done = goals.filter((goal) => goal.done).length
  return (
    <Link className="today-plate" to="/profile" aria-label={`Today: ${done} of ${goals.length} goals done${row > 1 ? `, ${row} days in a row` : ''}`}>
      <span aria-hidden="true">Today</span>
      <span className="lamps" aria-hidden="true">
        {goals.map((goal) => (
          <i key={goal.id} data-done={goal.done || undefined} />
        ))}
      </span>
      {row > 1 && <b aria-hidden="true">{row} days</b>}
    </Link>
  )
}
