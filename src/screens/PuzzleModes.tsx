import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Puzzle } from '../core/index.ts'
import { CHOICES, dayNumber, findPuzzle, loadDaily } from '../puzzles/library.ts'
import {
  countResult,
  currentStreak,
  finishRush,
  markSeen,
  rateFirstTry,
  solveDaily,
  usePuzzles,
} from '../puzzles/puzzle-store.ts'
import { PuzzleQueue } from '../puzzles/queue.ts'
import { themeName } from '../puzzles/themes.ts'
import { navigate, usePath } from '../router.tsx'
import { signal } from '../sound/play.ts'
import { announce } from '../state/announce.ts'
import { ClockIcon, CloseIcon } from '../menu/icons.tsx'
import { Box, Button, PageHead } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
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

export const DailyPuzzle = () => {
  const stats = usePuzzles()
  const [today] = useState(dayNumber)
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const load = useCallback(() => {
    setProblem(null)
    loadDaily(today).then(setPuzzle, (error: unknown) => setProblem(messageOf(error)))
  }, [today])
  useEffect(load, [load])
  if (!puzzle) return <PuzzleWait title="Today's puzzle" problem={problem} onRetry={load} />
  const streak = currentStreak(stats, today)
  const date = new Date(today * 86_400_000).toLocaleDateString(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' })
  return (
    <PuzzleView
      key={round}
      puzzle={puzzle}
      title="Today's puzzle"
      subtitle={date}
      corner={
        <>
          <b>{streak}</b> {streak === 1 ? 'day' : 'days'} in a row
        </>
      }
      news={
        stats.dailyDay === today
          ? `That makes ${streak} ${streak === 1 ? 'day' : 'days'} in a row. Come back tomorrow for the next one.`
          : 'Solve it yourself to keep your streak. You can try again.'
      }
      next={
        stats.dailyDay === today ? (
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
        if (stats.dailyDay !== today) countResult(solved)
        if (solved) solveDaily(today)
      }}
    />
  )
}

const pickRated = (seen: ReadonlySet<string>) => findPuzzle(usePuzzles.getState().rating, seen)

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
      onEnd={countResult}
    />
  )
}

export const ThemePuzzles = () => {
  const theme = usePath().split('/').at(-1) ?? ''
  const known = (CHOICES as readonly string[]).includes(theme)
  const pick = useCallback(
    // A little easier than rated puzzles, because the goal is to learn the pattern.
    (seen: ReadonlySet<string>) => findPuzzle(usePuzzles.getState().rating - 80, seen, theme),
    [theme],
  )
  useEffect(() => {
    if (!known) navigate('/puzzles', { replace: true })
  }, [known])
  return known ? <ThemeRun key={theme} theme={theme} pick={pick} /> : null
}

const ThemeRun = ({ theme, pick }: { theme: string; pick: (seen: ReadonlySet<string>) => Promise<Puzzle> }) => {
  const { puzzle, problem, next } = usePuzzleFlow(pick)
  const [solved, setSolved] = useState(0)
  const title = themeName(theme)
  if (!puzzle || problem) return <PuzzleWait title={title} problem={problem} onRetry={() => void next()} />
  return (
    <PuzzleView
      key={puzzle.id}
      puzzle={puzzle}
      title={title}
      subtitle="Practice"
      corner={
        <>
          Solved <b>{solved}</b>
        </>
      }
      next={
        <Button kind="primary" onClick={() => void next()}>
          Next puzzle
        </Button>
      }
      onFirstTry={() => markSeen(puzzle)}
      onEnd={(done) => {
        countResult(done)
        if (done) setSolved((count) => count + 1)
      }}
    />
  )
}

const RUSH_MS = 180_000
const LIVES = 3
/** Starts easy and gets harder with every puzzle. */
const rushRating = (position: number) => Math.min(2700, 480 + position * 38)
const pickRush = (seen: ReadonlySet<string>, position: number) => findPuzzle(rushRating(position), seen)

export const PuzzleRush = () => {
  const [stage, setStage] = useState<'ready' | 'run' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [record, setRecord] = useState(false)
  const best = usePuzzles((state) => state.rushBest)
  const finish = useCallback((points: number) => {
    setScore(points)
    setRecord(finishRush(points))
    setStage('over')
    signal('end')
    announce(`Time's up. You solved ${points}.`)
  }, [])
  if (stage === 'run') return <RushRun onFinish={finish} />
  return (
    <main className="page" data-narrow="">
      <PageHead title="Puzzle rush" back="/puzzles" />
      {stage === 'ready' ? (
        <Box className="stack" data-gap="large">
          <p>Solve as many puzzles as you can. They start easy, and every one is harder than the last.</p>
          <ul className="rush-rules">
            <li>
              <span className="icon-btn" aria-hidden="true">
                <ClockIcon />
              </span>
              Three minutes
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
        <Box className="rush-over">
          <h2 className="box-title">You solved</h2>
          <Medal value={score} size="large" />
          <p>{record ? 'That is your best run yet.' : `Your best is ${best}.`}</p>
          <div className="row">
            <Button kind="primary" size="large" onClick={() => setStage('run')}>
              Go again
            </Button>
            <Button size="large" onClick={() => navigate('/puzzles')}>
              All puzzles
            </Button>
          </div>
        </Box>
      )}
    </main>
  )
}

const RushRun = ({ onFinish }: { onFinish: (score: number) => void }) => {
  const { puzzle, problem, next } = usePuzzleFlow(pickRush)
  const [score, setScore] = useState(0)
  const [lost, setLost] = useState(0)
  const [deadline, setDeadline] = useState<number | null>(null)
  const points = useRef(0)
  const over = useRef(false)

  // The clock starts when the first puzzle is on the board, not while it downloads.
  const ready = Boolean(puzzle)
  useEffect(() => {
    if (ready) setDeadline((current) => current ?? Date.now() + RUSH_MS)
  }, [ready])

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
    const timer = window.setInterval(() => {
      const now = Math.max(0, deadline - Date.now())
      setLeft(now)
      if (now <= 0) onEnd()
    }, 200)
    return () => clearInterval(timer)
  }, [deadline, onEnd])
  const seconds = Math.ceil(left / 1000)
  return (
    <b className="rush-time" role="timer" data-low={seconds <= 20 || undefined}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </b>
  )
}
