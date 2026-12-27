import { Copy, Download, Flag, Handshake, Keyboard, MessageCircle, Plus, UserRound } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { BackIcon, FlipIcon, MoreIcon, ReviewIcon } from '../menu/icons.tsx'
import { PlayBoard } from '../board/PlayBoard.tsx'
import {
  MESSAGES,
  capturedPieces,
  controlLabel,
  controlOf,
  kingSquare,
  materialBalance,
  opposite,
  outcomeOf,
  readTypedMove,
  turnFromFen,
} from '../core/index.ts'
import type { Color, Destinations, MoveInput } from '../core/index.ts'
import {
  answerDraw,
  askRematch,
  claimTime,
  claimWin,
  offerDraw,
  playOnline,
  resignOnline,
  say,
  setPremove,
  useOnline,
} from '../online/online-store.ts'
import type { OnlineView } from '../online/online-store.ts'
import { nameOf, onlinePgn } from '../online/saved-online.ts'
import { AfterGame } from '../social/AfterGame.tsx'
import { usePhoto } from '../social/photo.ts'
import { PlayerPicture } from '../social/PlayerPicture.tsx'
import { useRival } from '../social/rival.ts'
import { refreshSocial } from '../social/social-store.ts'
import { goBack, navigate } from '../router.tsx'
import { signal } from '../sound/play.ts'
import { showToast } from '../state/announce.ts'
import { useSettings } from '../state/settings.ts'
import { useTheme } from '../state/theme-store.ts'
import { BoardTools } from '../ui/BoardTools.tsx'
import { Button, IconButton, Sheet } from '../ui/controls.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { Picture } from '../ui/Picture.tsx'
import { PlayerBar } from '../ui/PlayerBar.tsx'
import { ResultPanel } from '../ui/ResultPanel.tsx'
import { TypeMove } from '../ui/TypeMove.tsx'
import { copyText, downloadText } from '../ui/share.ts'
import { useBoardKeys } from '../ui/use-board-keys.ts'
import { minutes, useNow } from '../ui/use-now.ts'
import { useOpening } from '../ui/use-opening.ts'
import './game.css'
import './people.css'

const NO_DESTINATIONS: Destinations = new Map()

