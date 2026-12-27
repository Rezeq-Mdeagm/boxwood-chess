import { Copy, Download, Play, RotateCcw, Search, Share2, Swords } from 'lucide-react'
import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { BackIcon, FlipIcon, MoreIcon, UndoIcon } from '../menu/icons.tsx'
import { MoveMark } from '../board/MoveMark.tsx'
import { MARKS } from '../board/marks.ts'
import { PlayBoard } from '../board/PlayBoard.tsx'
import type { Badge, Shape } from '../board/types.ts'
import {
  Game,
  MOVE_LABELS,
  chanceFor,
  colorName,
  describeOutcome,
  explainMove,
  isSlip,
  kingSquare,
  parseUci,
  resultCode,
  turnFromFen,
} from '../core/index.ts'
import type { Color, MoveInput, MoveLabel, PlayedMove, Square } from '../core/index.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { loadOnlineGame } from '../online/load-game.ts'
import { EvalGraph } from '../review/EvalGraph.tsx'
import { markFixed } from '../review/own-mistakes.ts'
import { useReview } from '../review/use-review.ts'
import { VERDICTS, describeOther, describePlayed } from '../review/words.ts'
import { goBack, navigate, usePath, useQuery } from '../router.tsx'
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
import { useOpening } from '../ui/use-opening.ts'
import './game.css'
import './review.css'

const NO_SHAPES: readonly Shape[] = []
const ShareSheet = lazy(() => import('../share/ShareSheet.tsx').then((module) => ({ default: module.ShareSheet })))

/** Time to take in each move when the better line is played on the board. */
const STEP = 1100

/** The better moves, played on the board. `at` is how many of them have been made. */
interface Demo {
  ply: number
  line: readonly PlayedMove[]
  at: number
}

/** Turns "e2e4 e7e5" into moves on a copy of the game. */
const playLine = (game: Game, ply: number, line: string): PlayedMove[] => {
  const branch = game.branch(ply)
  return line.split(' ').flatMap((uci) => {
    const input = uci && parseUci(uci)
    return (input && branch.play(input)) || []
  })
}

