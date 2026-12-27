import { Copy, Download, Flag, Gauge, GraduationCap, Handshake, Keyboard, Plus, Share2 } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackIcon, FlipIcon, HintIcon, MoreIcon, NextIcon, ReviewIcon, UndoIcon } from '../menu/icons.tsx'
import { PlayBoard } from '../board/PlayBoard.tsx'
import type { BoardHandle, Shape } from '../board/types.ts'
import {
  capturedPieces,
  colorName,
  describeMove,
  describeOutcome,
  kingSquare,
  materialBalance,
  readTypedMove,
  turnFromFen,
} from '../core/index.ts'
import type { Color, Destinations, MoveInput, Square } from '../core/index.ts'
import { findLevel } from '../engine/levels.ts'
import {
  askHint,
  computerName,
  endingDone,
  offerDrawToComputer,
  startComputerGame,
  startEnding,
  useOpponent,
  watchGame,
} from '../engine/opponent.ts'
import { playAnyway, showBetter, useCoach } from '../engine/coach.ts'
import { useEvaluation } from '../engine/use-evaluation.ts'
import { findEnding } from '../learn/endings.ts'
import { goBack, navigate } from '../router.tsx'
import { endMusic, moveFeedback, signal } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import {
  agreeDraw,
  fileName,
  flipBoard,
  livePgn,
  onGameEvent,
  playMove,
  resign,
  resumeClock,
  setCoach,
  startGame,
  undoDepth,
  undoMove,
  useGame,
  viewMove,
} from '../state/game-store.ts'
import type { LiveGame } from '../state/game-store.ts'
import { seatOf, useSettings } from '../state/settings.ts'
import type { Seat } from '../state/settings.ts'
import { useTheme } from '../state/theme-store.ts'
import { BoardTools } from '../ui/BoardTools.tsx'
import { Button, ConfirmButton, IconButton, Sheet } from '../ui/controls.tsx'
import { CoachNote, useCoachView } from '../ui/CoachNote.tsx'
import { EvalBar } from '../ui/EvalBar.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { LevelPicture } from '../ui/LevelPicture.tsx'
import { Picture } from '../ui/Picture.tsx'
import { PlayerBar } from '../ui/PlayerBar.tsx'
import { usePhoto } from '../social/photo.ts'
import { ResultPanel } from '../ui/ResultPanel.tsx'
import { Seats } from '../ui/Seats.tsx'
import { TypeMove } from '../ui/TypeMove.tsx'
import { copyText, downloadText } from '../ui/share.ts'
import { useBoardKeys } from '../ui/use-board-keys.ts'
import { useOpening } from '../ui/use-opening.ts'
import './game.css'

const NO_DESTINATIONS: Destinations = new Map()
const NO_SHAPES: readonly Shape[] = []
const ShareSheet = lazy(() => import('../share/ShareSheet.tsx').then((module) => ({ default: module.ShareSheet })))

watchGame()

export const GameScreen = () => {
  const live = useGame((state) => state.live)
  useEffect(() => {
    if (!live) navigate('/', { replace: true })
  }, [live])
  return live ? <Playing live={live} /> : null
}

