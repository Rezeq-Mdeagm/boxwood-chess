import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { PlayBoard } from '../board/PlayBoard.tsx'
import type { Badge, Shape } from '../board/types.ts'
import { Game, colorName, findOpening, opposite } from '../core/index.ts'
import type { MoveInput, PlayedMove } from '../core/index.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { Stars } from '../learn/Stars.tsx'
import { finishLine, starsFor, useLearn } from '../learn/learn-store.ts'
import { findStudy } from '../learn/openings.ts'
import type { OpeningLine, OpeningStudy } from '../learn/openings.ts'
import { BackIcon, HintIcon, UndoIcon } from '../menu/icons.tsx'
import { findCategory } from '../puzzles/categories.ts'
import { describePlayed } from '../review/words.ts'
import { goBack, navigate, usePath } from '../router.tsx'
import { moveFeedback, signal } from '../sound/play.ts'
import { announce } from '../state/announce.ts'
import { useSettings } from '../state/settings.ts'
import { useTheme } from '../state/theme-store.ts'
import { BoardTools } from '../ui/BoardTools.tsx'
import { Box, Button, IconButton, PageHead } from '../ui/controls.tsx'
import { FitTitle } from '../ui/FitTitle.tsx'
import { MoveList } from '../ui/MoveList.tsx'
import { StillBoard } from '../ui/StillBoard.tsx'
import { useBook } from '../ui/use-opening.ts'
import './game.css'
import './puzzles.css'
import './learn.css'

const played = (line: string, until = Infinity): Game => {
  const game = new Game()
  for (const san of line.split(' ').slice(0, until)) game.play(san)
  return game
}

/** "Italian Game: Two Knights Defense" is just "Two Knights Defense" on the page of the Italian Game. */
const shortName = (name: string, study: OpeningStudy): string =>
  name === study.name ? 'Main line' : name.startsWith(`${study.name}: `) ? name.slice(study.name.length + 2) : name.startsWith(study.name) ? name.slice(study.name.length).trim() : name

/** The puzzles that come from games with this opening: "ruy-lopez" here is "ruyLopez" there. Not every opening has them. */
const puzzlesOf = ({ id }: OpeningStudy) => findCategory(id === 'declined' ? 'queensGambit' : id.replace(/-(\w)/g, (_dash, letter: string) => letter.toUpperCase()))

/** The names of all lines of an opening, once the list is there. */
const useNames = (study: OpeningStudy): Record<string, string> => {
  const book = useBook()
  return useMemo(() => {
    if (!book) return {}
    const names = study.lines.map((line) => [line.id, shortName(findOpening(book, played(line.moves))?.name ?? '', study)] as const)
    // Two lines can end in positions with the same name. The moves tell them apart.
    return Object.fromEntries(
      names.map(([id, name], index) => {
        const twin = names.some(([, other], at) => at !== index && other === name)
        const last = (study.lines[index]?.moves ?? '').split(' ').slice(-1)[0]
        return [id, twin ? `${name}, ${last}` : name]
      }),
    )
  }, [book, study])
}

export const OpeningScreen = () => {
  const [, , , id = '', lineId = ''] = usePath().split('/')
  const study = findStudy(id)
  const line = study?.lines.find((entry) => entry.id === lineId)
  if (!study) {
    return (
      <main className="page" data-narrow="">
        <PageHead title="Opening" back="/learn/openings" />
        <Box className="stack">
          <p>There is no opening here.</p>
          <Button onClick={() => navigate('/learn/openings', { replace: true })}>See all openings</Button>
        </Box>
      </main>
    )
  }
  return line ? <Trainer key={`${id}/${lineId}`} study={study} line={line} /> : <Overview study={study} />
}

