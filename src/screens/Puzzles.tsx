import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { MoveMark, Pin } from '../board/MoveMark.tsx'
import { Game, opposite, turnFromFen } from '../core/index.ts'
import type { Color } from '../core/index.ts'
import { BoardIcon, ClockIcon, ReviewIcon, StreakIcon, UndoIcon } from '../menu/icons.tsx'
import { CATEGORIES, GROUPS, TIER_NAMES, findCategory, progressOf } from '../puzzles/categories.ts'
import type { Category, CategoryGroup } from '../puzzles/categories.ts'
import { CategoryIcon, CategoryPicture } from '../puzzles/category-icons.tsx'
import { dayNumber, loadDaily, packSize } from '../puzzles/library.ts'
import { currentStreak, setPuzzleStats, successRate, usePuzzles, weakestCategory } from '../puzzles/puzzle-store.ts'
import type { Push } from '../puzzles/puzzle-store.ts'
import { openMistakes } from '../review/own-mistakes.ts'
import { Link } from '../router.tsx'
import { listArchive } from '../state/archive.ts'
import { readJson, writeJson } from '../state/storage.ts'
import { Box, Choices, PageHead } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
import { TierBar, useTotals } from '../ui/MedalProgress.tsx'
import { StillBoard } from '../ui/StillBoard.tsx'
import './puzzles.css'

const PUSHES: readonly { value: Push; label: string }[] = [
  { value: 'easier', label: 'Easier' },
  { value: 'level', label: 'My level' },
  { value: 'harder', label: 'Harder' },
]

const percent = (share: number | null): string => (share === null ? '–' : `${Math.round(share * 100)}%`)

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

/** The last six days, each solved or still open. Earlier days can be caught up on. */
const Week = () => {
  const done = usePuzzles((state) => state.dailyDone)
  const today = dayNumber()
  return (
    <ol className="week" aria-label="The last six days">
      {Array.from({ length: 6 }, (_, index) => today - 5 + index).map((day) => {
        const date = new Date(day * 86_400_000)
        const name = date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
        const solved = done.includes(day)
        return (
          <li key={day}>
            <Link
              to={day === today ? '/puzzles/daily' : `/puzzles/daily?day=${day}`}
              data-done={solved || undefined}
              data-today={day === today || undefined}
            >
              <span aria-hidden="true">{solved ? '✓' : date.getUTCDate()}</span>
              <small>
                {day === today ? 'Today' : name}
                <i className="visually-hidden">, {solved ? 'solved' : 'not solved yet'}</i>
              </small>
            </Link>
          </li>
        )
      })}
    </ol>
  )
}

/** How many mistakes from your own reviewed games are still open. Null until they have been counted. */
const useOwnMistakes = (): number | null => {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let current = true
    void listArchive().then((games) => current && setCount(openMistakes(games).length))
    return () => {
      current = false
    }
  }, [])
  return count
}

export const Puzzles = () => {
  const stats = usePuzzles()
  const preview = usePreview()
  const streak = currentStreak(stats)
  const doneToday = stats.dailyDay === dayNumber()
  const own = useOwnMistakes()
  return (
    <main className="page">
      <PageHead title="Puzzles" />
      <div className="hub">
        <div className="hub-side">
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
            <Week />
          </Box>
          <nav className="hub-modes" aria-label="Ways to play">
            <ModeCard to="/puzzles/rated" title="Rated puzzles" note="Matched to your level" value={stats.rating} label="rating" icon={<ReviewIcon />} />
            <ModeCard to="/puzzles/rush" title="Puzzle rush" note="3 or 5 minutes" value={stats.rushBest} label="best" icon={<ClockIcon />} />
            <ModeCard to="/puzzles/streak" title="Puzzle streak" note="No clock, no mistakes" value={stats.streakBest} label="best" icon={<StreakIcon />} />
            <ModeCard
              to="/puzzles/mistakes"
              title="Your mistakes"
              note={stats.mistakes.length ? 'Solve them again' : 'None to repair'}
              value={stats.mistakes.length}
              label="waiting"
              icon={<UndoIcon />}
            />
            <ModeCard
              to="/puzzles/own"
              title="From your games"
              note={own === null || own ? 'Find what you missed when you played' : 'Mistakes in reviewed games come here'}
              value={own ?? 0}
              label="waiting"
              icon={<BoardIcon />}
            />
          </nav>
        </div>
        <div className="hub-main">
          <Skills />
          <Record />
        </div>
      </div>
    </main>
  )
}

const ModeCard = ({
  to,
  title,
  note,
  value,
  label,
  icon,
}: {
  to: string
  title: string
  note: string
  value: number
  label: string
  icon: ReactNode
}) => (
  <Link className="plank mode-card" to={to}>
    <span className="icon-btn" aria-hidden="true">
      {icon}
    </span>
    <Medal value={value} label={label} />
    <span className="mode-text">
      <strong>{title}</strong>
      <span>{note}</span>
    </span>
  </Link>
)

// ---- Every category and how it is going ----

const TAB = 'boxwood.puzzleTab'

