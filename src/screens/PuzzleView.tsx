import { Eye, Search } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { MoveMark } from '../board/MoveMark.tsx'
import { MARKS } from '../board/marks.ts'
import { PlayBoard } from '../board/PlayBoard.tsx'
import { colorName, explainMove, explainReply, opposite, readTypedMove } from '../core/index.ts'
import type { Puzzle, PuzzleRun } from '../core/index.ts'
import { BackIcon, FlipIcon, HintIcon } from '../menu/icons.tsx'
import { explain, openingOf } from '../puzzles/themes.ts'
import { usePuzzle } from '../puzzles/use-puzzle.ts'
import type { PuzzleEvents } from '../puzzles/use-puzzle.ts'
import { goBack, navigate } from '../router.tsx'
import { useTheme } from '../state/theme-store.ts'
import { BoardTools } from '../ui/BoardTools.tsx'
import { Box, Button, IconButton, PageHead } from '../ui/controls.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { TypeMove } from '../ui/TypeMove.tsx'
import { useBoardKeys } from '../ui/use-board-keys.ts'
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
  /** Fast modes have no hints, no moves to step through and no explanations. */
  rush?: boolean
}

/** Solving one puzzle. Give it a new `key` for each puzzle. */
export const PuzzleView = ({ puzzle, title, subtitle, corner, news, next, rush = false, ...events }: PuzzleViewProps) => {
  const theme = useTheme((state) => state.theme)
  const state = usePuzzle(puzzle, events)
  const { run, phase, ended, ply, live, look } = state
  const [flipped, setFlipped] = useState(false)
  const note = useRef<HTMLDivElement>(null)
  const side = colorName(run.solver)

  useEffect(() => {
    if (ended && !rush) note.current?.focus({ preventScroll: true })
  }, [ended, rush])
  useEffect(() => {
    note.current?.scrollTo({ top: 0 })
  }, [ply, ended])
  useBoardKeys(ply, state.canMove, look)

  const explore = () => {
    const moves = puzzle.moves.join(',')
    navigate(`/explore?fen=${encodeURIComponent(puzzle.fen)}&moves=${moves}&at=1&side=${run.solver}`)
  }
  const first = puzzle.fen.split(' ')
  // While solving, the move to talk about is the last one the player got right.
  const told = !live || ended ? ply : phase === 'play' ? ply - 1 : ply

  return (
    <main className="game puzzle" data-puzzle={puzzle.id} data-phase={phase} data-rush={rush || undefined}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/puzzles')}>
          <BackIcon />
        </IconButton>
        <FitTitle title={title} note={subtitle} />
        <BoardTools />
      </header>
      <div className="game-top puzzle-top">
        <span className="player-side" data-color={run.solver} aria-hidden="true" />
        <strong>{side} to move</strong>
        <span className="puzzle-corner">{corner}</span>
      </div>
      <div className="game-board">
        <PlayBoard
          fen={state.fen}
          orientation={flipped ? opposite(run.solver) : run.solver}
          {...(state.destinations ? { destinations: state.destinations } : {})}
          movable={state.canMove ? 'turn' : null}
          lastMove={state.lastMove}
          check={state.check}
          mate={state.mate}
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
        {rush ? (
          <p className="puzzle-prompt">{prompt(phase, side)}</p>
        ) : ended ? (
          <>
            <div className="puzzle-verdict">
              <h2>{phase === 'solved' ? 'Solved' : 'The solution'}</h2>
              {news && <p className="puzzle-news">{news}</p>}
            </div>
            <MoveWords run={run} ply={told} marks={state.marks} />
            {live && <Ideas puzzle={puzzle} />}
          </>
        ) : !live ? (
          <MoveWords run={run} ply={told} marks={state.marks} />
        ) : (
          <>
            <p className="puzzle-prompt" data-tone={phase === 'wrong' || phase === 'retry' ? 'bad' : undefined}>
              {state.why && (phase === 'wrong' || phase === 'retry') ? state.why : prompt(phase, side, ply > 1)}
            </p>
            {told > 1 && (phase === 'play' || phase === 'reply') && <MoveWords run={run} ply={told} marks={state.marks} />}
          </>
        )}
      </div>
      {!rush && (
        <div className="game-moves">
          <MoveList
            moves={state.moves}
            current={ply}
            live={live}
            onView={look}
            marks={state.marks}
            startsWithBlack={first[1] === 'b'}
            firstNumber={Number(first[5]) || 1}
            liveLabel={ended ? 'Go to the end' : 'Back to the puzzle'}
          />
        </div>
      )}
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
                  <HintIcon />
                  {state.hintSquares && !state.hintSquares.to ? 'Show where' : 'Hint'}
                </button>
                <button type="button" className="deck-btn" disabled={!state.canMove} onClick={state.showSolution}>
                  <Eye aria-hidden="true" />
                  Solution
                </button>
                <button type="button" className="deck-btn" onClick={() => setFlipped(!flipped)}>
                  <FlipIcon />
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

/** One move of the puzzle in words: its mark, its name and what it does. */
const MoveWords = ({ run, ply, marks }: { run: PuzzleRun; ply: number; marks: readonly (keyof typeof MARKS | null | undefined)[] }) => {
  // Working out what a move threatens takes a moment, so the board goes first.
  const at = useDeferredValue(ply)
  const words = useMemo(() => {
    const { moves } = run.game
    const move = moves[at - 1]
    if (!move) return null
    const before = run.game.branch(at - 1)
    const previous = moves[at - 2] ?? null
    if (at === 1) return { move, text: 'This move gave you the chance. Now find the answer.', mine: false }
    const mine = move.color === run.solver
    return { move, text: (mine ? explainMove(before, move, previous) : explainReply(before, move, previous)).join(' '), mine }
  }, [run, at])
  if (!words) return <p className="puzzle-prompt">This is where the puzzle starts.</p>
  const { move, text, mine } = words
  const mark = mine ? marks[at - 1] : null
  return (
    <div className="move-words" aria-live="polite">
      <p className="move-words-head">
        {mark && <MoveMark kind={mark} />}
        <strong>{move.san}</strong>
        {mark && <span>{MARKS[mark].name}</span>}
        {!mine && at > 1 && <span className="muted">the reply</span>}
      </p>
      {text ? <p>{text}</p> : mark === 'tricky' ? <p>A quiet move. The next moves show the point.</p> : null}
    </div>
  )
}

/** What the puzzle was about, once it is over. */
const Ideas = ({ puzzle }: { puzzle: Puzzle }) => {
  const ideas = explain(puzzle.themes)
  const [main] = ideas
  const opening = openingOf(puzzle.themes)
  return (
    <div className="puzzle-ideas">
      {main && (
        <p>
          <strong>{main.name}.</strong> {main.text}
        </p>
      )}
      <p className="muted small">
        Rated {puzzle.rating}
        {ideas.length > 1 && `. Also: ${ideas.slice(1, 4).map((idea) => idea.name.toLowerCase()).join(', ')}`}
        {opening && `. The game began with the ${opening}.`}
      </p>
    </div>
  )
}

const prompt = (phase: string, side: string, going = false): string => {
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
      return going ? 'Right. Now find the next move.' : `Find the best move for ${side}.`
  }
}

/** Shown while puzzles load, and when they can't be. */
export const PuzzleWait = ({ title, problem, onRetry }: { title: string; problem: string | null; onRetry: () => void }) => (
  <main className="page" data-narrow="">
    <PageHead title={title} back="/puzzles" />
    {problem ? (
      <Box className="stack">
        <p>{problem}</p>
        <Button kind="primary" size="large" wide onClick={onRetry}>
          Try again
        </Button>
      </Box>
    ) : (
      <div className="loading" role="status">
        <span className="visually-hidden">Setting up the board</span>
      </div>
    )}
  </main>
)