const Overview = ({ study }: { study: OpeningStudy }) => {
  const names = useNames(study)
  const stars = useLearn((state) => state.lines)
  const next = study.lines.find((line) => !stars[`${study.id}/${line.id}`]) ?? study.lines.find((line) => (stars[`${study.id}/${line.id}`] ?? 0) < 3) ?? study.lines[0]
  const fen = useMemo(() => played(study.lines[0]?.moves ?? '', study.show).fen, [study])
  const puzzles = puzzlesOf(study)
  return (
    <main className="page" data-narrow="">
      <PageHead title={study.name} back="/learn/openings" />
      <Box className="opening-top">
        <span className="today-board">
          <StillBoard fen={fen} orientation={study.side} />
        </span>
        <div className="opening-idea">
          <p>{study.idea}</p>
          <p className="muted small">You play {colorName(study.side)}.</p>
        </div>
        {next && (
          <Button kind="primary" size="large" wide onClick={() => navigate(`/learn/opening/${study.id}/${next.id}`)}>
            {stars[`${study.id}/${next.id}`] ? 'Practice' : 'Learn the next line'}
          </Button>
        )}
      </Box>
      <Box>
        <h2>Lines</h2>
        <ul className="line-list">
          {study.lines.map((line) => (
            <li key={line.id}>
              <button type="button" className="line-row" onClick={() => navigate(`/learn/opening/${study.id}/${line.id}`)}>
                <span>
                  <strong>{names[line.id] ?? line.moves.split(' ').slice(-3).join(' ')}</strong>
                  <small className="muted">{Math.ceil(line.moves.split(' ').length / 2)} moves</small>
                </span>
                <Stars value={stars[`${study.id}/${line.id}`] ?? 0} />
              </button>
            </li>
          ))}
        </ul>
      </Box>
      {puzzles && (
        <Box className="stack">
          <h2>Puzzles from this opening</h2>
          <p>They come from real games that began like this. You see what goes wrong most often, and how to use it.</p>
          <Button wide onClick={() => navigate(`/puzzles/theme/${puzzles.id}`)}>
            Solve puzzles
          </Button>
        </Box>
      )}
    </main>
  )
}

/** The other side answers after a moment, so its moves are easy to follow. */
const REPLY = 620