const Playing = ({ live }: { live: LiveGame }) => {
  const { viewPly, orientation } = useGame()
  const theme = useTheme((state) => state.theme)
  const across = useSettings(seatOf) === 'across' && live.mode === 'local'
  const avatar = useSettings((state) => state.avatar)
  const photo = usePhoto((state) => state.photo)
  // The coach needs the engine for itself, and says more than a bar does.
  const showEval = useSettings((state) => state.evalBar) && !live.coach
  const opponent = useOpponent()
  const { asking, shown: betterShown } = useCoach()
  const [menuOpen, setMenuOpen] = useState(false)
  const [typing, setTyping] = useState(false)
  const [sharing, setSharing] = useState(false)
  const board = useRef<BoardHandle>(null)

  const { game } = live
  const moves = game.moves
  const ply = viewPly ?? moves.length
  const atLive = viewPly === null
  const fen = game.fenAt(ply)
  const turn = turnFromFen(fen)
  const playing = !live.outcome
  const computer = live.mode === 'computer'
  const myTurn = playing && atLive && (!computer || turn === live.human)
  const score = useEvaluation(game, ply, showEval)

  const hint = opponent.hint?.game === live.id && opponent.hint.ply === moves.length && atLive ? opponent.hint : null
  const hintSquares = useMemo(
    () => (hint ? { from: hint.from as Square, ...(hint.step === 2 ? { to: hint.to as Square } : {}) } : null),
    [hint],
  )
  const hintShapes = useMemo<readonly Shape[]>(
    () => (hint?.step === 2 ? [{ from: hint.from as Square, to: hint.to as Square, tone: 'good' }] : NO_SHAPES),
    [hint],
  )
  useEffect(() => {
    if (!hint) return
    announce(hint.step === 1 ? `Hint: move the piece on ${hint.from}` : `Hint: ${hint.from} to ${hint.to}`)
  }, [hint])

  // Sounds and screen reader messages follow the game itself, whoever made the move.
  useEffect(
    () =>
      onGameEvent((event) => {
        if (event.type === 'move') {
          moveFeedback(event.move)
          announce(describeMove(event.move))
          if (live.mode === 'local' && useSettings.getState().turnBoard) {
            window.setTimeout(() => useGame.setState({ orientation: event.move.color === 'w' ? 'b' : 'w' }), 320)
          }
        } else if (event.type === 'end') {
          const text = describeOutcome(event.outcome)
          endMusic(event.outcome, live.mode === 'computer' ? (live.human ?? null) : null)
          announce(`${text.title}. ${text.detail}`)
        } else if (event.type === 'undo') {
          announce('Move taken back')
        }
      }),
    [live.mode, live.human],
  )

  const destinations = useMemo(
    () => (atLive && playing ? game.destinations() : NO_DESTINATIONS),
    // The game object is reused, so its position is what tells us to look again.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [game, fen, atLive, playing],
  )

  const shown = ply > 0 ? (moves[ply - 1] ?? null) : null
  const lastMove = useMemo(() => (shown ? { from: shown.from, to: shown.to } : null), [shown])
  const check = useMemo(() => {
    if (shown ? !shown.check : !game.inCheck) return null
    return kingSquare(fen, turn)
  }, [shown, game, fen, turn])

  const taken = useMemo(() => capturedPieces(moves.slice(0, ply)), [moves, ply])
  const balance = useMemo(() => materialBalance(fen), [fen])
  const opening = useOpening(game, ply)

  const coach = useCoachView(live, ply, atLive)
  const stopped = Boolean(live.coach && asking === moves.length && playing)

  const onMove = useCallback((move: MoveInput, at?: number) => {
    // Picking up a piece while the clock is waiting starts it again.
    if (useGame.getState().live?.paused) resumeClock()
    playMove(move, 'human', at)
  }, [])

  useBoardKeys(ply, atLive, viewMove)

  const bar = (color: Color) => (
    <PlayerBar
      name={live.players[color]}
      color={color}
      taken={taken[color]}
      lead={color === 'w' ? balance : -balance}
      active={playing && atLive && turn === color}
      clock={live.clock}
      paused={live.paused === color}
      onLowTime={lowTime}
      note={computer && color !== live.human && opponent.thinking ? <Thinking /> : undefined}
      picture={computer ? color === live.human ? <Picture avatar={avatar} photo={photo?.image} size={36} /> : <LevelPicture level={live.level ?? 1} size={36} /> : undefined}
    />
  )
  const ending = live.ending ? findEnding(live.ending) : null
  const modeName = ending ? ending.title : computer ? computerName(live.level ?? 1) : 'Face to face'
  const top: Color = orientation === 'w' ? 'b' : 'w'
  const canUndo = undoDepth(live) > 0
  const first = turnFromFen(game.startFen)

  return (
    <main className="game" data-across={across || undefined} data-eval={showEval || undefined} data-coach={(live.coach && playing) || undefined}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/')}>
          <BackIcon />
        </IconButton>
        <FitTitle
          title={opening?.name ?? modeName}
          note={
            opening
              ? modeName
              : ending && playing
                ? ending.goal === 'win'
                  ? 'Goal: checkmate'
                  : 'Goal: a draw'
              : !playing
                ? 'Game over'
                : computer
                  ? myTurn
                    ? `Your move, ${colorName(turn).toLowerCase()}`
                    : "The computer's move"
                  : `${colorName(turn)} to move`
          }
        />
        <BoardTools />
      </header>
      <div className="game-eval">{showEval && <EvalBar score={score} orientation={orientation} />}</div>
      <div className="game-top">{bar(top)}</div>
      <div className="game-board">
        <PlayBoard
          ref={board}
          fen={fen}
          orientation={orientation}
          turned={across ? top : null}
          destinations={destinations}
          movable={myTurn ? 'turn' : null}
          lastMove={lastMove}
          check={check}
          mate={Boolean(shown?.mate)}
          hint={hintSquares}
          shapes={hint?.step === 2 ? hintShapes : coach.shapes}
          badge={coach.badge}
          drawable
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={onMove}
          label={`Chessboard, ${colorName(orientation).toLowerCase()} at the bottom`}
        />
      </div>
      <div className="game-bottom">{bar(orientation)}</div>
      {live.coach && playing && (
        <CoachNote live={live} ply={ply} atLive={atLive} hint={hint?.step === 2 ? { from: hint.from as Square, to: hint.to as Square } : null} />
      )}
      {live.outcome && (
        <ResultPanel
          outcome={live.outcome}
          {...(ending
            ? endingDone(live)
              ? { title: 'Well played', tone: 'win' as const }
              : { title: 'Not this time', tone: 'loss' as const }
            : computer && live.outcome.winner
            ? live.outcome.winner === live.human
              ? { title: 'You win', tone: 'win' as const }
              : { title: 'The computer wins', tone: 'loss' as const }
            : {})}
        >
          {computer && !live.practice && <LevelNews live={live} next={opponent.nextLevel} />}
        </ResultPanel>
      )}
      <div className="game-moves">
        <MoveList
          moves={moves}
          current={ply}
          live={atLive}
          onView={viewMove}
          {...(live.coach ? { marks: live.coach } : {})}
          startsWithBlack={first === 'b'}
          firstNumber={Number(game.startFen.split(' ')[5]) || 1}
          liveLabel={playing ? 'Return to game' : 'Go to the end'}
        />
      </div>
      <div className="game-deck">
        {live.outcome ? (
          <div className="deck" data-over="">
            <Button kind="primary" onClick={() => rematch(live, opponent.nextLevel)}>
              {ending ? 'Try again' : computer && opponent.nextLevel && opponent.nextLevel !== live.level
                ? `Play level ${opponent.nextLevel}`
                : 'Play again'}
            </Button>
            {moves.length > 0 && (
              <button type="button" className="deck-btn" onClick={() => navigate(`/review/${live.id}`)}>
                <ReviewIcon />
                Review
              </button>
            )}
            <button type="button" className="deck-btn" disabled={!canUndo} onClick={undoMove}>
              <UndoIcon />
              Undo
            </button>
            <button type="button" className="deck-btn" onClick={() => setMenuOpen(true)}>
              <MoreIcon />
              More
            </button>
          </div>
        ) : stopped ? (
          <div className="deck" data-over="">
            <Button kind="primary" onClick={undoMove}>
              Take it back
            </Button>
            <button type="button" className="deck-btn" disabled={betterShown} onClick={showBetter}>
              <HintIcon />
              Show better
            </button>
            <button type="button" className="deck-btn" onClick={playAnyway}>
              <NextIcon />
              Keep it
            </button>
          </div>
        ) : (
          <>
            {live.paused && (
              <Button kind="primary" wide onClick={resumeClock}>
                Start the clock again
              </Button>
            )}
            {opponent.problem && <p className="deck-problem">{opponent.problem}</p>}
            <div className="deck">
              <button type="button" className="deck-btn" disabled={!canUndo} onClick={undoMove}>
                <UndoIcon />
                Undo
              </button>
              <button type="button" className="deck-btn" disabled={!myTurn || hint?.step === 2} onClick={() => void askHint()}>
                <HintIcon />
                {hint?.step === 1 ? 'Show where' : 'Hint'}
              </button>
              <button type="button" className="deck-btn" onClick={flipBoard}>
                <FlipIcon />
                Flip
              </button>
              <button type="button" className="deck-btn" onClick={() => setMenuOpen(true)}>
                <MoreIcon />
                More
              </button>
            </div>
            <TypeMove open={typing} disabled={!myTurn} onMove={playTyped} />
          </>
        )}
      </div>
      <GameMenu
        live={live}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onType={() => {
          setMenuOpen(false)
          setTyping(true)
        }}
        onShare={() => setSharing(true)}
      />
      {sharing && (
        <Suspense fallback={null}>
          <ShareSheet
            open
            onClose={() => setSharing(false)}
            picture={{ fen, orientation, last: shown, title: `${live.players.w} vs ${live.players.b}`, subtitle: live.outcome ? describeOutcome(live.outcome).title : (opening?.name ?? '') }}
            game={{ game, orientation }}
            name={`${live.players.w} vs ${live.players.b}`.replace(/[^\p{L}\p{N} ._-]/gu, '')}
          />
        </Suspense>
      )}
    </main>
  )
}