export const OnlineGame = ({ view }: { view: OnlineView }) => {
  const { row, me, game, clock } = view
  const { pending, premove, offset, goneSince, message, busy, offline, rematch } = useOnline()
  const theme = useTheme((state) => state.theme)
  const [flipped, setFlipped] = useState(false)
  const [looking, setLooking] = useState<{ at: number; of: number } | null>(null)
  const [sheet, setSheet] = useState<'menu' | 'say' | null>(null)
  const [typing, setTyping] = useState(false)

  const moves = game.moves
  // A new move always brings the board back to the present.
  const viewPly = looking && looking.of === moves.length && looking.at < moves.length ? looking.at : null
  const ply = viewPly ?? moves.length
  const atLive = viewPly === null
  const fen = game.fenAt(ply)
  const turn = turnFromFen(fen)
  const outcome = outcomeOf(row)
  const active = row.status === 'active'
  const myTurn = active && game.turn === me && !pending
  const them = opposite(me)
  const theirName = nameOf(row, them)
  const orientation: Color = flipped ? them : me

  const rival = useRival(them === 'w' ? row.white : row.black)
  const avatar = useSettings((state) => state.avatar)
  const photo = usePhoto((state) => state.photo)
  const faces: Record<Color, ReactNode> = {
    [me]: <Picture avatar={avatar} photo={photo?.image} size={36} />,
    [them]: <PlayerPicture card={rival?.card ?? { id: null, photo: null, online: null, avatar: (them === 'w' ? row.white_avatar : row.black_avatar) ?? 'pawn' }} size={36} dot={false} />,
  } as Record<Color, ReactNode>
  // Someone met in this game can become a friend right after it.
  useEffect(() => {
    if (!active) void refreshSocial()
  }, [active])

  const onView = useCallback(
    (next: number | null) => setLooking(next === null ? null : { at: Math.max(0, next), of: moves.length }),
    [moves.length],
  )
  useBoardKeys(ply, atLive, onView)

  // An agreed rematch starts at once, for both players.
  useEffect(() => {
    if (rematch) navigate(`/play/${rematch}`, { replace: true })
  }, [rematch])

  // A player looking at another tab sees whose move it is.
  useEffect(() => {
    document.title = myTurn ? 'Your move | Boxwood chess' : 'Online game | Boxwood chess'
    return () => {
      document.title = 'Boxwood chess'
    }
  }, [myTurn])

  const destinations = useMemo(() => (myTurn && atLive ? game.destinations() : NO_DESTINATIONS), [game, myTurn, atLive])
  const shown = ply > 0 ? (moves[ply - 1] ?? null) : null
  const lastMove = useMemo(() => (shown ? { from: shown.from, to: shown.to } : null), [shown])
  const check = shown?.check ? kingSquare(fen, turn) : null
  const taken = useMemo(() => capturedPieces(moves.slice(0, ply)), [moves, ply])
  const balance = useMemo(() => materialBalance(fen), [fen])
  const opening = useOpening(game, ply)
  const onMove = useCallback((move: MoveInput) => void playOnline(move), [])

  const now = useNow(active && goneSince !== null)
  const canClaim = active && goneSince !== null && now >= claimTime(goneSince, row)

  const noteFor = (color: Color): ReactNode => {
    if (message?.from === color) return <span className="said">{message.text}</span>
    const change = color === 'w' ? row.white_change : row.black_change
    if (!active) {
      return change === null ? undefined : (
        <span className={change >= 0 ? 'rating-up' : 'rating-down'}>
          {change >= 0 ? `+${change}` : `−${-change}`}
        </span>
      )
    }
    if (color === them && goneSince !== null) return <span className="away">{row.initial_ms === null ? 'Not here right now' : `Away ${minutes((now - goneSince) / 1000)}`}</span>
    if (row.draw_offer === color) return 'offers a draw'
    return undefined
  }
  const bar = (color: Color) => {
    const rating = color === 'w' ? row.white_rating : row.black_rating
    const change = (color === 'w' ? row.white_change : row.black_change) ?? 0
    return (
      <PlayerBar
        name={row.rated && rating !== null ? `${nameOf(row, color)} (${rating + change})` : nameOf(row, color)}
        color={color}
        taken={taken[color]}
        lead={color === 'w' ? balance : -balance}
        active={active && atLive && turn === color}
        clock={clock}
        clockOffset={offset}
        {...(color === me ? { onLowTime: lowTime } : {})}
        note={noteFor(color)}
        picture={faces[color]}
      />
    )
  }

  const kind = row.rated ? 'Rated game' : 'Friendly game'
  const again = () => {
    const control = controlOf(row)
    navigate(row.rated && control ? `/match?clock=${encodeURIComponent(controlLabel(control))}` : '/people', { replace: true })
  }
  const started = moves.length >= 2
  const canRematch = Boolean(row.white && row.black) && row.reason !== 'aborted'

  return (
    <main className="game" data-online="">
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack('/')}>
          <BackIcon />
        </IconButton>
        <FitTitle
          title={offline ? "Can't reach the server. Trying again." : (opening?.name ?? kind)}
          note={!active ? 'Game over' : myTurn ? 'Your move' : 'Their move'}
        />
        <BoardTools />
      </header>
      <div className="game-eval" />
      <div className="game-top">{bar(opposite(orientation))}</div>
      <div className="game-board">
        <PlayBoard
          fen={fen}
          orientation={orientation}
          destinations={destinations}
          movable={myTurn && atLive ? me : null}
          premovable={active && atLive && !myTurn ? me : null}
          premove={premove}
          lastMove={lastMove}
          check={check}
          mate={Boolean(shown?.mate)}
          drawable
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={onMove}
          onPremove={setPremove}
          label={`Chessboard, you play ${me === 'w' ? 'white' : 'black'}`}
        />
      </div>
      <div className="game-bottom">{bar(orientation)}</div>
      {outcome && (
        <ResultPanel
          outcome={outcome}
          {...(outcome.winner
            ? outcome.winner === me
              ? { title: 'You win', tone: 'win' as const }
              : { title: `${theirName} wins`, tone: 'loss' as const }
            : {})}
        >
          {!canRematch && row.reason !== 'aborted' && <p>{theirName} has left Boxwood.</p>}
          {rival && <AfterGame rival={rival} />}
        </ResultPanel>
      )}
      <div className="game-moves">
        <MoveList
          moves={moves}
          current={ply}
          live={atLive}
          onView={onView}
          liveLabel={active ? 'Return to game' : 'Go to the end'}
          empty={me === 'w' ? 'You move first' : 'White moves first'}
        />
      </div>
      <div className="game-deck">
        {!active ? (
          <div className="deck" data-over="">
            {canRematch && (
              <Button kind="primary" className="btn-wrap" disabled={busy || row.rematch_offer === me} onClick={() => void askRematch()}>
                {row.rematch_offer === me ? 'Rematch offered' : row.rematch_offer ? 'Accept rematch' : 'Rematch'}
              </Button>
            )}
            {!canRematch && (
              <Button kind="primary" onClick={again}>
                {row.rated ? 'New opponent' : 'New game'}
              </Button>
            )}
            {started && (
              <button type="button" className="deck-btn" onClick={() => navigate(`/review/${row.id}`)}>
                <ReviewIcon />
                Review
              </button>
            )}
            {canRematch && (
              <button type="button" className="deck-btn" onClick={again}>
                <Plus aria-hidden="true" />
                {row.rated ? 'New rival' : 'New game'}
              </button>
            )}
            <button type="button" className="deck-btn" onClick={() => setSheet('menu')}>
              <MoreIcon />
              More
            </button>
          </div>
        ) : row.draw_offer === them ? (
          <div className="deck" data-over="" role="group" aria-label={`${theirName} offers a draw`}>
            <Button kind="primary" disabled={busy} onClick={() => void answerDraw(true)}>
              Accept draw
            </Button>
            <Button disabled={busy} onClick={() => void answerDraw(false)}>
              Decline
            </Button>
          </div>
        ) : canClaim ? (
          <div className="deck" data-over="">
            <Button kind="primary" disabled={busy} onClick={() => void claimWin()}>
              {started ? 'Claim the win' : 'Cancel the game'}
            </Button>
            <Button onClick={() => setSheet('menu')}>More</Button>
          </div>
        ) : (
          <>
            <div className="deck">
              <button
                type="button"
                className="deck-btn"
                disabled={!started || busy || row.draw_offer === me}
                onClick={() => void offerDraw()}
              >
                <Handshake aria-hidden="true" />
                {row.draw_offer === me ? 'Offered' : 'Draw'}
              </button>
              <DeckConfirm
                icon={<Flag aria-hidden="true" />}
                label={started ? 'Resign' : 'Cancel'}
                ask={started ? 'Tap to resign' : 'Tap to cancel'}
                disabled={busy}
                onConfirm={() => void resignOnline()}
              />
              <button type="button" className="deck-btn" onClick={() => setSheet('say')}>
                <MessageCircle aria-hidden="true" />
                Say
              </button>
              <button type="button" className="deck-btn" onClick={() => setSheet('menu')}>
                <MoreIcon />
                More
              </button>
            </div>
            <TypeMove open={typing} disabled={!myTurn || !atLive} onMove={playTyped} />
          </>
        )}
      </div>
      <Sheet title={`Say to ${theirName}`} open={sheet === 'say'} onClose={() => setSheet(null)}>
        <div className="phrases">
          {Object.entries(MESSAGES).map(([key, text]) => (
            <Button
              key={key}
              onClick={() => {
                setSheet(null)
                void say(key)
              }}
            >
              {text}
            </Button>
          ))}
        </div>
      </Sheet>
      <OnlineMenu
        view={view}
        open={sheet === 'menu'}
        onClose={() => setSheet(null)}
        onFlip={() => setFlipped(!flipped)}
        onType={() => setTyping(true)}
        {...(rival ? { rival: rival.card.username } : {})}
      />
    </main>
  )
}