export const Review = () => {
  const id = usePath().split('/')[2] ?? ''
  const query = useQuery()
  const [saved, setSaved] = useState<SavedGame | null | undefined>(undefined)
  useEffect(() => {
    let current = true
    void readFromArchive(id)
      .then((game) => game ?? loadOnlineGame(id))
      .then((game) => {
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
        <PageHead title="Game review" back="/profile/games" />
        <div className="box stack">
          <p>This game isn't on this device. It may have been deleted, or played somewhere else.</p>
          <Button onClick={() => navigate('/profile/games', { replace: true })}>See your saved games</Button>
        </div>
      </main>
    )
  }
  return <Reviewing key={`${saved.id}${query}`} saved={saved} />
}

const percent = (share: number): string => `${Math.round(share * 100)}%`

const Reviewing = ({ saved }: { saved: SavedGame }) => {
  const game = useMemo(() => Game.fromPgn(saved.pgn), [saved])
  const { judged, labels, done, problem, accuracy, tryMove } = useReview(saved, game)
  const opening = useOpening(game, game.ply)
  const theme = useTheme((state) => state.theme)
  // A mistake from your own games opens right where it happened, ready for another try.
  const fix = Number(new URLSearchParams(useQuery()).get('fix')) || 0
  const [ply, setPly] = useState(() => Math.min(fix, saved.ply))
  const [flipped, setFlipped] = useState(saved.human === 'b')
  const [menuOpen, setMenuOpen] = useState(false)
  const [retry, setRetry] = useState<{ ply: number; tried: PlayedMove | null; state: 'ask' | 'checking' | 'right' | 'wrong' | 'shown'; lost: number } | null>(() => (fix ? { ply: Math.min(fix, saved.ply), tried: null, state: 'ask', lost: 0 } : null))
  const [demo, setDemo] = useState<Demo | null>(null)
  const [sharing, setSharing] = useState(false)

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
      setDemo(null)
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
  const shownPly = retry ? retry.ply - 1 : demo ? demo.ply - 1 : ply
  const tried = retry?.tried && retry.state !== 'wrong' ? retry.tried : (demo?.line[demo.at - 1] ?? null)
  const fen = tried ? tried.fenAfter : game.fenAt(shownPly)
  const turn = turnFromFen(fen)
  const last = tried ?? moves[shownPly - 1] ?? null
  const lastMove = useMemo(() => (last ? { from: last.from, to: last.to } : null), [last])
  const better = before?.best ? parseUci(before.best) : null
  const reply = after?.best ? parseUci(after.best) : null
  const shapes = useMemo<readonly Shape[]>(() => {
    if (!better || !slip || demo || (retry && retry.state !== 'shown')) return NO_SHAPES
    const good: Shape = { from: better.from, to: better.to, tone: 'good' }
    // Green is what was better. Red is what the mistake allows.
    return retry || !reply ? [good] : [good, { from: reply.from, to: reply.to, tone: 'bad' }]
    // The moves are new objects on every render, so compare what they say.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [before?.best, after?.best, slip, retry?.state, demo])
  const badge = useMemo<Badge | null>(() => {
    if (demo) return demo.at === 1 && demo.line[0] ? { square: demo.line[0].to, kind: 'best' } : null
    if (retry) return retry.tried && retry.state !== 'checking' ? { square: retry.tried.to, kind: retry.state === 'wrong' ? 'wrong' : 'right' } : null
    return move && label ? { square: move.to, kind: label } : null
  }, [retry, demo, move, label])

  const position = useMemo(() => (retry ? game.branch(retry.ply - 1) : null), [game, retry?.ply]) // oxlint-disable-line react-hooks/exhaustive-deps
  const destinations = useMemo(() => position?.destinations(), [position])
  const asking = retry?.state === 'ask' || retry?.state === 'wrong'

  const bestSan = useMemo(() => {
    if (!better || !ply) return null
    return game.branch(ply - 1).play(better)?.san ?? null
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [before?.best, game, ply])

  useEffect(() => {
    if (!ply || !move) return
    announce(label ? `${nameOf(ply)} ${VERDICTS[label]}${slip && bestSan ? `. ${bestSan} was better` : ''}` : nameOf(ply))
    // Only when another move is chosen, not each time the review learns more.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ply])

  const showBetter = () => {
    const line = playLine(game, ply - 1, before?.line || before?.best || '')
    if (line.length) setDemo({ ply, line, at: 0 })
  }
  useEffect(() => {
    if (!demo || demo.at >= demo.line.length) return
    const timer = window.setTimeout(() => {
      const next = demo.line[demo.at]
      if (next) moveFeedback(next)
      setDemo({ ...demo, at: demo.at + 1 })
    }, demo.at ? STEP : 450)
    return () => window.clearTimeout(timer)
  }, [demo])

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
      if (right && moves[now.ply - 1]?.color === saved.human) markFixed(saved.id, now.ply)
      window.setTimeout(() => signal(right ? 'right' : 'wrong'), 0)
      return { ...now, state: right ? 'right' : 'wrong', lost }
    })
  }

  const playOn = (from: number, human: Color) => {
    startComputerGame({
      level: saved.level ?? useSettings.getState().level,
      human,
      control: null,
      game: game.branch(from),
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
        <IconButton label="Back" onClick={() => goBack('/profile/games')}>
          <BackIcon />
        </IconButton>
        <FitTitle
          title={title}
          note={problem ? "The engine couldn't start" : busy ? `Looking at move ${Math.ceil(Math.max(1, done) / 2)} of ${Math.ceil(game.ply / 2)}` : saved.outcome ? `Reviewed, ${resultCode(saved.outcome)}` : 'Reviewed'}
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
          mate={Boolean(last?.mate)}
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
          <RetryNote
            retry={retry}
            played={moves[retry.ply - 1]?.san ?? ''}
            best={bestSan}
            why={retry.state === 'right' || retry.state === 'shown' ? (describeOther(game, retry.ply - 1, retry.state === 'right' ? (retry.tried?.uci ?? null) : (before?.best ?? null))?.text ?? '') : ''}
          />
        ) : demo ? (
          <DemoNote demo={demo} game={game} startsWithBlack={offset === 1} firstNumber={firstNumber} />
        ) : ply === 0 ? (
          <Summary labels={labels} moves={moves} saved={saved} accuracy={accuracy} opening={opening?.name ?? null} />
        ) : (
          move && (
            <>
              <h2>
                {label && <MoveMark kind={label} />}
                {nameOf(ply)} {label ? VERDICTS[label] : ''}
              </h2>
              {label && before && after && <Reason game={game} ply={ply} slip={slip} better={before.best} reply={after.best} />}
              {label && before && after ? (
                <p className="muted small">
                  {colorName(move.color)}'s winning chances{' '}
                  {percent(chanceFor(before.score, move.color)) === percent(chanceFor(after.score, move.color))
                    ? `stay at ${percent(chanceFor(after.score, move.color))}.`
                    : `go from ${percent(chanceFor(before.score, move.color))} to ${percent(chanceFor(after.score, move.color))}.`}
                  {ply === game.ply && saved.outcome ? ` ${describeOutcome(saved.outcome).detail}` : null}
                </p>
              ) : (
                <p className="muted">{problem ? 'Reload the page to try again.' : 'The engine gets to this move in a moment.'}</p>
              )}
            </>
          )
        )}
      </div>
      <div className="game-moves">
        <MoveList moves={moves} current={ply} live onView={view} marks={labels} startsWithBlack={offset === 1} firstNumber={firstNumber} />
      </div>
      <div className="game-deck">
        {retry ? (
          <div className="deck" data-over="">
            {retry.state === 'right' || retry.state === 'shown' ? (
              <>
                {fix > 0 && (
                  <Button kind="primary" onClick={() => navigate('/puzzles/own', { replace: true })}>
                    Next one
                  </Button>
                )}
                <Button {...(fix ? {} : { kind: 'primary' as const })} onClick={() => view(retry.ply)}>
                  {fix ? 'The game' : 'Back to the review'}
                </Button>
              </>
            ) : (
              <Button onClick={() => setRetry({ ...retry, tried: null, state: 'shown' })}>Show the best move</Button>
            )}
            <button type="button" className="deck-btn" onClick={() => playOn(retry.ply - 1, moves[retry.ply - 1]?.color ?? 'w')}>
              <Swords aria-hidden="true" />
              Play on
            </button>
            {retry.state !== 'right' && retry.state !== 'shown' && (
              <button type="button" className="deck-btn" onClick={() => view(retry.ply)}>
                <UndoIcon />
                Stop
              </button>
            )}
          </div>
        ) : demo ? (
          <div className="deck" data-over="">
            <Button kind="primary" onClick={() => view(demo.ply)}>
              Back to the review
            </Button>
            <button type="button" className="deck-btn" onClick={() => setDemo({ ...demo, at: 0 })}>
              <Play aria-hidden="true" />
              Again
            </button>
            <button type="button" className="deck-btn" onClick={() => playOn(demo.ply - 1, moves[demo.ply - 1]?.color ?? 'w')}>
              <Swords aria-hidden="true" />
              Play on
            </button>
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
            <button type="button" className="deck-btn" disabled={!slip} onClick={showBetter}>
              <Play aria-hidden="true" />
              Show me
            </button>
            <button type="button" className="deck-btn" onClick={() => setMenuOpen(true)}>
              <MoreIcon />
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
        onFlip={() => setFlipped(!flipped)}
        onShare={() => setSharing(true)}
        onExplore={() => navigate(`/explore?game=${saved.id}&at=${ply}&side=${flipped ? 'b' : 'w'}`)}
        onPlay={() => playOn(ply, turnFromFen(game.fenAt(ply)))}
      />
      {sharing && (
        <Suspense fallback={null}>
          <ShareSheet
            open
            onClose={() => setSharing(false)}
            picture={{ fen: game.fenAt(ply), orientation: flipped ? 'b' : 'w', last: move, title, subtitle: [saved.outcome ? resultCode(saved.outcome) : '', ply ? nameOf(ply) : '', opening?.name ?? ''].filter(Boolean).join('   ') }}
            game={{ game, orientation: flipped ? 'b' : 'w' }}
            name={`${saved.players.w} vs ${saved.players.b}`.replace(/[^\p{L}\p{N} ._-]/gu, '')}
          />
        </Suspense>
      )}
    </main>
  )
}

/** The better line in words, with the move on the board standing out. */
const DemoNote = ({ demo, game, startsWithBlack, firstNumber }: { demo: Demo; game: Game; startsWithBlack: boolean; firstNumber: number }) => {
  const { line, at, ply } = demo
  const why = useMemo(() => (line[0] ? explainMove(game.branch(ply - 1), line[0], game.moves[ply - 2] ?? null).join(' ') : ''), [game, line, ply])
  return (
    <>
      <h2>{line[0]?.san} was better</h2>
      {why && <p>{why}</p>}
      <p className="line">
        {line.map((move, index) => {
          const half = ply - 1 + index + (startsWithBlack ? 1 : 0)
          const number = firstNumber + Math.floor(half / 2)
          return (
            <span key={index} data-now={index === at - 1 || undefined} data-later={index >= at || undefined}>
              {move.color === 'w' ? `${number}. ` : index ? '' : `${number}… `}
              {move.san}{' '}
            </span>
          )
        })}
      </p>
    </>
  )
}

const RetryNote = ({
  retry,
  played,
  best,
  why,
}: {
  retry: { state: 'ask' | 'checking' | 'right' | 'wrong' | 'shown'; tried: PlayedMove | null; lost: number }
  played: string
  best: string | null
  /** What the better move does. */
  why: string
}) => {
  const { state, tried, lost } = retry
  if (state === 'checking') return <h2>Checking {tried?.san}</h2>
  if (state === 'shown') {
    return (
      <>
        <h2>{best ? `${best} is the best move` : 'The best move'}</h2>
        <p>{why || 'The arrow shows it.'}</p>
      </>
    )
  }
  if (state === 'right') {
    return (
      <>
        <h2>{tried?.san} is better</h2>
        {why && <p>{why}</p>}
        <p className="muted small">{lost < 0.005 ? 'The engine likes it best too.' : `It gives away only ${percent(lost)} of the winning chances.`}</p>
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

/** Why a move was good or bad, read off the board and the engine's best reply. */
const Reason = ({ game, ply, slip, better, reply }: { game: Game; ply: number; slip: boolean; better: string | null; reply: string | null }) => {
  // The board goes first. The words follow a moment later.
  const at = useDeferredValue(ply)
  const words = useMemo(() => {
    if (!slip) return { good: describePlayed(game, at) }
    return { answer: describeOther(game, at, reply), best: describeOther(game, at - 1, better, 1) }
  }, [game, at, slip, better, reply])
  if (!words || at !== ply) return null
  if ('good' in words) return words.good ? <p>{words.good}</p> : null
  return (
    <>
      {words.answer && (
        <p>
          It allows <strong>{words.answer.san}</strong>. {words.answer.text}
        </p>
      )}
      {words.best && (
        <p>
          <strong>{words.best.san}</strong> was better. {words.best.text}
        </p>
      )}
    </>
  )
}

const Summary = ({
  labels,
  moves,
  saved,
  accuracy,
  opening,
}: {
  labels: readonly (MoveLabel | null)[]
  moves: readonly PlayedMove[]
  saved: SavedGame
  accuracy: Record<Color, number | null>
  opening: string | null
}) => {
  const count = (color: Color, label: MoveLabel) => labels.filter((entry, index) => entry === label && moves[index]?.color === color).length
  const used = MOVE_LABELS.filter((label) => labels.includes(label))
  return (
    <div className="summary">
      {opening && <p className="muted small">{opening}</p>}
      <table className="tally">
        <caption className="visually-hidden">How the moves were</caption>
        <thead>
          <tr>
            <td />
            {(['w', 'b'] as const).map((color) => (
              <th key={color} scope="col">
                <span className="tally-name">
                  <span className="player-side" data-color={color} aria-hidden="true" />
                  <span>{saved.players[color]}</span>
                </span>
              </th>
            ))}
          </tr>
          <tr>
            <th scope="row">Accuracy</th>
            {(['w', 'b'] as const).map((color) => (
              <th key={color} className="tally-accuracy">
                {accuracy[color] === null ? '–' : `${Math.round(accuracy[color] as number)}%`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {used.map((label) => (
            <tr key={label}>
              <th scope="row">
                <MoveMark kind={label} />
                <span>{MARKS[label].name}</span>
              </th>
              {(['w', 'b'] as const).map((color) => (
                <td key={color} data-none={!count(color, label) || undefined}>
                  {count(color, label)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const ReviewMenu = ({
  open,
  onClose,
  saved,
  fen,
  onFlip,
  onShare,
  onExplore,
  onPlay,
}: {
  open: boolean
  onClose: () => void
  saved: SavedGame
  fen: string
  onFlip: () => void
  onShare: () => void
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
        <Button kind="quiet" onClick={act(onFlip)}>
          <FlipIcon />
          Flip the board
        </Button>
        <Button kind="quiet" onClick={act(onShare)}>
          <Share2 aria-hidden="true" />
          Share as a picture or animation
        </Button>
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