const Skills = () => {
  const [open, setOpen] = useState<CategoryGroup>(() => GROUPS.find((group) => group.id === readJson<string>(TAB)) ?? (GROUPS[0] as CategoryGroup))
  const stats = usePuzzles()
  const totals = useTotals()
  const weak = weakestCategory(stats)
  const medals = (group: CategoryGroup) =>
    group.items.filter((item) => progressOf(stats.categories[item.id]?.won ?? 0, totals?.[item.id] ?? 1000, stats.categories[item.id]?.medal).medal > 0).length
  const pick = (group: CategoryGroup) => {
    setOpen(group)
    writeJson(TAB, group.id)
  }
  return (
    <Box className="skills">
      <div>
        <h2>Practice</h2>
        <p className="muted">
          {totals ? `${packSize().toLocaleString('en-US')} puzzles` : 'Puzzles'} of {CATEGORIES.length} kinds. Pick what you want to get better at.
        </p>
      </div>
      <Choices legend="Difficulty" hideLegend options={PUSHES} value={stats.push} onChange={(push) => setPuzzleStats({ push })} minWidth={80} />
      {weak && (
        <Link className="btn weak" to={`/puzzles/theme/${weak}`}>
          <CategoryIcon id={weak} />
          <span>
            Your weak spot: {findCategory(weak)?.name.toLowerCase()}
            <small>{percent(successRate(stats.categories[weak] ?? { won: 0, tried: 0 }))} at the first try</small>
          </span>
        </Link>
      )}
      <div className="group-tabs kinds" role="tablist" aria-label="Kinds of puzzles">
        {GROUPS.map((group, index) => (
          <button
            key={group.id}
            type="button"
            role="tab"
            id={`group-${group.id}`}
            aria-selected={group === open}
            aria-controls="group-items"
            tabIndex={group === open ? 0 : -1}
            onClick={() => pick(group)}
            onKeyDown={(event) => {
              const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
              const next = step && GROUPS[(index + step + GROUPS.length) % GROUPS.length]
              if (!next) return
              pick(next)
              document.getElementById(`group-${next.id}`)?.focus()
            }}
          >
            <Pin {...group.pin} />
            {group.name}
          </button>
        ))}
      </div>
      <div id="group-items" role="tabpanel" aria-labelledby={`group-${open.id}`} className="group">
        <div className="group-head">
          <p>
            <strong>{open.note}</strong>
            <span className="muted small">
              {medals(open)} of {open.items.length} medals won
            </span>
          </p>
          <Link className="btn" to={`/puzzles/mixed/${open.id}`}>
            Mix them
          </Link>
        </div>
        <div className="themes">
          {open.items.map((category) => (
            <CategoryTile key={category.id} category={category} total={totals?.[category.id] ?? null} />
          ))}
        </div>
      </div>
    </Box>
  )
}

const CategoryTile = ({ category, total }: { category: Category; total: number | null }) => {
  const record = usePuzzles((state) => state.categories[category.id])
  const won = record?.won ?? 0
  const { tier, next, goal, share } = progressOf(won, total ?? 1000, record?.medal)
  return (
    <Link className="tile category" to={`/puzzles/theme/${category.id}`} data-tier={tier}>
      <CategoryPicture category={category} />
      <strong>{category.name}</strong>
      <span className="category-count">{total === null ? ' ' : `${total.toLocaleString('en-US')} puzzles`}</span>
      <TierBar share={share} tier={next ?? tier} />
      <span className="category-facts">
        {record?.tried ? (
          <>
            <span>
              {next ? `${won}/${goal}` : won}
              <span className="visually-hidden"> solved{next ? `, ${TIER_NAMES[next].toLowerCase()} medal next` : ''}</span>
            </span>
            <span>
              {percent(successRate(record))}
              <span className="visually-hidden"> at the first try</span>
            </span>
          </>
        ) : (
          <span>
            {goal} for {next}
          </span>
        )}
      </span>
      {tier !== 'none' && <span className="visually-hidden">, {TIER_NAMES[tier].toLowerCase()} medal</span>}
    </Link>
  )
}

// ---- The whole record ----

const DAYS = 14

const Record = () => {
  const stats = usePuzzles()
  const tried = stats.solved + stats.failed
  const today = dayNumber()
  const days = useMemo(() => Array.from({ length: DAYS }, (_, index) => ({ day: today - DAYS + 1 + index, count: stats.days[today - DAYS + 1 + index] ?? [0, 0] })), [stats.days, today])
  const most = Math.max(5, ...days.map(({ count }) => count[1]))
  const week = days.slice(-7).reduce((sum, { count }) => sum + count[1], 0)
  return (
    <Box className="record">
      <h2>Your record</h2>
      <dl className="record-facts">
        <div>
          <dt>Solved</dt>
          <dd>{stats.solved}</dd>
        </div>
        <div>
          <dt>At first try</dt>
          <dd>{percent(tried ? stats.solved / tried : null)}</dd>
        </div>
        <div>
          <dt>
            <MoveMark kind="brilliant" /> found
          </dt>
          <dd>{stats.brilliant}</dd>
        </div>
        <div>
          <dt>
            <MoveMark kind="tricky" /> found
          </dt>
          <dd>{stats.tricky}</dd>
        </div>
      </dl>
      <figure className="fortnight">
        <figcaption>
          <strong>Last two weeks</strong>
          <span className="muted small">{week} in the last seven days</span>
        </figcaption>
        <div className="fortnight-bars" role="img" aria-label={`Puzzles tried on each of the last ${DAYS} days: ${days.map(({ count }) => count[1]).join(', ')}`}>
          {days.map(({ day, count: [won, all] }) => (
            <span key={day} title={`${new Date(day * 86_400_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}: ${won} of ${all} solved`}>
              {all > 0 && (
                <i style={{ height: `${(all / most) * 100}%` }}>
                  <b style={{ height: `${(won / all) * 100}%` }} />
                </i>
              )}
            </span>
          ))}
        </div>
      </figure>
    </Box>
  )
}
