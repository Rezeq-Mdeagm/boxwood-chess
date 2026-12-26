import {
  ArrowLeft,
  Copy,
  Download,
  Ellipsis,
  Flag,
  FlipHorizontal2,
  Gauge,
  Handshake,
  Keyboard,
  Lightbulb,
  Palette,
  Plus,
  Undo2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Board } from '../board/Board.tsx'
import type { BoardHandle, Shape } from '../board/Board.tsx'
import {
  capturedPieces,
  colorName,
  describeMove,
  describeOutcome,
  materialBalance,
  readTypedMove,
  turnFromFen,
} from '../core/index.ts'
import type { Color, MoveInput, Square } from '../core/index.ts'
import { findLevel } from '../engine/levels.ts'
import {
  askHint,
  computerName,
  offerDrawToComputer,
  startComputerGame,
  useOpponent,
  watchGame,
} from '../engine/opponent.ts'
import { useEvaluation } from '../engine/use-evaluation.ts'
import { goBack, navigate } from '../router.tsx'
import { moveFeedback, signal } from '../sound/play.ts'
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
  startGame,
  undoDepth,
  undoMove,
  useGame,
  viewMove,
} from '../state/game-store.ts'
import type { LiveGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import { useTheme } from '../state/theme-store.ts'
import { Button, ConfirmButton, IconButton, Sheet } from '../ui/controls.tsx'
import { EvalBar } from '../ui/EvalBar.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { PlayerBar } from '../ui/PlayerBar.tsx'
import { ResultPanel } from '../ui/ResultPanel.tsx'
import { copyText, downloadText } from '../ui/share.ts'
import { useOpening } from '../ui/use-opening.ts'
import './game.css'

const NO_DESTINATIONS: ReadonlyMap<Square, readonly Square[]> = new Map()
const NO_SHAPES: readonly Shape[] = []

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
  const turnBoard = useSettings((state) => state.turnBoard)
  const showEval = useSettings((state) => state.evalBar)
  const opponent = useOpponent()
  const [menuOpen, setMenuOpen] = useState(false)
  const [typing, setTyping] = useState(false)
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
          window.setTimeout(() => signal('end'), 260)
          announce(`${text.title}. ${text.detail}`)
        } else if (event.type === 'undo') {
          announce('Move taken back')
        }
      }),
    [live.mode],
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
    for (const [square, piece] of boardOf(fen)) if (piece === `${turn}k`) return square
    return null
  }, [shown, game, fen, turn])

  const taken = useMemo(() => capturedPieces(moves.slice(0, ply)), [moves, ply])
  const balance = useMemo(() => materialBalance(fen), [fen])
  const opening = useOpening(game, ply)

  const onMove = useCallback((move: MoveInput) => {
    // Picking up a piece while the clock is waiting starts it again.
    if (useGame.getState().live?.paused) resumeClock()
    playMove(move)
  }, [])

  useBoardKeys(ply, atLive)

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
    />
  )
  const modeName = computer ? computerName(live.level ?? 1) : 'Two players'
  const top: Color = orientation === 'w' ? 'b' : 'w'
  const canUndo = undoDepth(live) > 0
  const first = turnFromFen(game.startFen)

  return (
    <main className="game" data-eval={showEval || undefined}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/')}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <div className="game-title">
          <h1>{opening?.name ?? modeName}</h1>
          <p>
            {opening
              ? modeName
              : !playing
                ? 'Game over'
                : computer
                  ? myTurn
                    ? `Your move, ${colorName(turn).toLowerCase()}`
                    : "The computer's move"
                  : `${colorName(turn)} to move`}
          </p>
        </div>
        <IconButton label="Board and pieces" onClick={() => navigate('/board')}>
          <Palette aria-hidden="true" />
        </IconButton>
      </header>
      <div className="game-eval">{showEval && <EvalBar score={score} orientation={orientation} />}</div>
      <div className="game-top">{bar(top)}</div>
      <div className="game-board">
        <Board
          ref={board}
          fen={fen}
          orientation={orientation}
          destinations={destinations}
          movable={myTurn ? 'turn' : null}
          lastMove={lastMove}
          check={check}
          hint={hintSquares}
          shapes={hintShapes}
          drawable
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={onMove}
          label={`Chessboard, ${colorName(orientation).toLowerCase()} at the bottom`}
        />
      </div>
      <div className="game-bottom">{bar(orientation)}</div>
      {live.outcome && (
        <ResultPanel
          outcome={live.outcome}
          {...(computer && live.outcome.winner
            ? { title: live.outcome.winner === live.human ? 'You win' : 'The computer wins' }
            : {})}
        >
          {computer && <LevelNews live={live} next={opponent.nextLevel} />}
        </ResultPanel>
      )}
      <div className="game-moves">
        <MoveList
          moves={moves}
          current={ply}
          live={atLive}
          onView={viewMove}
          startsWithBlack={first === 'b'}
          firstNumber={Number(game.startFen.split(' ')[5]) || 1}
          liveLabel={playing ? 'Return to game' : 'Go to the end'}
        />
      </div>
      <div className="game-deck">
        {live.outcome ? (
          <div className="deck" data-over="">
            <Button kind="primary" onClick={() => rematch(live, opponent.nextLevel)}>
              {computer && opponent.nextLevel && opponent.nextLevel !== live.level
                ? `Play level ${opponent.nextLevel}`
                : 'Play again'}
            </Button>
            <Button onClick={undoMove} disabled={!canUndo}>
              Undo
            </Button>
            <Button onClick={() => setMenuOpen(true)}>More</Button>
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
                <Undo2 aria-hidden="true" />
                Undo
              </button>
              <button type="button" className="deck-btn" disabled={!myTurn || hint?.step === 2} onClick={() => void askHint()}>
                <Lightbulb aria-hidden="true" />
                {hint?.step === 1 ? 'Show where' : 'Hint'}
              </button>
              <button type="button" className="deck-btn" onClick={flipBoard}>
                <FlipHorizontal2 aria-hidden="true" />
                Flip
              </button>
              <button type="button" className="deck-btn" onClick={() => setMenuOpen(true)}>
                <Ellipsis aria-hidden="true" />
                More
              </button>
            </div>
            <TypeMove open={typing} disabled={!myTurn} />
          </>
        )}
      </div>
      <GameMenu
        live={live}
        open={menuOpen}
        turnBoard={turnBoard}
        onClose={() => setMenuOpen(false)}
        onType={() => {
          setMenuOpen(false)
          setTyping(true)
        }}
      />
    </main>
  )
}

