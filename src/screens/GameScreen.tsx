import {
  ArrowLeft,
  Copy,
  Download,
  Ellipsis,
  FlipHorizontal2,
  Handshake,
  Flag,
  Keyboard,
  Palette,
  Plus,
  Undo2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Board } from '../board/Board.tsx'
import type { BoardHandle } from '../board/Board.tsx'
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
import { Button, IconButton, Sheet } from '../ui/controls.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { PlayerBar } from '../ui/PlayerBar.tsx'
import { ResultPanel } from '../ui/ResultPanel.tsx'
import { copyText, downloadText } from '../ui/share.ts'
import { useOpening } from '../ui/use-opening.ts'
import './game.css'

const NO_DESTINATIONS: ReadonlyMap<Square, readonly Square[]> = new Map()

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
    />
  )
  const top: Color = orientation === 'w' ? 'b' : 'w'
  const canUndo = undoDepth(live) > 0
  const first = turnFromFen(game.startFen)

  return (
    <main className="game">
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/')}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <div className="game-title">
          <h1>{opening?.name ?? 'Two players'}</h1>
          <p>{opening ? 'Two players' : `${colorName(turn)} to move`}</p>
        </div>
        <IconButton label="Board and pieces" onClick={() => navigate('/board')}>
          <Palette aria-hidden="true" />
        </IconButton>
      </header>
      <div className="game-eval" />
      <div className="game-top">{bar(top)}</div>
      <div className="game-board">
        <Board
          ref={board}
          fen={fen}
          orientation={orientation}
          destinations={destinations}
          movable={playing && atLive ? 'turn' : null}
          lastMove={lastMove}
          check={check}
          drawable
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={onMove}
          label={`Chessboard, ${colorName(orientation).toLowerCase()} at the bottom`}
        />
      </div>
      <div className="game-bottom">{bar(orientation)}</div>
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
          <ResultPanel outcome={live.outcome}>
            <Button kind="primary" onClick={() => rematch(live)}>
              Play again
            </Button>
            <Button onClick={undoMove} disabled={!canUndo}>
              Undo
            </Button>
            <Button onClick={() => setMenuOpen(true)}>More</Button>
          </ResultPanel>
        ) : (
          <>
            {live.paused && (
              <Button kind="primary" wide onClick={resumeClock}>
                Start the clock again
              </Button>
            )}
            <div className="deck">
              <button type="button" className="deck-btn" disabled={!canUndo} onClick={undoMove}>
                <Undo2 aria-hidden="true" />
                Undo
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
            <TypeMove open={typing} disabled={!atLive} />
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

const rematch = (live: LiveGame) =>
  startGame({ mode: live.mode, players: live.players, control: live.control })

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
  const playing = !live.outcome
  const turn = live.game.turn
  const act = (action: () => void) => () => {
    onClose()
    action()
  }
  return (
    <Sheet title="Game" open={open} onClose={onClose}>
      <div className="menu">
        {playing && (
          <>
            <Button kind="quiet" onClick={act(agreeDraw)}>
              <Handshake aria-hidden="true" />
              Agree to a draw
            </Button>
            <Button kind="quiet" onClick={act(() => resign(turn))}>
              <Flag aria-hidden="true" />
              {colorName(turn)} resigns
            </Button>
            <Button kind="quiet" onClick={onType}>
              <Keyboard aria-hidden="true" />
              Type moves
            </Button>
            <Button
              kind="quiet"
              aria-pressed={turnBoard}
              onClick={() => useSettings.getState().set({ turnBoard: !turnBoard })}
            >
              <FlipHorizontal2 aria-hidden="true" />
              {turnBoard ? 'Stop turning the board' : 'Turn the board after each move'}
            </Button>
            <hr />
          </>
        )}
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
        <Button kind="quiet" onClick={act(() => navigate('/people'))}>
          <Plus aria-hidden="true" />
          New game
        </Button>
      </div>
    </Sheet>
  )
}
