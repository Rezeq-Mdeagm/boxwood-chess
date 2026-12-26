import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Puzzle } from '../core/index.ts'
import { ClockIcon, CloseIcon, StreakIcon } from '../menu/icons.tsx'
import { findCategory, findGroup } from '../puzzles/categories.ts'
import { dayNumber, findPuzzle, loadDaily } from '../puzzles/library.ts'
import type { Kind } from '../puzzles/library.ts'
import {
  PUSH,
  currentStreak,
  finishRush,
  finishStreak,
  markSeen,
  rateFirstTry,
  solveDaily,
  usePuzzles,
} from '../puzzles/puzzle-store.ts'
import type { RushLength } from '../puzzles/puzzle-store.ts'
import { PuzzleQueue } from '../puzzles/queue.ts'
import { navigate, usePath, useQuery } from '../router.tsx'
import { signal } from '../sound/play.ts'
import { announce } from '../state/announce.ts'
import { Box, Button, Choices, PageHead } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
import { MedalProgress } from '../ui/MedalProgress.tsx'
import { PuzzleView, PuzzleWait } from './PuzzleView.tsx'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "The puzzles couldn't be loaded.")

/** Hands out puzzles one at a time from a queue that stays three ahead. */
const usePuzzleFlow = (pick: (seen: ReadonlySet<string>, position: number) => Promise<Puzzle>) => {
  const queue = useMemo(() => new PuzzleQueue(pick), [pick])
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const latest = useRef(queue)
  const next = useCallback(async () => {
    setProblem(null)
    latest.current = queue
    try {
      const taken = await queue.take()
      if (latest.current === queue) setPuzzle(taken)
    } catch (error) {
      setProblem(messageOf(error))
    }
  }, [queue])
  useEffect(() => {
    setPuzzle(null)
    void next()
  }, [next])
  return { puzzle, problem, next }
}

