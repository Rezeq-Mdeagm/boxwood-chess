import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Board } from '../board/Board.tsx'
import type { Badge } from '../board/types.ts'
import { colorName, opposite } from '../core/index.ts'
import type { Color, Square } from '../core/index.ts'
import { recordSquares, useLearn } from '../learn/learn-store.ts'
import { BackIcon, UndoIcon } from '../menu/icons.tsx'
import { goBack, navigate, usePath } from '../router.tsx'
import { prepareSound, signal } from '../sound/play.ts'
import { useTheme } from '../state/theme-store.ts'
import { Button, IconButton } from '../ui/controls.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import './game.css'
import './puzzles.css'
import './learn.css'

const SECONDS = 30
const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1'

/** Any square but the one before, so the same name never comes twice in a row. */
const another = (last: Square | null): Square => {
  for (;;) {
    const square = `${'abcdefgh'[Math.floor(Math.random() * 8)]}${1 + Math.floor(Math.random() * 8)}` as Square
    if (square !== last) return square
  }
}

export const FindSquare = () => {
  const side: Color = usePath().split('/')[3] === 'b' ? 'b' : 'w'
  return <Finding key={side} side={side} />
}

const Finding = ({ side }: { side: Color }) => {
  const theme = useTheme((state) => state.theme)
  const best = useLearn((state) => state.squares[side])
  const [phase, setPhase] = useState<'ready' | 'play' | 'over'>('ready')
  const [target, setTarget] = useState<Square>(() => another(null))
  const [next, setNext] = useState<Square>(() => another(null))
  const [score, setScore] = useState(0)
  const [record, setRecord] = useState(false)
  const [missed, setMissed] = useState<Square | null>(null)
  const [badge, setBadge] = useState<Badge | null>(null)
  const [left, setLeft] = useState(SECONDS)
  const ends = useRef(0)
  const found = useRef(0)

  const finish = useCallback(() => {
    setPhase('over')
    setBadge(null)
    const better = recordSquares(side, found.current)
    setRecord(better)
    signal(better ? 'medal' : 'end')
  }, [side])

  useEffect(() => {
    if (phase !== 'play') return
    const timer = window.setInterval(() => {
      const rest = Math.ceil((ends.current - performance.now()) / 1000)
      setLeft(Math.max(0, rest))
      if (rest <= 0) finish()
    }, 100)
    return () => window.clearInterval(timer)
  }, [phase, finish])

  const start = () => {
    prepareSound()
    found.current = 0
    ends.current = performance.now() + SECONDS * 1000
    setScore(0)
    setMissed(null)
    setBadge(null)
    setLeft(SECONDS)
    setTarget(another(null))
    setNext(another(null))
    setPhase('play')
  }

  const tap = (event: PointerEvent) => {
    if (phase !== 'play') return
    const square = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((element) => (element as HTMLElement).dataset?.['sq'])
      .find(Boolean) as Square | undefined
    if (!square) return
    if (square === target) {
      found.current += 1
      signal('right')
      setScore(found.current)
      setMissed(null)
      setTarget(next === square ? another(square) : next)
      setNext(another(next))
    } else {
      signal('wrong')
      setMissed(square)
    }
    setBadge({ square, kind: square === target ? 'right' : 'wrong' })
  }

  return (
    <main className="game puzzle finder" data-phase={phase} data-target={target}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/learn/squares')}>
          <BackIcon />
        </IconButton>
        <FitTitle title="Find the square" note={`From ${colorName(side)}'s side. Best: ${best}`} />
      </header>
      <div className="game-top puzzle-top">
        <strong>{score} found</strong>
        <span className="puzzle-corner">
          <b className="finder-time" data-low={(phase === 'play' && left <= 5) || undefined}>
            {left}
          </b>
          seconds
        </span>
      </div>
      <div className="game-board">
        <Board fen={EMPTY} orientation={side} movable={null} badge={badge} coordinates="hidden" frame={theme.frame} label="An empty board" />
        <div className="finder-layer" onPointerDown={tap} />
      </div>
      <div className="puzzle-note finder-note">
        {phase === 'play' ? (
          <>
            <p className="finder-target" key={target}>
              {target}
            </p>
            <p className="muted">{missed ? `That was ${missed}` : `Next: ${next}`}</p>
          </>
        ) : phase === 'over' ? (
          <>
            <h2>{record ? 'A new best' : 'Time is up'}</h2>
            <p>
              You found {score} {score === 1 ? 'square' : 'squares'}. {score < 10 ? 'The files go from a to h, and the rows count up from White.' : 'Well done.'}
            </p>
          </>
        ) : (
          <p className="puzzle-prompt">
            A name appears here, such as e4. Tap that square on the board. {side === 'w' ? 'The square a1 is at the bottom left.' : 'The square h8 is at the bottom left.'}
          </p>
        )}
      </div>
      <div className="game-deck">
        {phase !== 'play' && (
          <div className="deck" data-over="">
            <Button kind="primary" onClick={start}>
              {phase === 'over' ? 'Again' : 'Start'}
            </Button>
            <button type="button" className="deck-btn" onClick={() => navigate(`/learn/find/${opposite(side)}`, { replace: true })}>
              <UndoIcon />
              Other side
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
