import { useEffect, useMemo, useRef, useState } from 'react'
import { Board } from '../board/Board.tsx'
import { MoveMark } from '../board/MoveMark.tsx'
import type { Badge, Shape } from '../board/types.ts'
import type { MoveInput, Square } from '../core/index.ts'
import { Stars } from '../learn/Stars.tsx'
import { finishLesson, starsFor } from '../learn/learn-store.ts'
import { findLesson, lessonAfter } from '../learn/lessons.ts'
import type { Lesson, Task } from '../learn/lessons.ts'
import { TaskRun } from '../learn/task-run.ts'
import { BackIcon, HintIcon, UndoIcon } from '../menu/icons.tsx'
import { goBack, navigate, usePath } from '../router.tsx'
import { moveFeedback, signal } from '../sound/play.ts'
import { announce } from '../state/announce.ts'
import { useTheme } from '../state/theme-store.ts'
import { Box, Button, IconButton, PageHead } from '../ui/controls.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import './game.css'
import './puzzles.css'
import './learn.css'

export const LessonScreen = () => {
  const id = usePath().split('/')[3] ?? ''
  const lesson = findLesson(id)
  if (lesson) return <Running key={id} lesson={lesson} />
  return (
    <main className="page" data-narrow="">
      <PageHead title="Lesson" back="/learn" />
      <Box className="stack">
        <p>There is no lesson here.</p>
        <Button onClick={() => navigate('/learn', { replace: true })}>See all lessons</Button>
      </Box>
    </main>
  )
}

interface View {
  fen: string
  last: { from: Square; to: Square } | null
  badge: Badge | null
  phase: 'do' | 'wrong' | 'done'
  why: string | null
  left: readonly Square[]
  help: MoveInput | null
}

const opening = (run: TaskRun, task: Task): View => ({
  fen: task.fen,
  last: task.last ? { from: task.last[0], to: task.last[1] } : null,
  badge: null,
  phase: 'do',
  why: null,
  left: run.left,
  help: null,
})

/** How long a wrong move stays on the board before it goes back. */
const LOOK = 900

