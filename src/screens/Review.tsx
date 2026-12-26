import { ArrowLeft, Copy, Download, Ellipsis, FlipHorizontal2, RotateCcw, Search, Swords, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { PlayBoard } from '../board/PlayBoard.tsx'
import type { Badge, Shape } from '../board/types.ts'
import {
  Game,
  MOVE_LABELS,
  chanceFor,
  colorName,
  describeOutcome,
  isSlip,
  kingSquare,
  parseUci,
  resultCode,
  turnFromFen,
} from '../core/index.ts'
import type { Color, MoveInput, MoveLabel, PlayedMove, Square } from '../core/index.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { EvalGraph, SlipMark } from '../review/EvalGraph.tsx'
import { useReview } from '../review/use-review.ts'
import { goBack, navigate, usePath } from '../router.tsx'
import { moveFeedback, signal } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import { readFromArchive } from '../state/archive.ts'
import type { SavedGame } from '../state/archive.ts'
import { useSettings } from '../state/settings.ts'
import { useTheme } from '../state/theme-store.ts'
import { BoardTools } from '../ui/BoardTools.tsx'
import { Button, IconButton, PageHead, Sheet } from '../ui/controls.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { copyText, downloadText } from '../ui/share.ts'
import { useBoardKeys } from '../ui/use-board-keys.ts'
import './game.css'
import './review.css'

const NO_SHAPES: readonly Shape[] = []

export const Review = () => {
  const id = usePath().split('/')[2] ?? ''
  const [saved, setSaved] = useState<SavedGame | null | undefined>(undefined)
  useEffect(() => {
    let current = true
    void readFromArchive(id).then((game) => {
      if (current) setSaved(game)
    })
    return () => {
      current = false
    }
  }, [id])
  if (saved === undefined) return <div className="loading" role="status" aria-label="Loading" />
  if (!saved || !saved.ply) {
    return (
      <main className="page" data-narrow="">
        <PageHead title="Game review" back="/profile" />
        <div className="stack">
          <p>This game isn't on this device. It may have been deleted, or played somewhere else.</p>
          <Button onClick={() => navigate('/profile', { replace: true })}>See your saved games</Button>
        </div>
      </main>
    )
  }
  return <Reviewing key={saved.id} saved={saved} />
}

const WORDS: Record<MoveLabel, string> = {
  best: 'is the best move',
  good: 'is a good move',
  inaccuracy: 'is an inaccuracy',
  mistake: 'is a mistake',
  blunder: 'is a blunder',
}

const percent = (share: number): string => `${Math.round(share * 100)}%`

const Reviewing = ({ saved }: { saved: SavedGame }) => {
  const game = useMemo(() => Game.fromPgn(saved.pgn), [saved])
  const { judged, labels, done, problem, tryMove } = useReview(saved, game)
  const theme = useTheme((state) => state.theme)
  const [ply, setPly] = useState(0)
  const [flipped, setFlipped] = useState(saved.human === 'b')
  const [menuOpen, setMenuOpen] = useState(false)
  const [retry, setRetry] = useState<{ ply: number; tried: PlayedMove | null; state: 'ask' | 'checking' | 'right' | 'wrong' | 'shown'; lost: number } | null>(null)

  const moves = game.moves
  const total = game.ply + 1
  const offset = turnFromFen(game.startFen) === 'b' ? 1 : 0
  const firstNumber = Number(game.startFen.split(' ')[5]) || 1
  const nameOf = useCallback(
    (at: number) => {
      const move = moves[at - 1]
      if (!move) return 'Start of the game'
      return `${firstNumber + Math.floor((at - 1 + offset) / 2)}${move.color === 'w' ? '.' : '…'} ${move.san}`
    },
    [moves, firstNumber, offset],
  )
  const view = useCallback(
    (next: number | null) => {
      setRetry(null)
      setPly(next === null ? game.ply : Math.max(0, Math.min(game.ply, next)))
    },
    [game],
  )
  useBoardKeys(ply, false, view)

  const slips = useMemo(() => labels.flatMap((label, index) => (isSlip(label) ? [index + 1] : [])), [labels])
  const nextSlip = slips.find((at) => at > ply) ?? slips[0]
  const move = moves[ply - 1] ?? null
  const label = labels[ply - 1] ?? null
  const before = judged[ply - 1] ?? null
  const after = judged[ply] ?? null
  const slip = isSlip(label)

  // The board shows the position after the move, or while trying again, the one before it.
  const shownPly = retry ? retry.ply - 1 : ply
  const fen = retry?.tried && retry.state !== 'wrong' ? retry.tried.fenAfter : game.fenAt(shownPly)
  const turn = turnFromFen(fen)
  const last = retry?.tried && retry.state !== 'wrong' ? retry.tried : (moves[shownPly - 1] ?? null)
  const lastMove = useMemo(() => (last ? { from: last.from, to: last.to } : null), [last])
  const better = before?.best ? parseUci(before.best) : null
  const shapes = useMemo<readonly Shape[]>(() => {
    if (!better || !slip || (retry && retry.state !== 'shown')) return NO_SHAPES
    return [{ from: better.from, to: better.to, tone: 'good' }]
    // The best move is a new object on every render, so compare what it says.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [before?.best, slip, retry?.state])
  const badge = useMemo<Badge | null>(() => {
    if (retry) return retry.tried && retry.state !== 'checking' ? { square: retry.tried.to, kind: retry.state === 'wrong' ? 'wrong' : 'right' } : null
    return move && label ? { square: move.to, kind: label } : null
  }, [retry, move, label])

  const position = useMemo(() => (retry ? Game.fromUci(game.uciMoves.slice(0, retry.ply - 1), game.startFen) : null), [game, retry?.ply]) // oxlint-disable-line react-hooks/exhaustive-deps
  const destinations = useMemo(() => position?.destinations(), [position])
  const asking = retry?.state === 'ask' || retry?.state === 'wrong'

  const bestSan = useMemo(() => {
    if (!better || !ply) return null
    return Game.fromUci(game.uciMoves.slice(0, ply - 1), game.startFen).play(better)?.san ?? null
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [before?.best, game, ply])

  useEffect(() => {
    if (!ply || !move) return
    announce(label ? `${nameOf(ply)} ${WORDS[label]}${slip && bestSan ? `. ${bestSan} was better` : ''}` : nameOf(ply))
    // Only when another move is chosen, not each time the review learns more.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ply])

  const attempt = async (input: MoveInput) => {
    if (!retry || !position) return
    const tried = position.clone().play(input)
    if (!tried) return
    moveFeedback(tried)
    setRetry({ ...retry, tried, state: 'checking' })
    const lost = await tryMove(retry.ply - 1, input).catch(() => null)
    setRetry((now) => {
      if (!now || now.tried !== tried) return now
      if (lost === null) return { ...now, tried: null, state: 'ask' }
      const right = lost < 0.05
      window.setTimeout(() => signal(right ? 'right' : 'wrong'), 0)
      return { ...now, state: right ? 'right' : 'wrong', lost }
    })
  }

  const playOn = (from: number, human: Color) => {
    startComputerGame({
      level: saved.level ?? useSettings.getState().level,
      human,
      control: null,
      game: Game.fromUci(game.uciMoves.slice(0, from), game.startFen),
    })
    navigate('/game')
  }

  const busy = done < total && !problem
  const title = `${saved.players.w} vs ${saved.players.b}`
  const state = shownPly >= 0 ? turnFromFen(fen) : turn
  const inCheck = last?.check ? (kingSquare(fen, state) as Square) : null

  return (
    <main className="game review" data-ply={ply}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/profile')}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <FitTitle
          title={title}
          note={problem ? "The engine couldn't start" : busy ? `Looking at move ${Math.ceil(Math.max(1, done) / 2)} of ${Math.ceil(game.ply / 2)}` : `Reviewed, ${resultCode(saved.outcome)}`}
        />
        <BoardTools />
      </header>
      <div className="game-board">
        <PlayBoard
          fen={fen}
          orientation={flipped ? 'b' : 'w'}
          {...(asking && destinations ? { destinations } : {})}
          movable={asking ? 'turn' : null}
          lastMove={lastMove}
          check={inCheck}
          shapes={shapes}
          badge={badge}
          drawable
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={(input) => void attempt(input)}
          label={`Game review, ${flipped ? 'black' : 'white'} at the bottom`}
        />
      </div>
      <div className="review-graph">
        <EvalGraph judged={judged} labels={labels} moves={moves} ply={ply} nameOf={nameOf} onView={view} />
      </div>
      <div className="review-note" aria-live="polite">
        {retry ? (
          <RetryNote retry={retry} played={moves[retry.ply - 1]?.san ?? ''} best={bestSan} />
        ) : ply === 0 ? (
          <Summary labels={labels} moves={moves} saved={saved} />
        ) : (
          move && (
            <>
              <h2>
                {nameOf(ply)} {label ? WORDS[label] : ''}
              </h2>
              {label && before && after ? (
                <p>
                  {colorName(move.color)}'s winning chances{' '}
                  {percent(chanceFor(before.score, move.color)) === percent(chanceFor(after.score, move.color))
                    ? `stay at ${percent(chanceFor(after.score, move.color))}.`
                    : `go from ${percent(chanceFor(before.score, move.color))} to ${percent(chanceFor(after.score, move.color))}.`}
                  {slip && bestSan ? (
                    <>
                      {' '}
                      <strong>{bestSan}</strong> was better.
                    </>
                  ) : ply === game.ply && saved.outcome ? (
                    ` ${describeOutcome(saved.outcome).detail}`
                  ) : null}
                </p>
              ) : (
                <p className="muted">{problem ? 'Reload the page to try again.' : 'The engine gets to this move in a moment.'}</p>
              )}
            </>
          )
        )}
      </div>
      <div className="game-moves">
        <MoveList moves={moves} current={ply} live onView={view} tags={labels} startsWithBlack={offset === 1} firstNumber={firstNumber} />
      </div>
      <div className="game-deck">
        {retry ? (
          <div className="deck" data-over="">
            {retry.state === 'right' || retry.state === 'shown' ? (
              <Button kind="primary" onClick={() => view(retry.ply)}>
                Back to the review
              </Button>
            ) : (
              <Button onClick={() => setRetry({ ...retry, tried: null, state: 'shown' })}>Show the best move</Button>
            )}
            <button type="button" className="deck-btn" onClick={() => playOn(retry.ply - 1, moves[retry.ply - 1]?.color ?? 'w')}>
              <Swords aria-hidden="true" />
              Play on
            </button>
            {retry.state !== 'right' && retry.state !== 'shown' && (
              <button type="button" className="deck-btn" onClick={() => view(retry.ply)}>
                <Undo2 aria-hidden="true" />
                Stop
              </button>
            )}
          </div>
        ) : (
          <div className="deck" data-over="">
            <Button kind="primary" disabled={!nextSlip} onClick={() => view(nextSlip ?? 0)}>
              {slips.length ? 'Next mistake' : busy ? 'Reviewing' : 'No mistakes'}
            </Button>
            <button type="button" className="deck-btn" disabled={!slip} onClick={() => setRetry({ ply, tried: null, state: 'ask', lost: 0 })}>
              <RotateCcw aria-hidden="true" />
              Try again
            </button>
            <button type="button" className="deck-btn" onClick={() => setFlipped(!flipped)}>
              <FlipHorizontal2 aria-hidden="true" />
              Flip
            </button>
            <button type="button" className="deck-btn" onClick={() => setMenuOpen(true)}>
              <Ellipsis aria-hidden="true" />
              More
            </button>
          </div>
        )}
      </div>
      <ReviewMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        saved={saved}
        fen={game.fenAt(ply)}
        onExplore={() => navigate(`/explore?game=${saved.id}&at=${ply}&side=${flipped ? 'b' : 'w'}`)}
        onPlay={() => playOn(ply, turnFromFen(game.fenAt(ply)))}
      />
    </main>
  )
}

const RetryNote = ({
  retry,
  played,
  best,
}: {
  retry: { state: 'ask' | 'checking' | 'right' | 'wrong' | 'shown'; tried: PlayedMove | null; lost: number }
  played: string
  best: string | null
}) => {
  const { state, tried, lost } = retry
  if (state === 'checking') return <h2>Checking {tried?.san}</h2>
  if (state === 'shown') {
    return (
      <>
        <h2>{best ? `${best} is the best move` : 'The best move'}</h2>
        <p>The arrow shows it.</p>
      </>
    )
  }
  if (state === 'right') {
    return (
      <>
        <h2>{tried?.san} is better</h2>
        <p>{lost < 0.005 ? 'The engine likes it best too.' : `It gives away only ${percent(lost)} of the winning chances.`}</p>
      </>
    )
  }
  if (state === 'wrong') {
    return (
      <>
        <h2>{tried?.san} isn't better</h2>
        <p>It gives away {percent(lost)} of the winning chances. Try another move.</p>
      </>
    )
  }
  return (
    <>
      <h2>Find something better than {played}</h2>
      <p>Play a move on the board.</p>
    </>
  )
}

const NAMES: Record<MoveLabel, string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}

const Summary = ({
  labels,
  moves,
  saved,
}: {
  labels: readonly (MoveLabel | null)[]
  moves: readonly PlayedMove[]
  saved: SavedGame
}) => {
  const count = (color: Color, label: MoveLabel) => labels.filter((entry, index) => entry === label && moves[index]?.color === color).length
  return (
    <table className="tally">
      <caption className="visually-hidden">How many moves of each kind</caption>
      <thead>
        <tr>
          <td />
          {MOVE_LABELS.map((label) => (
            <th key={label} scope="col">
              {isSlip(label) && <SlipMark kind={label} />}
              {NAMES[label]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(['w', 'b'] as const).map((color) => (
          <tr key={color}>
            <th scope="row">
              <span className="player-side" data-color={color} aria-hidden="true" />
              <span>{saved.players[color]}</span>
            </th>
            {MOVE_LABELS.map((label) => (
              <td key={label}>{count(color, label)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const ReviewMenu = ({
  open,
  onClose,
  saved,
  fen,
  onExplore,
  onPlay,
}: {
  open: boolean
  onClose: () => void
  saved: SavedGame
  fen: string
  onExplore: () => void
  onPlay: () => void
}) => {
  const act = (action: () => void) => () => {
    onClose()
    action()
  }
  const file = `${saved.players.w} vs ${saved.players.b}.pgn`.replace(/[/\\:*?"<>|]/g, '-')
  return (
    <Sheet title="Game" open={open} onClose={onClose}>
      <div className="menu">
        <Button kind="quiet" onClick={act(onExplore)}>
          <Search aria-hidden="true" />
          Explore this position with the engine
        </Button>
        <Button kind="quiet" onClick={act(onPlay)}>
          <Swords aria-hidden="true" />
          Play from here against the computer
        </Button>
        <hr />
        <Button kind="quiet" onClick={act(async () => showToast((await copyText(saved.pgn)) ? 'Game copied' : "Couldn't copy the game"))}>
          <Copy aria-hidden="true" />
          Copy game (PGN)
        </Button>
        <Button kind="quiet" onClick={act(async () => showToast((await copyText(fen)) ? 'Position copied' : "Couldn't copy the position"))}>
          <Copy aria-hidden="true" />
          Copy position (FEN)
        </Button>
        <Button kind="quiet" onClick={act(() => downloadText(file, saved.pgn, 'application/x-chess-pgn'))}>
          <Download aria-hidden="true" />
          Save game to a file
        </Button>
      </div>
    </Sheet>
  )
}