const dateOf = (day: number) =>
  new Date(day * 86_400_000).toLocaleDateString(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' })

/** Today's puzzle, or an earlier day's from the calendar. */
export const DailyPuzzle = () => {
  const [today] = useState(dayNumber)
  const asked = Number(new URLSearchParams(useQuery()).get('day'))
  const day = Number.isInteger(asked) && asked > today - 370 && asked < today ? asked : today
  return <DailyOf key={day} day={day} today={today} />
}

const DailyOf = ({ day, today }: { day: number; today: number }) => {
  const stats = usePuzzles()
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  // Coming back to a puzzle that is done, or trying it again, doesn't count twice.
  const [before] = useState(() => usePuzzles.getState().dailyDone.includes(day))
  const load = useCallback(() => {
    setProblem(null)
    loadDaily(day).then(setPuzzle, (error: unknown) => setProblem(messageOf(error)))
  }, [day])
  useEffect(load, [load])
  const title = day === today ? "Today's puzzle" : `Puzzle of ${dateOf(day)}`
  if (!puzzle) return <PuzzleWait title={title} problem={problem} onRetry={load} />
  const streak = currentStreak(stats, today)
  const done = stats.dailyDone.includes(day)
  return (
    <PuzzleView
      key={round}
      puzzle={puzzle}
      again={before || round > 0}
      title={title}
      subtitle={day === today ? dateOf(day) : 'From the calendar'}
      corner={
        <>
          <b>{streak}</b> {streak === 1 ? 'day' : 'days'} in a row
        </>
      }
      news={
        !done
          ? day === today
            ? 'Solve it yourself to keep your streak. You can try again.'
            : 'Solve it yourself to fill in this day.'
          : day === today
            ? `That makes ${streak} ${streak === 1 ? 'day' : 'days'} in a row.`
            : 'This day is filled in now.'
      }
      next={
        done ? (
          <Button kind="primary" onClick={() => navigate('/puzzles/rated')}>
            Rated puzzles
          </Button>
        ) : (
          <Button kind="primary" onClick={() => setRound(round + 1)}>
            Try again
          </Button>
        )
      }
      onEnd={(solved) => {
        if (solved) solveDaily(day, today)
      }}
    />
  )
}

const pickRated = (seen: ReadonlySet<string>) => {
  const { rating, push } = usePuzzles.getState()
  return findPuzzle(rating + PUSH[push], seen)
}

export const RatedPuzzles = () => {
  const rating = usePuzzles((state) => state.rating)
  const { puzzle, problem, next } = usePuzzleFlow(pickRated)
  const [change, setChange] = useState<number | null>(null)
  if (!puzzle || problem) return <PuzzleWait title="Rated puzzles" problem={problem} onRetry={() => void next()} />
  return (
    <PuzzleView
      key={puzzle.id}
      puzzle={puzzle}
      title="Rated puzzles"
      subtitle={`This one is rated ${puzzle.rating}`}
      corner={
        <>
          You <b>{rating}</b>
        </>
      }
      news={change === null ? null : `${change >= 0 ? `Up ${change}` : `Down ${-change}`}. Your puzzle rating is ${rating}.`}
      next={
        <Button
          kind="primary"
          onClick={() => {
            setChange(null)
            void next()
          }}
        >
          Next puzzle
        </Button>
      }
      onFirstTry={(clean) => {
        markSeen(puzzle)
        setChange(rateFirstTry(puzzle, clean))
      }}
    />
  )
}

/** Practice with one category. */
export const ThemePuzzles = () => {
  const id = usePath().split('/').at(-1) ?? ''
  const category = findCategory(id)
  useEffect(() => {
    if (!category) navigate('/puzzles', { replace: true })
  }, [category])
  return category ? (
    <Practice key={id} kind={id} title={category.name} news={<MedalProgress category={id} />} />
  ) : null
}

/** A mix of every category in one group. */
export const MixedPuzzles = () => {
  const id = usePath().split('/').at(-1) ?? ''
  const group = findGroup(id)
  useEffect(() => {
    if (!group) navigate('/puzzles', { replace: true })
  }, [group])
  const kind = useMemo(() => group?.items.map((item) => item.id) ?? [], [group])
  return group ? <Practice key={id} kind={kind} title={`${group.name}, mixed`} news={null} /> : null
}

const Practice = ({ kind, title, news }: { kind: Kind; title: string; news: ReactNode }) => {
  // A little easier than rated puzzles, because the goal is to learn the pattern.
  const pick = useCallback(
    (seen: ReadonlySet<string>) => {
      const { rating, push } = usePuzzles.getState()
      return findPuzzle(rating - 80 + PUSH[push], seen, kind)
    },
    [kind],
  )
  const { puzzle, problem, next } = usePuzzleFlow(pick)
  const [run, setRun] = useState(0)
  if (!puzzle || problem) return <PuzzleWait title={title} problem={problem} onRetry={() => void next()} />
  return (
    <PuzzleView
      key={puzzle.id}
      puzzle={puzzle}
      title={title}
      subtitle="Practice"
      corner={
        <>
          In a row <b>{run}</b>
        </>
      }
      news={news}
      next={
        <Button kind="primary" onClick={() => void next()}>
          Next puzzle
        </Button>
      }
      onFirstTry={(clean) => {
        markSeen(puzzle)
        setRun((count) => (clean ? count + 1 : 0))
      }}
    />
  )
}

/** The puzzles that went wrong, oldest first, until none are left. */
export const MistakePuzzles = () => {
  const [list] = useState(() => usePuzzles.getState().mistakes)
  const left = usePuzzles((state) => state.mistakes.length)
  const [at, setAt] = useState(0)
  const puzzle = list[at]
  if (!puzzle) {
    return (
      <main className="page" data-narrow="">
        <PageHead title="Your mistakes" back="/puzzles" />
        <Box className="stack">
          <p>
            {left
              ? `That was the last one for now. ${left} ${left === 1 ? 'puzzle is' : 'puzzles are'} still waiting for a clean solve.`
              : 'Nothing to repair. Every puzzle that goes wrong comes here, so you can solve it again later.'}
          </p>
          <Button kind="primary" size="large" wide onClick={() => navigate('/puzzles')}>
            All puzzles
          </Button>
        </Box>
      </main>
    )
  }
  return (
    <PuzzleView
      key={`${puzzle.id}${at}`}
      puzzle={puzzle}
      again
      title="Your mistakes"
      subtitle={`${at + 1} of ${list.length}`}
      corner={
        <>
          Left <b>{left}</b>
        </>
      }
      news={left < list.length - at ? 'Repaired. It leaves this list.' : 'It stays here until you solve it without help.'}
      next={
        <Button kind="primary" onClick={() => setAt(at + 1)}>
          Next puzzle
        </Button>
      }
    />
  )
}

// ---- Against the clock, and without one ----

const LIVES = 3
/** Starts easy and gets harder with every puzzle. */
const rushRating = (position: number) => Math.min(2700, 480 + position * 38)
const pickRush = (seen: ReadonlySet<string>, position: number) => findPuzzle(rushRating(position), seen)

const Score = ({ score, record, best, onAgain }: { score: number; record: boolean; best: number; onAgain: () => void }) => (
  <Box className="rush-over">
    <h2 className="box-title">You solved</h2>
    <Medal value={score} size="large" />
    <p>{record ? 'That is your best run yet.' : `Your best is ${best}.`}</p>
    <div className="row">
      <Button kind="primary" size="large" onClick={onAgain}>
        Go again
      </Button>
      <Button size="large" onClick={() => navigate('/puzzles')}>
        All puzzles
      </Button>
    </div>
  </Box>
)

const LENGTHS: readonly { value: RushLength; label: string }[] = [
  { value: 3, label: '3 minutes' },
  { value: 5, label: '5 minutes' },
]

export const PuzzleRush = () => {
  const [stage, setStage] = useState<'ready' | 'run' | 'over'>('ready')
  const [minutes, setMinutes] = useState<RushLength>(3)
  const [score, setScore] = useState(0)
  const [record, setRecord] = useState(false)
  const best = usePuzzles((state) => (minutes === 5 ? state.rushLongBest : state.rushBest))
  const finish = useCallback(
    (points: number) => {
      setScore(points)
      setRecord(finishRush(points, minutes))
      setStage('over')
      signal('end')
      announce(`Time's up. You solved ${points}.`)
    },
    [minutes],
  )
  if (stage === 'run') return <RushRun minutes={minutes} onFinish={finish} />
  return (
    <main className="page" data-narrow="">
      <PageHead title="Puzzle rush" back="/puzzles" />
      {stage === 'ready' ? (
        <Box className="stack" data-gap="large">
          <p>Solve as many puzzles as you can. They start easy, and every one is harder than the last.</p>
          <Choices legend="How long" options={LENGTHS} value={minutes} onChange={setMinutes} minWidth={120} />
          <ul className="rush-rules">
            <li>
              <span className="icon-btn" aria-hidden="true">
                <ClockIcon />
              </span>
              {minutes === 5 ? 'Five' : 'Three'} minutes
            </li>
            <li>
              <span className="icon-btn" aria-hidden="true">
                <CloseIcon />
              </span>
              The third mistake ends it
            </li>
            <li>
              <Medal value={best} />
              Your best
            </li>
          </ul>
          <Button kind="primary" size="large" wide onClick={() => setStage('run')}>
            Start
          </Button>
        </Box>
      ) : (
        <Score score={score} record={record} best={best} onAgain={() => setStage('run')} />
      )}
    </main>
  )
}

const RushRun = ({ minutes, onFinish }: { minutes: RushLength; onFinish: (score: number) => void }) => {
  const { puzzle, problem, next } = usePuzzleFlow(pickRush)
  const [score, setScore] = useState(0)
  const [lost, setLost] = useState(0)
  const [deadline, setDeadline] = useState<number | null>(null)
  const points = useRef(0)
  const over = useRef(false)

  // The clock starts when the first puzzle is on the board, not while it downloads.
  const ready = Boolean(puzzle)
  useEffect(() => {
    if (ready) setDeadline((current) => current ?? Date.now() + minutes * 60_000)
  }, [ready, minutes])

  const end = useCallback(() => {
    if (over.current) return
    over.current = true
    onFinish(points.current)
  }, [onFinish])

  const onEnd = (solved: boolean) => {
    if (puzzle) markSeen(puzzle)
    if (solved) {
      points.current += 1
      setScore(points.current)
      window.setTimeout(() => void next(), 260)
      return
    }
    const mistakes = lost + 1
    setLost(mistakes)
    window.setTimeout(() => (mistakes >= LIVES ? end() : void next()), 650)
  }

  if (!puzzle || problem) return <PuzzleWait title="Puzzle rush" problem={problem} onRetry={() => void next()} />
  return (
    <PuzzleView
      key={puzzle.id}
      rush
      oneTry
      puzzle={puzzle}
      title="Puzzle rush"
      subtitle={`${score} solved`}
      corner={
        <>
          <span className="strikes" role="img" aria-label={`${lost} of ${LIVES} mistakes`}>
            {Array.from({ length: LIVES }, (_, index) => (
              <i key={index} data-lost={index < lost || undefined}>
                {index < lost ? '✕' : ''}
              </i>
            ))}
          </span>
          {deadline && <RushClock deadline={deadline} onEnd={end} />}
        </>
      }
      onEnd={onEnd}
    />
  )
}

const RushClock = ({ deadline, onEnd }: { deadline: number; onEnd: () => void }) => {
  const [left, setLeft] = useState(() => Math.max(0, deadline - Date.now()))
  useEffect(() => {
    const tick = () => {
      const now = Math.max(0, deadline - Date.now())
      setLeft(now)
      if (!now) onEnd()
    }
    tick()
    const timer = setInterval(tick, 200)
    return () => clearInterval(timer)
  }, [deadline, onEnd])
  const seconds = Math.ceil(left / 1000)
  return (
    <b className="rush-time" data-low={seconds <= 20 || undefined} role="timer" aria-label={`${seconds} seconds left`}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </b>
  )
}

/** No clock, but the first mistake ends it. */
export const PuzzleStreak = () => {
  const [stage, setStage] = useState<'ready' | 'run' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [record, setRecord] = useState(false)
  const best = usePuzzles((state) => state.streakBest)
  const finish = useCallback((points: number) => {
    setScore(points)
    setRecord(finishStreak(points))
    setStage('over')
    signal('end')
    announce(`The streak is over. You solved ${points}.`)
  }, [])
  if (stage === 'run') return <StreakRun onFinish={finish} />
  return (
    <main className="page" data-narrow="">
      <PageHead title="Puzzle streak" back="/puzzles" />
      {stage === 'ready' ? (
        <Box className="stack" data-gap="large">
          <p>Take all the time you need. Every puzzle is harder than the last, and one wrong move ends the streak.</p>
          <ul className="rush-rules" data-two="">
            <li>
              <span className="icon-btn" aria-hidden="true">
                <StreakIcon />
              </span>
              One mistake ends it
            </li>
            <li>
              <Medal value={best} />
              Your best
            </li>
          </ul>
          <Button kind="primary" size="large" wide onClick={() => setStage('run')}>
            Start
          </Button>
        </Box>
      ) : (
        <Score score={score} record={record} best={best} onAgain={() => setStage('run')} />
      )}
    </main>
  )
}

const StreakRun = ({ onFinish }: { onFinish: (score: number) => void }) => {
  const { puzzle, problem, next } = usePuzzleFlow(pickRush)
  const [score, setScore] = useState(0)
  const onEnd = (solved: boolean) => {
    if (puzzle) markSeen(puzzle)
    if (solved) {
      setScore(score + 1)
      window.setTimeout(() => void next(), 420)
    } else window.setTimeout(() => onFinish(score), 1100)
  }
  if (!puzzle || problem) return <PuzzleWait title="Puzzle streak" problem={problem} onRetry={() => void next()} />
  return (
    <PuzzleView
      key={puzzle.id}
      rush
      oneTry
      puzzle={puzzle}
      title="Puzzle streak"
      subtitle={`This one is rated ${puzzle.rating}`}
      corner={
        <>
          Solved <b>{score}</b>
        </>
      }
      onEnd={onEnd}
    />
  )
}
