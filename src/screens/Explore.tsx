import { ArrowLeft, Copy, FlipHorizontal2, Palette, Swords, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Board } from '../board/Board.tsx'
import type { Shape } from '../board/Board.tsx'
import { Game, colorName, describeMove, formatScore, opposite, readTypedMove, spokenScore, turnFromFen } from '../core/index.ts'
import type { Color, MoveInput } from '../core/index.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { useAnalysis } from '../engine/use-analysis.ts'
import { goBack, navigate, useQuery } from '../router.tsx'
import { moveFeedback } from '../sound/play.ts'
import { announce, showToast } from '../state/announce.ts'
import { readFromArchive } from '../state/archive.ts'
import { useSettings } from '../state/settings.ts'
import { useTheme } from '../state/theme-store.ts'
import { IconButton } from '../ui/controls.tsx'
import { EvalBar } from '../ui/EvalBar.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { copyText } from '../ui/share.ts'
import { TypeMove } from '../ui/TypeMove.tsx'
import { useOpening } from '../ui/use-opening.ts'
import './game.css'
import './explore.css'

interface Start {
  game: Game
  at: number
  side: Color
}

const fromQuery = (params: URLSearchParams): Start => {
  try {
    const fen = params.get('fen')
    const moves = (params.get('moves') ?? '').split(',').filter(Boolean)
    const game = Game.fromUci(moves, fen ? Game.fromFen(fen).startFen : undefined)
    const at = Math.min(game.ply, Math.max(0, Number(params.get('at') ?? game.ply) || 0))
    return { game, at, side: params.get('side') === 'b' ? 'b' : 'w' }
  } catch {
    return { game: new Game(), at: 0, side: 'w' }
  }
}

/** Try any move for either side and see what the engine thinks of it. */
export const Explore = () => {
  const query = useQuery()
  const [start, setStart] = useState<Start | null>(null)
  useEffect(() => {
    const params = new URLSearchParams(query)
    const id = params.get('game')
    if (!id) {
      setStart(fromQuery(params))
      return
    }
    void readFromArchive(id).then((saved) => {
      try {
        const game = saved ? Game.fromPgn(saved.pgn) : new Game()
        const at = Math.min(game.ply, Math.max(0, Number(params.get('at') ?? game.ply) || 0))
        setStart({ game, at, side: params.get('side') === 'b' || saved?.human === 'b' ? 'b' : 'w' })
      } catch {
        setStart({ game: new Game(), at: 0, side: 'w' })
      }
    })
  }, [query])
  return start ? <ExploreBoard key={query} start={start} /> : null
}

const ExploreBoard = ({ start }: { start: Start }) => {
  const theme = useTheme((state) => state.theme)
  const [game, setGame] = useState(start.game)
  const [ply, setPly] = useState(start.at)
  const [orientation, setOrientation] = useState(start.side)
  const fen = game.fenAt(ply)
  const turn = turnFromFen(fen)
  const shown = ply > 0 ? (game.moves[ply - 1] ?? null) : null

  const here = useMemo(() => {
    const copy = new Game(game.startFen)
    for (const move of game.moves.slice(0, ply)) copy.play(move)
    return copy
  }, [game, ply])
  const over = here.outcome()
  const { lines, problem } = useAnalysis(game, ply, !over || over.reason === 'threefold')
  const opening = useOpening(game, ply)
  const best = lines[0]

  const play = useCallback(
    (input: MoveInput) => {
      const next = here.clone()
      const move = next.play(input)
      if (!move) return
      moveFeedback(move)
      announce(describeMove(move))
      // A move that is already next in the list just steps forward. Anything else starts a new line.
      if (game.moves[ply]?.uci === move.uci) setPly(ply + 1)
      else {
        setGame(next)
        setPly(next.ply)
      }
    },
    [here, game, ply],
  )

  const destinations = useMemo(() => here.destinations(), [here])
  const shapes = useMemo<readonly Shape[]>(
    () => (best ? [{ from: best.first.from, to: best.first.to, tone: 'good' }] : []),
    [best],
  )
  const playOn = () => {
    startComputerGame({ level: useSettings.getState().level, human: turn, control: null, game: here.clone() })
    navigate('/game')
  }

  return (
    <main className="game explore" data-eval="">
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/')}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <div className="game-title">
          <h1>{opening?.name ?? 'Explore'}</h1>
          <p>Move either side freely</p>
        </div>
        <IconButton label="Board and pieces" onClick={() => navigate('/board')}>
          <Palette aria-hidden="true" />
        </IconButton>
      </header>
      <div className="game-eval">
        <EvalBar score={over?.reason === 'checkmate' ? { cp: null, mate: over.winner === 'w' ? 1 : -1 } : (best?.score ?? null)} orientation={orientation} />
      </div>
      <div className="game-board">
        <Board
          fen={fen}
          orientation={orientation}
          destinations={destinations}
          movable="turn"
          lastMove={shown ? { from: shown.from, to: shown.to } : null}
          check={here.inCheck ? here.kingSquare(turn) : null}
          shapes={shapes}
          drawable
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={play}
          label={`Analysis board, ${colorName(orientation).toLowerCase()} at the bottom`}
        />
      </div>
      <div className="lines" aria-label="Best moves">
        {over && over.reason !== 'threefold' ? (
          <p className="lines-note">{over.winner ? `Checkmate. ${colorName(over.winner)} wins.` : 'This position is a draw.'}</p>
        ) : problem ? (
          <p className="lines-note">The engine couldn't start. Reload the page to try again.</p>
        ) : lines.length ? (
          lines.map((line, index) => (
            <button key={index} type="button" className="line" onClick={() => play(line.first)}>
              <b>
                <span aria-hidden="true">{formatScore(line.score)}</span>
                <span className="visually-hidden">{spokenScore(line.score)}. Best line:</span>
              </b>
              <span>{line.moves.join(' ')}</span>
            </button>
          ))
        ) : (
          <p className="lines-note">Thinking…</p>
        )}
      </div>
      <div className="game-moves">
        <MoveList
          moves={game.moves}
          current={ply}
          live
          onView={(next) => setPly(next === null ? game.ply : Math.max(0, Math.min(game.ply, next)))}
          startsWithBlack={turnFromFen(game.startFen) === 'b'}
          firstNumber={Number(game.startFen.split(' ')[5]) || 1}
          empty="Play a move on the board"
        />
      </div>
      <div className="game-deck">
        <div className="deck">
          <button type="button" className="deck-btn" disabled={ply === 0} onClick={() => setPly(ply - 1)}>
            <Undo2 aria-hidden="true" />
            Back
          </button>
          <button type="button" className="deck-btn" onClick={() => setOrientation(opposite(orientation))}>
            <FlipHorizontal2 aria-hidden="true" />
            Flip
          </button>
          <button
            type="button"
            className="deck-btn"
            onClick={async () => showToast((await copyText(fen)) ? 'Position copied' : "Couldn't copy the position")}
          >
            <Copy aria-hidden="true" />
            Copy
          </button>
          <button type="button" className="deck-btn" disabled={Boolean(over)} onClick={playOn}>
            <Swords aria-hidden="true" />
            Play on
          </button>
        </div>
        <TypeMove
          disabled={Boolean(over)}
          onMove={(text) => {
            const result = readTypedMove(here, text)
            if (!result.ok) return result.message
            play(result.move)
            return null
          }}
        />
      </div>
    </main>
  )
}