const Trainer = ({ study, line }: { study: OpeningStudy; line: OpeningLine }) => {
  const theme = useTheme((state) => state.theme)
  const names = useNames(study)
  const known = useLearn((state) => state.lines[`${study.id}/${line.id}`] ?? 0)
  const all = useMemo(() => played(line.moves), [line])
  // The first time every move is shown. After that it goes from memory.
  const [guided, setGuided] = useState(known === 0)
  const [ply, setPly] = useState(0)
  const [look, setLook] = useState<number | null>(null)
  const [wrong, setWrong] = useState<PlayedMove | null>(null)
  const [helped, setHelped] = useState(false)
  const [stars, setStars] = useState<number | null>(null)
  const slips = useRef(0)
  const over = ply >= all.ply
  const expected = all.moves[ply] ?? null
  const myTurn = !over && expected?.color === study.side

  const restart = (withHelp: boolean) => {
    slips.current = 0
    setGuided(withHelp)
    setPly(0)
    setLook(null)
    setWrong(null)
    setHelped(false)
    setStars(null)
  }

  const step = useCallback(() => {
    const move = all.moves[ply]
    if (!move) return
    moveFeedback(move)
    setHelped(false)
    setLook(null)
    setPly(ply + 1)
  }, [all, ply])

  useEffect(() => {
    if (over || myTurn) return
    const timer = window.setTimeout(step, REPLY)
    return () => window.clearTimeout(timer)
  }, [over, myTurn, step])

  useEffect(() => {
    if (!over || stars !== null) return
    window.setTimeout(() => signal(guided ? 'right' : 'medal'), 350)
    if (guided) {
      setStars(0)
      return
    }
    const earned = starsFor(slips.current)
    finishLine(study.id, line.id, earned)
    setStars(earned)
    announce(`Line done. ${earned} of 3 stars`)
  }, [over, stars, guided, study, line])

  useEffect(() => {
    if (!wrong) return
    const timer = window.setTimeout(() => setWrong(null), 850)
    return () => window.clearTimeout(timer)
  }, [wrong])

  const onMove = (input: MoveInput) => {
    if (!expected || !myTurn || wrong) return
    const move = all.branch(ply).play(input)
    if (!move) return
    if (move.uci === expected.uci) {
      step()
      return
    }
    slips.current += 1
    signal('wrong')
    announce(`Not in this line. The move is ${expected.san}`)
    setWrong(move)
    setHelped(true)
  }

  const shown = look ?? ply
  const atLive = look === null
  const showMove = myTurn && atLive && !wrong && (guided || helped)
  const shapes = useMemo<readonly Shape[]>(() => (showMove && expected ? [{ from: expected.from, to: expected.to, tone: 'good' }] : []), [showMove, expected])
  const badge: Badge | null = wrong ? { square: wrong.to, kind: 'wrong' } : null
  const fen = wrong ? wrong.fenAfter : all.fenAt(shown)
  const last = wrong ?? all.moves[shown - 1] ?? null
  const destinations = useMemo(() => all.branch(ply).destinations(), [all, ply])
  const lineIndex = study.lines.indexOf(line)
  const following = study.lines[lineIndex + 1]

  // The board goes first. The words follow a moment later.
  const at = useDeferredValue(shown)
  const what = useMemo(() => (at ? describePlayed(all, at) : ''), [all, at])
  const why = useMemo(() => (expected && guided ? describePlayed(all, ply + 1) : ''), [all, ply, guided, expected])
  const before = all.moves[at - 1]

  return (
    <main className="game puzzle opening" data-ply={ply} data-guided={guided || undefined}>
      <header className="game-head">
        <IconButton label="Back" onClick={() => goBack(`/learn/opening/${study.id}`)}>
          <BackIcon />
        </IconButton>
        <FitTitle title={names[line.id] ?? study.name} note={`${study.name}, ${guided ? 'with help' : 'from memory'}`} />
        <BoardTools />
      </header>
      <div className="game-top puzzle-top">
        <span className="player-side" data-color={study.side} aria-hidden="true" />
        <strong>You play {colorName(study.side)}</strong>
        <span className="puzzle-corner muted">
          {Math.min(ply, all.ply)} of {all.ply}
        </span>
      </div>
      <div className="game-board">
        <PlayBoard
          fen={fen}
          orientation={study.side}
          {...(myTurn && atLive && !wrong ? { destinations } : {})}
          movable={myTurn && atLive && !wrong ? 'turn' : null}
          lastMove={last ? { from: last.from, to: last.to } : null}
          check={null}
          shapes={shapes}
          badge={badge}
          coordinates={theme.coordinates}
          frame={theme.frame}
          onMove={onMove}
          label={`Opening: ${study.name}`}
        />
      </div>
      <div className="puzzle-note" aria-live="polite">
        {over && atLive ? (
          guided ? (
            <>
              <h2>Now you know the moves</h2>
              <p>Play them again without help.</p>
            </>
          ) : (
            <>
              <div className="lesson-end">
                <h2>{stars === 3 ? 'By heart' : 'Line done'}</h2>
                <Stars value={stars ?? 0} size="large" />
              </div>
              <p>From here on you are on your own. Play on, and see what you make of it.</p>
            </>
          )
        ) : (
          <>
            {before && (
              <p>
                <strong>
                  {colorName(before.color)} played {before.san}.
                </strong>{' '}
                {what}
              </p>
            )}
            {atLive && myTurn && (
              <p className="puzzle-prompt" data-tone={wrong || helped ? 'bad' : undefined}>
                {guided || helped ? (
                  <>
                    {helped && !guided ? 'In this line you play ' : 'Now play '}
                    <strong>{expected?.san}</strong>. {why}
                  </>
                ) : (
                  'Your move. What comes next?'
                )}
              </p>
            )}
            {!ply && !myTurn && <p>{opposite(study.side) === 'w' ? 'White begins.' : ''}</p>}
          </>
        )}
      </div>
      <div className="game-moves">
        <MoveList moves={all.moves.slice(0, ply)} current={shown} live={atLive} onView={(to) => setLook(to === null || to >= ply ? null : to)} liveLabel="Back to the line" />
      </div>
      <div className="game-deck">
        {over ? (
          <div className="deck" data-over="">
            {guided ? (
              <Button kind="primary" onClick={() => restart(false)}>
                From memory
              </Button>
            ) : (
              <Button
                kind="primary"
                onClick={() => {
                  startComputerGame({ level: useSettings.getState().level, human: study.side, control: null, game: all.branch(), coach: useSettings.getState().coach })
                  navigate('/game')
                }}
              >
                Play on
              </Button>
            )}
            {!guided && following && <Button onClick={() => navigate(`/learn/opening/${study.id}/${following.id}`, { replace: true })}>Next line</Button>}
            <button type="button" className="deck-btn" onClick={() => restart(guided)}>
              <UndoIcon />
              Again
            </button>
          </div>
        ) : (
          <div className="deck">
            <button type="button" className="deck-btn" disabled={!ply} onClick={() => restart(guided)}>
              <UndoIcon />
              Start over
            </button>
            <button
              type="button"
              className="deck-btn"
              disabled={guided || helped || !myTurn}
              onClick={() => {
                slips.current += 1
                setHelped(true)
              }}
            >
              <HintIcon />
              Show me
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