const lowTime = () => signal('low-time')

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
  if (live.helped) return <p>You used a hint or undo, so your level stays the same.</p>
  if (next === live.level) return null
  return (
    <p>
      {next > live.level ? 'Two wins in a row. You move up' : 'Two losses in a row. You move down'} to level {next},{' '}
      {findLevel(next).name}.
    </p>
  )
}

const boardOf = (fen: string): Map<Square, string> => {
  const map = new Map<Square, string>()
  ;(fen.split(' ')[0] ?? '').split('/').forEach((row, index) => {
    let file = 0
    for (const char of row) {
      if (Number(char)) file += Number(char)
      else {
        const type = char.toLowerCase()
        map.set(`${'abcdefgh'[file]}${8 - index}` as Square, `${char === type ? 'b' : 'w'}${type}`)
        file += 1
      }
    }
  })
  return map
}

const rematch = (live: LiveGame, nextLevel: number | null) => {
  if (live.mode === 'computer' && live.human) {
    const { side } = useSettings.getState()
    const human = side === 'random' ? (live.human === 'w' ? 'b' : 'w') : live.human
    startComputerGame({ level: nextLevel ?? live.level ?? 1, human, control: live.control })
  } else {
    startGame({ mode: 'local', players: live.players, control: live.control })
  }
}

/** Arrow keys step through the moves, unless they are moving around the board or inside a text box. */
const useBoardKeys = (ply: number, atLive: boolean) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select, dialog, [role="grid"]')) return
      if (event.key === 'ArrowLeft') viewMove(ply - 1)
      else if (event.key === 'ArrowRight') viewMove(ply + 1)
      else if (event.key === 'ArrowUp' || event.key === 'Home') viewMove(0)
      else if (event.key === 'ArrowDown' || event.key === 'End') viewMove(null)
      else if (/^[a-hNBRQKO]$/.test(event.key) && atLive) {
        // Start typing a move from anywhere on the page.
        const box = document.querySelector<HTMLInputElement>('.type-move input')
        if (!box || !box.offsetParent) return
        box.focus()
        return
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ply, atLive])
}

const TypeMove = ({ open, disabled }: { open: boolean; disabled: boolean }) => {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const { live } = useGame.getState()
    if (!live) return
    if (live.paused) resumeClock()
    const result = readTypedMove(live.game, text)
    if (!result.ok) {
      setProblem(result.message)
      return
    }
    setText('')
    setProblem('')
    playMove(result.move)
  }
  return (
    <form className="type-move" data-open={open || undefined} onSubmit={submit}>
      <label className="visually-hidden" htmlFor="typed-move">
        Type a move
      </label>
      <input
        ref={input}
        id="typed-move"
        className="text-input"
        value={text}
        placeholder="Type a move, such as Nf3"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="go"
        disabled={disabled}
        aria-invalid={Boolean(problem)}
        aria-describedby="typed-move-problem"
        onChange={(event) => {
          setText(event.target.value)
          setProblem('')
        }}
      />
      <Button type="submit" disabled={disabled}>
        Play
      </Button>
      <span id="typed-move-problem" role="alert" className={problem ? 'type-problem' : 'visually-hidden'}>
        {problem}
      </span>
    </form>
  )
}

const GameMenu = ({
  live,
  open,
  turnBoard,
  onClose,
  onType,
}: {
  live: LiveGame
  open: boolean
  turnBoard: boolean
  onClose: () => void
  onType: () => void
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
              <Button kind="quiet" onClick={() => useSettings.getState().set({ turnBoard: !turnBoard })}>
                <FlipHorizontal2 aria-hidden="true" />
                {turnBoard ? 'Stop turning the board' : 'Turn the board after each move'}
              </Button>
            )}
          </>
        )}
        <Button kind="quiet" onClick={act(() => useSettings.getState().set({ evalBar: !showEval }))}>
          <Gauge aria-hidden="true" />
          {showEval ? 'Hide the evaluation bar' : 'Show the evaluation bar'}
        </Button>
        <hr />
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
        <Button kind="quiet" onClick={act(() => navigate(computer ? '/computer' : '/people'))}>
          <Plus aria-hidden="true" />
          New game
        </Button>
      </div>
    </Sheet>
  )
}