const Running = ({ lesson }: { lesson: Lesson }) => {
  const theme = useTheme((state) => state.theme)
  const [index, setIndex] = useState(0)
  const [stars, setStars] = useState<number | null>(null)
  const task = lesson.tasks[index] as Task
  const [run, setRun] = useState(() => new TaskRun(task))
  const [view, setView] = useState<View>(() => opening(run, task))
  /** Begins a task, or the same one again. */
  const begin = (at: number) => {
    const fresh = new TaskRun(lesson.tasks[at] as Task)
    clearTimeout(timer.current)
    setIndex(at)
    setRun(fresh)
    setView(opening(fresh, fresh.task))
  }
  const slips = useRef(0)
  const timer = useRef(0)
  const next = useRef<HTMLDivElement>(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => announce(task.text), [task])
  useEffect(() => {
    if (view.phase === 'done') next.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [view.phase, stars])

  const attempt = (input: MoveInput) => {
    if (view.phase === 'done') return
    clearTimeout(timer.current)
    const tried = run.attempt(input)
    if (!tried) return
    const last = { from: tried.move.from, to: tried.move.to }
    if (tried.result === 'wrong') {
      slips.current += 1
      signal('wrong')
      announce(tried.why)
      setView((now) => ({ ...now, fen: tried.move.fenAfter, last, badge: { square: last.to, kind: 'wrong' }, phase: 'wrong', why: tried.why, help: null }))
      timer.current = window.setTimeout(() => setView({ ...opening(run, task), fen: run.game.fen, left: run.left, why: tried.why }), LOOK)
      return
    }
    moveFeedback(tried.move)
    const done = tried.result === 'done'
    if (done || run.left.length < view.left.length) window.setTimeout(() => signal('right'), 90)
    if (done) {
      if (run.long) slips.current += 1
      announce(task.done)
    }
    setView({ fen: run.game.fen, last, badge: done ? { square: last.to, kind: tried.move.mate ? 'mate' : 'right' } : null, phase: done ? 'done' : 'do', why: null, left: run.left, help: null })
  }

  const goOn = () => {
    if (index + 1 < lesson.tasks.length) {
      begin(index + 1)
      return
    }
    const earned = starsFor(slips.current)
    finishLesson(lesson.id, earned)
    setStars(earned)
    signal('medal')
  }
  const help = () => {
    slips.current += 1
    const move = run.help()
    if (!move) return
    announce(`From ${move.from} to ${move.to}`)
    setView((now) => ({ ...now, help: move, why: null }))
  }

  const shapes = useMemo<readonly Shape[]>(() => (view.help ? [{ from: view.help.from, to: view.help.to, tone: 'good' }] : []), [view.help])
  const coins = useMemo(
    () => (task.goal.kind === 'coins' ? task.goal.coins.map((square) => ({ square, taken: !view.left.includes(square) })) : []),
    [task, view.left],
  )
  const destinations = useMemo(() => run.destinations(), [run, view.fen]) // oxlint-disable-line react-hooks/exhaustive-deps
  const following = lessonAfter(lesson.id)

  return (
    <main className="game puzzle lesson" data-lesson={lesson.id} data-task={index + 1} data-phase={stars === null ? view.phase : 'finished'} data-from={view.help?.from} data-to={view.help?.to}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/learn')}>
          <BackIcon />
        </IconButton>
        <FitTitle title={lesson.title} note={stars === null ? `${index + 1} of ${lesson.tasks.length}` : 'Finished'} />
      </header>
      <div className="game-top steps" aria-hidden="true">
        {lesson.tasks.map((_, step) => (
          <i key={step} data-done={step < index || (step === index && view.phase === 'done') || undefined} data-now={step === index || undefined} />
        ))}
      </div>
      <div className="game-board">
        <Board
          key={index}
          fen={view.fen}
          orientation="w"
          destinations={destinations}
          movable={view.phase === 'do' ? 'w' : null}
          lastMove={view.last}
          check={null}
          shapes={shapes}
          badge={view.badge}
          coins={coins}
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={attempt}
          label={`Lesson: ${lesson.title}`}
        />
      </div>
      <div className="puzzle-note">
        {stars !== null ? (
          <>
            <div className="lesson-end">
              <h2>Lesson done</h2>
              <Stars value={stars} size="large" />
            </div>
            <p className="lesson-text">{lesson.tip}</p>
          </>
        ) : (
          <>
            {view.phase === 'done' ? (
              <p className="lesson-text" data-tone="good">
                <MoveMark kind="right" /> {task.done}
              </p>
            ) : (
              <p className="lesson-text">{task.text}</p>
            )}
            {view.why && (
              <p className="puzzle-prompt" data-tone="bad">
                {view.why}
              </p>
            )}
          </>
        )}
      </div>
      <div className="game-deck" ref={next}>
        {stars !== null ? (
          <div className="deck" data-over="">
            {following ? (
              <Button kind="primary" onClick={() => navigate(`/learn/lesson/${following.id}`, { replace: true })}>
                Next: {following.title}
              </Button>
            ) : (
              <Button kind="primary" onClick={() => navigate('/computer')}>
                Play a game
              </Button>
            )}
            <Button onClick={() => goBack('/learn')}>All lessons</Button>
          </div>
        ) : view.phase === 'done' ? (
          <div className="deck" data-over="">
            <Button kind="primary" onClick={goOn}>
              {index + 1 < lesson.tasks.length ? 'Next' : 'Finish'}
            </Button>
          </div>
        ) : (
          <div className="deck">
            <button type="button" className="deck-btn" disabled={!run.moves} onClick={() => begin(index)}>
              <UndoIcon />
              Start over
            </button>
            <button type="button" className="deck-btn" disabled={Boolean(view.help)} onClick={help}>
              <HintIcon />
              Show me
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
