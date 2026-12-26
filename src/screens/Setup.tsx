import { Eraser, Hand, Search, Share2, Swords } from 'lucide-react'
import { Suspense, lazy, useMemo, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Board } from '../board/Board.tsx'
import { Game, PIECE_NAMES, START_FEN, boardFromFen, colorName, opposite, turnFromFen } from '../core/index.ts'
import type { BoardMap, Color, Piece, PieceType, Square } from '../core/index.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { BackIcon, MoreIcon } from '../menu/icons.tsx'
import { goBack, navigate, useQuery } from '../router.tsx'
import { castlingOptions, problemWith, toFen } from '../setup/position.ts'
import { playSound } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import { startGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import { useTheme } from '../state/theme-store.ts'
import { Button, Choices, IconButton, Sheet, Switch } from '../ui/controls.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import { copyText } from '../ui/share.ts'
import './game.css'
import './setup.css'

const ShareSheet = lazy(() => import('../share/ShareSheet.tsx').then((module) => ({ default: module.ShareSheet })))

const TYPES: readonly PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p']
const TURNS = [
  { value: 'w', label: 'White to move' },
  { value: 'b', label: 'Black to move' },
] as const
const RIGHTS: Record<string, string> = { K: 'White, short side', Q: 'White, long side', k: 'Black, short side', q: 'Black, long side' }

type Tool = 'hand' | 'eraser' | Piece
const sameTool = (a: Tool, b: Tool): boolean => (typeof a === 'string' || typeof b === 'string' ? a === b : a.type === b.type && a.color === b.color)

/** The square under a finger, wherever the finger went down. */
const squareUnder = (x: number, y: number): Square | null =>
  (document
    .elementsFromPoint(x, y)
    .map((element) => (element as HTMLElement).dataset?.['sq'])
    .find(Boolean) as Square | undefined) ?? null

interface Drag {
  piece: Piece
  from: Square | null
  x: number
  y: number
  moved: boolean
}

/** Any position, put together by hand: to play it out, to study it or to share it. */
export const Setup = () => {
  const query = useQuery()
  const start = useMemo(() => {
    try {
      return Game.fromFen(new URLSearchParams(query).get('fen') ?? START_FEN).fen
    } catch {
      return START_FEN
    }
  }, [query])
  return <Editor key={start} start={start} />
}

const Editor = ({ start }: { start: string }) => {
  const theme = useTheme((state) => state.theme)
  const [pieces, setPieces] = useState<BoardMap>(() => boardFromFen(start))
  const [turn, setTurn] = useState<Color>(() => turnFromFen(start))
  const [castling, setCastling] = useState<string[]>(() => [...(start.split(' ')[2] ?? '')].filter((right) => right !== '-'))
  const [orientation, setOrientation] = useState<Color>('w')
  const [tool, setTool] = useState<Tool>('hand')
  const [picked, setPicked] = useState<Square | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [open, setOpen] = useState<'play' | 'more' | 'share' | null>(null)
  const [code, setCode] = useState('')
  const painting = useRef<Square | null>(null)

  const fen = toFen(pieces, turn, castling)
  const problem = useMemo(() => problemWith(pieces, turn), [pieces, turn])
  const over = useMemo(() => (problem ? null : new Game(fen).outcome()), [problem, fen])

  const change = (update: (next: Map<Square, Piece>) => void) => {
    setPieces((now) => {
      const next = new Map(now)
      update(next)
      return next
    })
  }
  const put = (square: Square, piece: Piece | null) => {
    change((next) => {
      if (piece) next.set(square, piece)
      else next.delete(square)
    })
    playSound(piece ? 'move' : 'capture')
    announce(piece ? `${colorName(piece.color)} ${PIECE_NAMES[piece.type]} on ${square}` : `${square} is empty`)
  }
  const shift = (from: Square, to: Square | null) => {
    const piece = pieces.get(from)
    if (!piece || from === to) return
    change((next) => {
      next.delete(from)
      if (to) next.set(to, piece)
    })
    playSound(to ? 'move' : 'capture')
  }
  const load = (text: string): boolean => {
    try {
      const { fen: next } = Game.fromFen(text)
      setPieces(boardFromFen(next))
      setTurn(turnFromFen(next))
      setCastling([...(next.split(' ')[2] ?? '')])
      setPicked(null)
      return true
    } catch {
      return false
    }
  }

  const down = (event: PointerEvent<HTMLDivElement>) => {
    const square = squareUnder(event.clientX, event.clientY)
    if (!square) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const here = pieces.get(square)
    if (tool === 'hand') {
      if (picked && picked !== square) {
        shift(picked, square)
        setPicked(null)
      } else if (here) {
        setDrag({ piece: here, from: square, x: event.clientX, y: event.clientY, moved: false })
      }
      return
    }
    painting.current = square
    if (tool === 'eraser') {
      if (here) put(square, null)
    } else put(square, here && sameTool(here, tool) ? null : tool)
  }
  const move = (event: PointerEvent<HTMLElement>) => {
    if (drag) {
      const far = Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6
      if (drag.moved || far) setDrag({ ...drag, x: event.clientX, y: event.clientY, moved: true })
      return
    }
    // Holding on and moving across the board paints a whole row of pawns.
    if (!painting.current || tool === 'hand') return
    const square = squareUnder(event.clientX, event.clientY)
    if (!square || square === painting.current) return
    painting.current = square
    if (tool === 'eraser') {
      if (pieces.has(square)) put(square, null)
    } else put(square, tool)
  }
  const up = (event: PointerEvent<HTMLElement>) => {
    painting.current = null
    if (!drag) return
    const square = squareUnder(event.clientX, event.clientY)
    setDrag(null)
    if (!drag.moved) {
      if (drag.from) setPicked(picked === drag.from ? null : drag.from)
      return
    }
    setPicked(null)
    if (drag.from) shift(drag.from, square)
    else if (square) put(square, drag.piece)
  }

  const tray = (color: Color) => (
    <div className="tray" role="group" aria-label={`${colorName(color)} pieces`}>
      {TYPES.map((type) => {
        const piece = { type, color }
        return (
          <button
            key={type}
            type="button"
            aria-label={`${colorName(color)} ${PIECE_NAMES[type]}`}
            aria-pressed={sameTool(tool, piece)}
            onClick={() => {
              setTool(sameTool(tool, piece) ? 'hand' : piece)
              setPicked(null)
            }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              setDrag({ piece, from: null, x: event.clientX, y: event.clientY, moved: false })
            }}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => setDrag(null)}
          >
            <span className="pc-still" data-p={`${color}${type}`} aria-hidden="true" />
          </button>
        )
      })}
      {color === orientation ? (
        <button type="button" aria-label="Move pieces" title="Move pieces" aria-pressed={tool === 'hand'} onClick={() => setTool('hand')}>
          <Hand aria-hidden="true" />
        </button>
      ) : (
        <button type="button" aria-label="Remove pieces" title="Remove pieces" aria-pressed={tool === 'eraser'} onClick={() => setTool(tool === 'eraser' ? 'hand' : 'eraser')}>
          <Eraser aria-hidden="true" />
        </button>
      )}
    </div>
  )

  const shown = drag?.moved && drag.from ? toFen(new Map([...pieces].filter(([square]) => square !== drag.from)), turn, castling) : fen
  const options = castlingOptions(pieces)
  const playComputer = (human: Color) => {
    startComputerGame({ level: useSettings.getState().level, human, control: null, game: new Game(fen), coach: useSettings.getState().coach })
    navigate('/game')
  }

  return (
    <main className="game setup" data-fen={fen} data-problem={Boolean(problem) || undefined}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/')}>
          <BackIcon />
        </IconButton>
        <FitTitle title="Set up a position" note={problem ? 'Not ready yet' : over ? 'This game would be over' : 'Ready to play'} />
      </header>
      <div className="game-top">{tray(opposite(orientation))}</div>
      <div className="game-board">
        <Board fen={shown} orientation={orientation} movable={null} hint={picked ? { from: picked } : null} coordinates={theme.coordinates} frame={theme.frame} label="The position" />
        <div className="setup-layer" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} />
      </div>
      <div className="game-bottom">{tray(orientation)}</div>
      <div className="setup-note">
        <Choices legend="Side to move" hideLegend options={TURNS} value={turn} onChange={setTurn} />
        <p role="status" data-tone={problem ? 'bad' : undefined}>
          {problem ?? (over ? (over.winner ? 'This is checkmate already.' : 'This is a draw already.') : 'Tap a piece above or below the board, then its square. Drag pieces to move them, or off the board to remove them.')}
        </p>
      </div>
      <div className="game-deck">
        <div className="deck" data-over="">
          <Button kind="primary" disabled={Boolean(problem || over)} onClick={() => setOpen('play')}>
            Play
          </Button>
          <button type="button" className="deck-btn" disabled={Boolean(problem)} onClick={() => navigate(`/explore?fen=${encodeURIComponent(fen)}&side=${orientation}`)}>
            <Search aria-hidden="true" />
            Explore
          </button>
          <button type="button" className="deck-btn" disabled={Boolean(problem)} onClick={() => setOpen('share')}>
            <Share2 aria-hidden="true" />
            Share
          </button>
          <button
            type="button"
            className="deck-btn"
            onClick={() => {
              setCode(fen)
              setOpen('more')
            }}
          >
            <MoreIcon />
            More
          </button>
        </div>
      </div>
      {drag?.moved && <span className="pc-still setup-ghost" data-p={`${drag.piece.color}${drag.piece.type}`} style={{ left: drag.x, top: drag.y }} aria-hidden="true" />}
      <Sheet title="Play from here" open={open === 'play'} onClose={() => setOpen(null)}>
        <div className="menu">
          <Button kind="quiet" onClick={() => playComputer('w')}>
            <span className="player-side" data-color="w" aria-hidden="true" />
            White against the computer
          </Button>
          <Button kind="quiet" onClick={() => playComputer('b')}>
            <span className="player-side" data-color="b" aria-hidden="true" />
            Black against the computer
          </Button>
          <Button
            kind="quiet"
            onClick={() => {
              startGame({ mode: 'local', players: { w: 'White', b: 'Black' }, control: null, game: new Game(fen) })
              navigate('/game')
            }}
          >
            <Swords aria-hidden="true" />
            Two players on this device
          </Button>
        </div>
      </Sheet>
      <Sheet title="Position" open={open === 'more'} onClose={() => setOpen(null)}>
        <div className="menu">
          <Button
            kind="quiet"
            onClick={() => {
              load(START_FEN)
              setOpen(null)
            }}
          >
            Start position
          </Button>
          <Button
            kind="quiet"
            onClick={() => {
              setPieces(new Map())
              setCastling([])
              setPicked(null)
              setOpen(null)
            }}
          >
            Empty board
          </Button>
          <Button
            kind="quiet"
            onClick={() => {
              setOrientation(opposite(orientation))
              setOpen(null)
            }}
          >
            Flip the board
          </Button>
          {options.length > 0 && (
            <fieldset className="field setup-castling">
              <legend>Castling is still possible</legend>
              {options.map((right) => (
                <Switch key={right} label={RIGHTS[right] ?? ''} checked={castling.includes(right)} onChange={(on) => setCastling(on ? [...castling, right] : castling.filter((entry) => entry !== right))} />
              ))}
            </fieldset>
          )}
          <form
            className="setup-code"
            onSubmit={(event) => {
              event.preventDefault()
              if (load(code)) setOpen(null)
              else showToast("That isn't a position this app can read")
            }}
          >
            <label htmlFor="setup-code">Position code (FEN)</label>
            <input id="setup-code" className="text-input" value={code} spellCheck={false} autoCapitalize="none" autoComplete="off" onChange={(event) => setCode(event.target.value)} />
            <Button type="submit">Use it</Button>
            <Button onClick={async () => showToast((await copyText(fen)) ? 'Position copied' : "Couldn't copy the position")}>Copy</Button>
          </form>
        </div>
      </Sheet>
      {open === 'share' && (
        <Suspense fallback={null}>
          <ShareSheet open onClose={() => setOpen(null)} picture={{ fen, orientation, title: `${colorName(turn)} to move`, subtitle: 'What would you play?' }} name="Boxwood position" />
        </Suspense>
      )}
    </main>
  )
}