const lowTime = () => signal('low-time')

/** The board follows a new way to sit at once: to whoever is next, or back to White. */
const turnTo = (live: LiveGame) => (seat: Seat) => useGame.setState({ orientation: seat === 'pass' ? live.game.turn : 'w' })

const playTyped = (text: string): string | null => {
  const { live } = useGame.getState()
  if (!live) return null
  if (live.paused) resumeClock()
  const result = readTypedMove(live.game, text)
  if (!result.ok) return result.message
  playMove(result.move)
  return null
}

const Thinking = () => (
  <span className="thinking">
    <span className="visually-hidden">Thinking</span>
    <i aria-hidden="true" />
    <i aria-hidden="true" />
    <i aria-hidden="true" />
  </span>
)

/** Tells the player when the auto level has moved. */
const LevelNews = ({ live, next }: { live: LiveGame; next: number | null }) => {
  const autoLevel = useSettings((state) => state.autoLevel)
  if (!autoLevel || !live.level || !next) return null
  if (live.helped) return <p>{live.coach ? 'The coach helped' : 'You used a hint or undo'}, so your level stays the same.</p>
  if (next === live.level) return null
  return (
    <p>
      {next > live.level ? 'Two wins in a row. You move up' : 'Two losses in a row. You move down'} to level {next},{' '}
      {findLevel(next).name}.
    </p>
  )
}

