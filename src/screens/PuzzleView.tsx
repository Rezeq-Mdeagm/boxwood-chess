import { ArrowLeft, Eye, FlipHorizontal2, Lightbulb, Palette, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Board } from '../board/Board.tsx'
import { colorName, opposite, readTypedMove } from '../core/index.ts'
import type { Puzzle } from '../core/index.ts'
import { explain } from '../puzzles/themes.ts'
import { usePuzzle } from '../puzzles/use-puzzle.ts'
import type { PuzzleEvents } from '../puzzles/use-puzzle.ts'
import { goBack, navigate } from '../router.tsx'
import { useTheme } from '../state/theme-store.ts'
import { Button, IconButton } from '../ui/controls.tsx'
import { TypeMove } from '../ui/TypeMove.tsx'
import './game.css'
import './puzzles.css'

interface PuzzleViewProps extends PuzzleEvents {
  puzzle: Puzzle
  title: string
  subtitle: ReactNode
  /** Shown above the board on the right: a rating, a clock or a score. */
  corner?: ReactNode
  /** One line after the puzzle, such as a rating change. */
  news?: ReactNode
  /** The main button once the puzzle is over. */
  next?: ReactNode
  rush?: boolean
}

/** Solving one puzzle. Give it a new `key` for each puzzle. */
export const PuzzleView = ({ puzzle, title, subtitle, corner, news, next, rush = false, ...events }: PuzzleViewProps) => {
  const theme = useTheme((state) => state.theme)
  const state = usePuzzle(puzzle, events)
  const { run, phase, ended } = state
  const [flipped, setFlipped] = useState(false)
  const note = useRef<HTMLDivElement>(null)
  const side = colorName(run.solver)

  useEffect(() => {
    if (ended && !rush) note.current?.focus({ preventScroll: true })
  }, [ended, rush])

  const explore = () => {
    const moves = puzzle.moves.join(',')
    navigate(`/explore?fen=${encodeURIComponent(puzzle.fen)}&moves=${moves}&at=1&side=${run.solver}`)
  }
  const ideas = explain(puzzle.themes)
  const main = ideas[0]

  return (
    <main className="game puzzle" data-puzzle={puzzle.id} data-phase={phase}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/puzzles')}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <div className="game-title">
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <IconButton label="Board and pieces" onClick={() => navigate('/board')}>
          <Palette aria-hidden="true" />
        </IconButton>
      </header>
      <div className="game-top puzzle-top">
        <span className="player-side" data-color={run.solver} aria-hidden="true" />
        <strong>{side} to move</strong>
        <span className="puzzle-corner">{corner}</span>
      </div>
      <div className="game-board">
        <Board
          fen={state.fen}
          orientation={flipped ? opposite(run.solver) : run.solver}
          {...(state.destinations ? { destinations: state.destinations } : {})}
          movable={state.canMove ? 'turn' : null}
          lastMove={state.lastMove}
          check={state.check}
          hint={state.hintSquares}
          badge={state.badge}
          drawable
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={state.attempt}
          label={`Puzzle, ${side.toLowerCase()} at the bottom`}
        />
      </div>
      <div className="puzzle-note" ref={note} tabIndex={-1}>
        {ended && !rush ? (
          <>
            <h2>{phase === 'solved' ? 'Solved' : 'The solution'}</h2>
            {main && (
              <p>
                <strong>{main.name}.</strong> {main.text}
              </p>
            )}
            {ideas.length > 1 && (
              <p className="muted small">Also: {ideas.slice(1, 4).map((idea) => idea.name.toLowerCase()).join(', ')}</p>
            )}
            {news && <p className="puzzle-news">{news}</p>}
          </>
        ) : (
          <p className="puzzle-prompt" data-tone={phase === 'wrong' || phase === 'retry' ? 'bad' : undefined}>
            {prompt(phase, side)}
          </p>
        )}
      </div>
      <div className="game-deck">
        {ended && !rush ? (
          <div className="deck" data-over="">
            {next}
            <Button onClick={explore}>
              <Search aria-hidden="true" size={20} />
              Explore
            </Button>
          </div>
        ) : (
          !rush && (
            <>
              <div className="deck">
                <button type="button" className="deck-btn" disabled={!state.canMove || Boolean(state.hintSquares?.to)} onClick={state.askHint}>
                  <Lightbulb aria-hidden="true" />
                  {state.hintSquares && !state.hintSquares.to ? 'Show where' : 'Hint'}
                </button>
                <button type="button" className="deck-btn" disabled={!state.canMove} onClick={state.showSolution}>
                  <Eye aria-hidden="true" />
                  Solution
                </button>
                <button type="button" className="deck-btn" onClick={() => setFlipped(!flipped)}>
                  <FlipHorizontal2 aria-hidden="true" />
                  Flip
                </button>
              </div>
              <TypeMove
                disabled={!state.canMove}
                onMove={(text) => {
                  const result = readTypedMove(run.game, text)
                  if (!result.ok) return result.message
                  state.attempt(result.move)
                  return null
                }}
              />
            </>
          )
        )}
      </div>
    </main>
  )
}

const prompt = (phase: string, side: string): string => {
  switch (phase) {
    case 'setup':
      return 'Watch the last move…'
    case 'wrong':
      return 'Not that one.'
    case 'retry':
      return 'Not that one. Try another move, or ask for a hint or the solution.'
    case 'reply':
      return 'Right. Keep going.'
    case 'showing':
      return 'Here is how it goes…'
    default:
      return `Find the best move for ${side}.`
  }
}

/** Shown while puzzles load, and when they can't be. */
export const PuzzleWait = ({ title, problem, onRetry }: { title: string; problem: string | null; onRetry: () => void }) => (
  <main className="page" data-narrow="">
    <header className="page-head">
      <IconButton label="Back" onClick={() => goBack('/puzzles')}>
        <ArrowLeft aria-hidden="true" />
      </IconButton>
      <h1>{title}</h1>
    </header>
    {problem ? (
      <div className="stack">
        <p>{problem}</p>
        <div className="row">
          <Button kind="primary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      </div>
    ) : (
      <div className="loading" role="status">
        Setting up the board…
      </div>
    )}
  </main>
)
