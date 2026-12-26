import { useDeferredValue, useMemo } from 'react'
import { MoveMark } from '../board/MoveMark.tsx'
import type { Badge, Shape } from '../board/types.ts'
import { colorName, isSlip, parseUci } from '../core/index.ts'
import type { Square } from '../core/index.ts'
import { coachNotes, findDanger, replyTo, useCoach } from '../engine/coach.ts'
import { findEnding } from '../learn/endings.ts'
import { VERDICTS, describeOther, describePlayed } from '../review/words.ts'
import type { LiveGame } from '../state/game-store.ts'
import './coach-note.css'

const NO_SHAPES: readonly Shape[] = []

/** What the coach adds to the board: a mark on your last move, and arrows for what goes wrong. */
export const useCoachView = (live: LiveGame, ply: number, atLive: boolean): { badge: Badge | null; shapes: readonly Shape[] } => {
  const { asking, shown } = useCoach()
  const { game, coach } = live
  // Your own last move carries the mark, also after the computer has answered.
  const mine = game.moves[ply - 1]?.color === live.human ? ply : ply - 1
  const label = coach?.[mine - 1] ?? null
  const square = game.moves[mine - 1]?.to
  const badge = useMemo<Badge | null>(() => (label && square ? { square, kind: label } : null), [label, square])
  const fen = game.fenAt(ply)
  const shapes = useMemo<readonly Shape[]>(() => {
    if (!coach || !atLive || live.outcome) return NO_SHAPES
    if (asking === ply) {
      const reply = replyTo(live, ply)
      const better = shown ? parseUci(coachNotes(live, ply - 1)?.best ?? '') : null
      return [
        ...(reply ? [{ from: reply.from, to: reply.to, tone: 'bad' as const }] : []),
        ...(better ? [{ from: better.from, to: better.to, tone: 'good' as const }] : []),
      ]
    }
    if (game.turn !== live.human) return NO_SHAPES
    const danger = findDanger(game)
    return danger ? [{ from: danger.from ?? danger.square, to: danger.square, tone: 'bad' }] : NO_SHAPES
    // The game object is reused, so its position is what tells us to look again.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, atLive, asking, shown, live.outcome, Boolean(coach)])
  return { badge, shapes }
}

const Move = ({ live, ply }: { live: LiveGame; ply: number }) => {
  const label = live.coach?.[ply - 1] ?? null
  const slip = isSlip(label)
  const text = useMemo(() => describePlayed(live.game, ply), [live.game, ply])
  const better = slip ? describeOther(live.game, ply - 1, coachNotes(live, ply - 1)?.best ?? null, 0) : null
  const move = live.game.moves[ply - 1]
  if (!move) return null
  return (
    <p>
      {label && <MoveMark kind={label} />}
      <strong>
        {move.color === live.human ? '' : `${colorName(move.color)} plays `}
        {move.san}
        {label ? ` ${VERDICTS[label]}` : ''}.
      </strong>{' '}
      {better ? (
        <>
          <strong>{better.san}</strong> was better.
        </>
      ) : (
        text
      )}
    </p>
  )
}

/** What the coach has to say about the position on the board. */
export const CoachNote = ({ live, ply, atLive, hint }: { live: LiveGame; ply: number; atLive: boolean; hint: { from: Square; to: Square } | null }) => {
  const { asking, shown } = useCoach()
  // The board moves first. The words follow a moment later.
  const at = useDeferredValue(ply)
  const { game } = live
  const mine = game.moves[at - 1]?.color === live.human
  const myTurn = atLive && !live.outcome && game.turn === live.human
  const danger = useMemo(
    () => (myTurn ? findDanger(game) : null),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [game, at, myTurn],
  )
  const ending = live.ending ? findEnding(live.ending) : null
  let words
  if (at !== ply && at > game.ply) words = null
  else if (asking === at && atLive) {
    const label = live.coach?.[at - 1]
    const answer = describeOther(game, at, coachNotes(live, at)?.best ?? null)
    const better = shown ? describeOther(game, at - 1, coachNotes(live, at - 1)?.best ?? null, 1) : null
    words = (
      <>
        <h2>
          {label && <MoveMark kind={label} />}
          {game.moves[at - 1]?.san} {label ? VERDICTS[label] : ''}
        </h2>
        {better ? (
          <p>
            <strong>{better.san}</strong> was better. {better.text}
          </p>
        ) : (
          answer && (
            <p>
              It allows <strong>{answer.san}</strong>. {answer.text}
            </p>
          )
        )}
      </>
    )
  } else if (hint && myTurn) {
    const idea = describeOther(game, at, `${hint.from}${hint.to}`)
    words = (
      <p>
        Try <strong>{idea?.san ?? `${hint.from} to ${hint.to}`}</strong>. {idea?.text}
      </p>
    )
  } else if (ending && !game.moves.some((move) => move.color === live.human)) {
    words = (
      <p>
        <strong>{ending.goal === 'win' ? 'Win this.' : 'Hold the draw.'}</strong> {ending.plan}
      </p>
    )
  } else if (!at) {
    words = (
      <p>
        {live.human === 'w'
          ? 'You begin. A pawn move to the center, such as e4 or d4, is a good start.'
          : 'White begins. After your moves I tell you how good they were.'}
      </p>
    )
  } else {
    const theirs = describePlayed(game, at)
    words = (
      <>
        {!mine && at > 1 && <Move live={live} ply={at - 1} />}
        <Move live={live} ply={at} />
        {danger && !(danger.san && theirs.includes('threatens checkmate')) && (
          <p className="coach-warning">
            <strong>Careful.</strong> {danger.text}
          </p>
        )}
      </>
    )
  }
  return (
    <section className="coach" aria-label="Coach" aria-live="polite">
      <img src="/menu/king-w.webp" width={64} height={64} alt="" draggable={false} />
      <div className="coach-words">{words}</div>
    </section>
  )
}
