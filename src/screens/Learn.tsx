import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { startEnding } from '../engine/opponent.ts'
import { warmUpEngine } from '../engine/engine.ts'
import { Stars } from '../learn/Stars.tsx'
import { ENDINGS } from '../learn/endings.ts'
import { lessonsDone, linesDone, nextLesson, useLearn } from '../learn/learn-store.ts'
import { CHAPTERS, LESSONS } from '../learn/lessons.ts'
import { OPENINGS } from '../learn/openings.ts'
import type { OpeningStudy } from '../learn/openings.ts'
import { CrownIcon, NextIcon } from '../menu/icons.tsx'
import { Link, navigate, usePath } from '../router.tsx'
import { Box, Button, PageHead } from '../ui/controls.tsx'
import { Medal } from '../ui/Medal.tsx'
import './puzzles.css'
import './learn.css'

const TABS = [
  { id: 'lessons', name: 'Lessons', piece: 'wn' },
  { id: 'openings', name: 'Openings', piece: 'wp' },
  { id: 'endings', name: 'Endings', piece: 'wr' },
  { id: 'squares', name: 'Squares', piece: null },
] as const

export const Learn = () => {
  const open = usePath().split('/')[2] ?? 'lessons'
  const tab = TABS.find((entry) => entry.id === open) ?? TABS[0]
  // Switching sections replaces the address, so Back always leads to the main menu.
  const pick = (id: string) => navigate(id === 'lessons' ? '/learn' : `/learn/${id}`, { replace: true })
  return (
    <main className="page">
      <PageHead title="Learn" />
      <div className="learn">
        <div className="group-tabs learn-tabs" role="tablist" aria-label="What to learn">
          {TABS.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              id={`tab-${entry.id}`}
              aria-selected={entry === tab}
              aria-controls="learn-panel"
              tabIndex={entry === tab ? 0 : -1}
              onClick={() => pick(entry.id)}
              onKeyDown={(event) => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
                const next = step && TABS[(index + step + TABS.length) % TABS.length]
                if (!next) return
                pick(next.id)
                document.getElementById(`tab-${next.id}`)?.focus()
              }}
            >
              {entry.piece ? <span className="pc-still" data-p={entry.piece} aria-hidden="true" /> : <b className="tab-square" aria-hidden="true">e4</b>}
              {entry.name}
            </button>
          ))}
        </div>
        <div id="learn-panel" role="tabpanel" aria-labelledby={`tab-${tab.id}`} className="learn-panel">
          {tab.id === 'lessons' ? <Lessons /> : tab.id === 'openings' ? <Openings /> : tab.id === 'endings' ? <Endings /> : <Squares />}
        </div>
      </div>
    </main>
  )
}

const Lessons = () => {
  const stats = useLearn()
  const done = lessonsDone(stats)
  const next = nextLesson(stats)
  return (
    <>
      <Box className="learn-lead">
        <img className="learn-art" src="/menu/learn.webp" width={290} height={281} alt="" draggable={false} />
        <div className="learn-lead-text">
          <h2>{done ? (next ? 'Keep going' : 'All lessons done') : 'Start from zero'}</h2>
          <p>{next ? `${LESSONS.length} short lessons, from how the pieces move to your first checkmates.` : 'You know the rules and the first tricks. Time to use them.'}</p>
          <p className="learn-count">
            <span className="tier-bar" data-tier="gold" aria-hidden="true">
              <i style={{ transform: `scaleX(${(done / LESSONS.length).toFixed(3)})` }} />
            </span>
            <span>
              {done} of {LESSONS.length} done
            </span>
          </p>
        </div>
        <Button kind="primary" size="large" wide onClick={() => navigate(next ? `/learn/lesson/${next.id}` : '/computer')}>
          {next ? `${done ? 'Next' : 'Begin'}: ${next.title}` : 'Play the computer'}
        </Button>
      </Box>
      {CHAPTERS.map((chapter) => (
        <Box key={chapter.id}>
          <h2>{chapter.title}</h2>
          <div className="themes lesson-tiles">
            {chapter.lessons.map((lesson) => (
              <Link key={lesson.id} className="tile lesson-tile" to={`/learn/lesson/${lesson.id}`} data-next={lesson === next || undefined}>
                <span className="pc-still" data-p={`w${lesson.piece}`} aria-hidden="true" />
                <strong>{lesson.title}</strong>
                <small>{lesson.note}</small>
                <Stars value={stats.lessons[lesson.id] ?? 0} />
              </Link>
            ))}
          </div>
        </Box>
      ))}
    </>
  )
}