const rematch = (live: LiveGame, nextLevel: number | null) => {
  const ending = live.ending ? findEnding(live.ending) : null
  if (ending) startEnding(ending)
  else if (live.mode === 'computer' && live.human) {
    const { side } = useSettings.getState()
    const human = side === 'random' ? (live.human === 'w' ? 'b' : 'w') : live.human
    startComputerGame({ level: nextLevel ?? live.level ?? 1, human, control: live.control, coach: Boolean(live.coach) })
  } else {
    startGame({ mode: 'local', players: live.players, control: live.control })
  }
}

const GameMenu = ({
  live,
  open,
  onClose,
  onType,
  onShare,
}: {
  live: LiveGame
  open: boolean
  onClose: () => void
  onType: () => void
  onShare: () => void
}) => {
  const showEval = useSettings((state) => state.evalBar)
  const playing = !live.outcome
  const computer = live.mode === 'computer'
  const side = live.human ?? live.game.turn
  const act = (action: () => void) => () => {
    onClose()
    action()
  }
  const offerDraw = async () => {
    if (await offerDrawToComputer()) return
    showToast(live.game.ply < 40 ? "It's too early for the computer to agree to a draw" : 'The computer wants to play on')
  }
  return (
    <Sheet title="Game" open={open} onClose={onClose}>
      <div className="menu">
        {playing && (
          <>
            {computer ? (
              <Button kind="quiet" onClick={act(() => void offerDraw())}>
                <Handshake aria-hidden="true" />
                Offer a draw
              </Button>
            ) : (
              <ConfirmButton confirm="Both players agree? Tap again" onConfirm={act(agreeDraw)}>
                <Handshake aria-hidden="true" />
                Agree to a draw
              </ConfirmButton>
            )}
            <ConfirmButton confirm="Resign this game? Tap again" onConfirm={act(() => resign(side))}>
              <Flag aria-hidden="true" />
              {computer ? 'Resign' : `${colorName(side)} resigns`}
            </ConfirmButton>
            <Button kind="quiet" onClick={onType}>
              <Keyboard aria-hidden="true" />
              Type moves
            </Button>
            {!computer && (
              <div className="menu-seats">
                <Seats onChange={turnTo(live)} />
              </div>
            )}
          </>
        )}
        {computer && playing && !live.control && (
          <Button kind="quiet" onClick={act(() => setCoach(!live.coach))}>
            <GraduationCap aria-hidden="true" />
            {live.coach ? 'Play on without the coach' : 'Ask the coach to watch'}
          </Button>
        )}
        {!live.coach && (
          <Button kind="quiet" onClick={act(() => useSettings.getState().set({ evalBar: !showEval }))}>
            <Gauge aria-hidden="true" />
            {showEval ? 'Hide the evaluation bar' : 'Show the evaluation bar'}
          </Button>
        )}
        <hr />
        <Button kind="quiet" onClick={act(onShare)}>
          <Share2 aria-hidden="true" />
          Share as a picture or animation
        </Button>
        <Button
          kind="quiet"
          onClick={act(async () => showToast((await copyText(livePgn(live))) ? 'Game copied' : "Couldn't copy the game"))}
        >
          <Copy aria-hidden="true" />
          Copy game (PGN)
        </Button>
        <Button
          kind="quiet"
          onClick={act(async () => showToast((await copyText(live.game.fen)) ? 'Position copied' : "Couldn't copy the position"))}
        >
          <Copy aria-hidden="true" />
          Copy position (FEN)
        </Button>
        <Button kind="quiet" onClick={act(() => downloadText(fileName(live), livePgn(live), 'application/x-chess-pgn'))}>
          <Download aria-hidden="true" />
          Save game to a file
        </Button>
        <hr />
        <Button kind="quiet" onClick={act(() => navigate(live.ending ? '/learn/endings' : computer ? '/computer' : '/face-to-face'))}>
          <Plus aria-hidden="true" />
          {live.ending ? 'Another ending' : 'New game'}
        </Button>
      </div>
    </Sheet>
  )
}