const lowTime = () => signal('low-time')

const playTyped = (text: string): string | null => {
  const { view } = useOnline.getState()
  if (!view) return null
  const result = readTypedMove(view.game, text)
  if (!result.ok) return result.message
  playOnline(result.move)
  return null
}

/** A deck button that asks for a second tap. */
const DeckConfirm = ({
  icon,
  label,
  ask,
  disabled,
  onConfirm,
}: {
  icon: ReactNode
  label: string
  ask: string
  disabled: boolean
  onConfirm: () => void
}) => {
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(() => setAsked(false), 3500)
    return () => clearTimeout(timer)
  }, [asked])
  return (
    <button
      type="button"
      className="deck-btn"
      data-asked={asked || undefined}
      disabled={disabled}
      onClick={() => {
        if (asked) onConfirm()
        setAsked(!asked)
      }}
      aria-live="polite"
    >
      {icon}
      {asked ? ask : label}
    </button>
  )
}

const OnlineMenu = ({
  view,
  open,
  onClose,
  onFlip,
  onType,
  rival,
}: {
  view: OnlineView
  open: boolean
  onClose: () => void
  onFlip: () => void
  onType: () => void
  rival?: string
}) => {
  const active = view.row.status === 'active'
  const act = (action: () => void) => () => {
    onClose()
    action()
  }
  return (
    <Sheet title="Game" open={open} onClose={onClose}>
      <div className="menu">
        <Button kind="quiet" onClick={act(onFlip)}>
          <FlipIcon />
          Flip the board
        </Button>
        {active && (
          <Button kind="quiet" onClick={act(onType)}>
            <Keyboard aria-hidden="true" />
            Type moves
          </Button>
        )}
        <hr />
        <Button
          kind="quiet"
          onClick={act(async () => showToast((await copyText(onlinePgn(view.row))) ? 'Game copied' : "Couldn't copy the game"))}
        >
          <Copy aria-hidden="true" />
          Copy game (PGN)
        </Button>
        <Button
          kind="quiet"
          onClick={act(async () => showToast((await copyText(view.game.fen)) ? 'Position copied' : "Couldn't copy the position"))}
        >
          <Copy aria-hidden="true" />
          Copy position (FEN)
        </Button>
        <Button
          kind="quiet"
          onClick={act(() =>
            downloadText(
              `${nameOf(view.row, 'w')} vs ${nameOf(view.row, 'b')}.pgn`.replace(/[/\\:*?"<>|]/g, '-'),
              onlinePgn(view.row),
              'application/x-chess-pgn',
            ),
          )}
        >
          <Download aria-hidden="true" />
          Save game to a file
        </Button>
        {!active && (
          <>
            <hr />
            {rival && (
              <Button kind="quiet" onClick={act(() => navigate(`/player/${rival}`))}>
                <UserRound aria-hidden="true" />
                See {rival}'s page
              </Button>
            )}
            <Button kind="quiet" onClick={act(() => navigate('/people', { replace: true }))}>
              <Plus aria-hidden="true" />
              New game
            </Button>
          </>
        )}
      </div>
    </Sheet>
  )
}