const Openings = () => (
  <>
    <OpeningList title="When you play White" list={OPENINGS.filter((study) => study.side === 'w')}>
      Learn the first moves of real openings, one line at a time: first with help, then from memory.
    </OpeningList>
    <OpeningList title="When you play Black" list={OPENINGS.filter((study) => study.side === 'b')} />
  </>
)

const OpeningList = ({ title, list, children }: { title: string; list: readonly OpeningStudy[]; children?: ReactNode }) => {
  const stats = useLearn()
  return (
    <Box>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      <div className="opening-tiles">
        {list.map((study) => {
          const done = linesDone(stats, study.id)
          return (
            <Link key={study.id} className="tile opening-tile" to={`/learn/opening/${study.id}`}>
              <strong>{study.name}</strong>
              <span className="tier-bar" data-tier="gold" aria-hidden="true">
                <i style={{ transform: `scaleX(${(done / study.lines.length).toFixed(3)})` }} />
              </span>
              <small>
                {done} of {study.lines.length} lines
              </small>
            </Link>
          )
        })}
      </div>
    </Box>
  )
}

const Endings = () => {
  const records = useLearn((state) => state.endings)
  useEffect(warmUpEngine, [])
  return (
    <Box>
      <h2>Play it to the end</h2>
      <p>Winning a won game is a skill of its own. The computer defends at full strength, and the coach tells you when a win or a draw slips away.</p>
      <div className="ending-tiles">
        {ENDINGS.map((ending) => {
          const record = records[ending.id]
          return (
            <button
              key={ending.id}
              type="button"
              className="tile ending-tile"
              onClick={() => {
                startEnding(ending)
                navigate('/game')
              }}
            >
              <span className="pc-still" data-p={`${ending.side}${ending.piece}`} aria-hidden="true" />
              <span className="ending-text">
                <strong>{ending.title}</strong>
                <small>{ending.note}</small>
                <small>
                  {ending.goal === 'win' ? 'Win it' : 'Hold the draw'}
                  {record?.tried ? `. Done ${record.won} of ${record.tried}` : ''}
                  {record?.best && ending.goal === 'win' ? `, best ${record.best} ${record.best === 1 ? 'move' : 'moves'}` : ''}
                </small>
              </span>
              {record?.won ? <CrownIcon className="roster-crown" /> : null}
            </button>
          )
        })}
      </div>
    </Box>
  )
}

const Squares = () => {
  const best = useLearn((state) => state.squares)
  return (
    <Box className="stack" data-gap="large">
      <div>
        <h2>Find the square</h2>
        <p>Every square has a name, like e4. Knowing them by heart makes it easy to read moves and to follow what others say. Find as many as you can in 30 seconds.</p>
      </div>
      <div className="square-sides">
        {(['w', 'b'] as const).map((side) => (
          <Link key={side} className="plank mode-card" to={`/learn/find/${side}`}>
            <span className="pc-still" data-p={`${side}k`} aria-hidden="true" />
            <Medal value={best[side]} label="best" />
            <span className="mode-text">
              <strong>{side === 'w' ? 'As White' : 'As Black'}</strong>
              <span>{side === 'w' ? 'a1 in the near left corner' : 'h8 in the near left corner'}</span>
            </span>
            <NextIcon className="square-go" />
          </Link>
        ))}
      </div>
    </Box>
  )
}
