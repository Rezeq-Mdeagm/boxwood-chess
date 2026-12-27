import { useEffect, useState } from 'react'
import { parseControl } from '../core/index.ts'
import type { Color } from '../core/index.ts'
import { useSettings } from '../state/settings.ts'
import type { SideChoice } from '../state/settings.ts'
import { Button, Choices, Sheet, Switch } from '../ui/controls.tsx'
import { SIDE_LABELS } from '../ui/SideLabel.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'
import { cancelChallenge, sendChallenge } from './api.ts'
import type { Card, Challenge } from './api.ts'
import { PlayerPicture } from './PlayerPicture.tsx'
import { doSocial, isTimed, useSocial, waitFor } from './social-store.ts'
import { challengeWords, hereWords } from './words.ts'
import './social.css'

const COLOR: Record<SideChoice, Color | 'random'> = { white: 'w', black: 'b', random: 'random' }

/** Setting up a game with a friend, and waiting for the answer. */
export const ChallengeSheet = ({ who, onClose }: { who: Card | null; onClose: () => void }) => (
  <Sheet title={who ? `Challenge ${who.username}` : ''} open={who !== null} onClose={onClose}>
    {who && <Steps key={who.username} who={who} onClose={onClose} />}
  </Sheet>
)

const Steps = ({ who, onClose }: { who: Card; onClose: () => void }) => {
  const open = useSocial((state) => state.data?.challenges.find((challenge) => challenge.mine && challenge.who.username === who.username) ?? null)
  const [sent, setSent] = useState<string | null>(null)
  // Remembers the last one, to tell an answer from a challenge that hasn't arrived in the list yet.
  const [seen, setSeen] = useState<Challenge | null>(open)
  if (open && open !== seen) setSeen(open)
  useEffect(() => () => waitFor(null), [])
  const waiting = open ?? (sent && seen?.id !== sent ? 'sending' : null)
  if (waiting) return <Waiting who={who} challenge={open} onClose={onClose} />
  return <Choose who={who} refused={seen !== null} onSent={setSent} />
}

const Choose = ({ who, refused, onSent }: { who: Card; refused: boolean; onSent: (id: string) => void }) => {
  const settings = useSettings()
  const now = useSocial((state) => state.data?.now ?? 0)
  const here = Boolean(who.online)
  // Someone who isn't here can't start a clock, so those games begin without one.
  const [control, setControl] = useState(here ? (parseControl(settings.control) ? settings.control : '10+0') : 'untimed')
  const [side, setSide] = useState<SideChoice>('random')
  const [rated, setRated] = useState(false)
  const [busy, setBusy] = useState(false)
  const clock = parseControl(control)
  const send = async () => {
    setBusy(true)
    settings.set({ control })
    await doSocial(async () => {
      const { id } = await sendChallenge(who.username, { initial_ms: clock?.initial ?? null, increment_ms: clock?.increment ?? null }, COLOR[side], Boolean(clock) && rated)
      waitFor(id)
      onSent(id)
    })
    setBusy(false)
  }
  return (
    <div className="stack" data-gap="large">
      <div className="challenge-who">
        <PlayerPicture card={who} size={64} />
        <p role="status">{refused ? <strong>{who.username} can't play that right now. You could offer something else.</strong> : (hereWords(who, now) ?? 'Pick a clock and a side.')}</p>
      </div>
      <TimePicker value={control} onChange={setControl} />
      <Choices legend="Your side" options={SIDE_LABELS} value={side} onChange={setSide} minWidth={76} />
      {clock ? <Switch label="Rated" note="The result counts toward both ratings." checked={rated} onChange={setRated} /> : <p className="muted small">Without a clock you each play when you have time. The game stays under Friends.</p>}
      {clock && !here && <p className="small">A clock needs both of you here, and {who.username} doesn't seem to be. Without a clock, the challenge can wait for three days.</p>}
      <Button kind="primary" size="large" wide disabled={busy} onClick={() => void send()}>
        {busy ? 'Sending' : 'Send the challenge'}
      </Button>
    </div>
  )
}

const Waiting = ({ who, challenge, onClose }: { who: Card; challenge: Challenge | null; onClose: () => void }) => {
  const me = useSocial((state) => state.data?.me)
  const id = challenge?.id ?? null
  useEffect(() => {
    if (id) waitFor(id)
  }, [id])
  const timed = !challenge || isTimed(challenge)
  return (
    <div className="stack" data-gap="large">
      <div className="facing" aria-hidden="true">
        {me && <PlayerPicture card={me} size={92} dot={false} />}
        <b>vs</b>
        <span data-waiting="">
          <PlayerPicture card={who} size={92} dot={false} />
        </span>
      </div>
      <div role="status">
        <p>
          <strong>{challenge?.game ? 'The game begins' : `Waiting for ${who.username}`}</strong>
        </p>
        {challenge && <p>{challengeWords(challenge)}</p>}
      </div>
      <p className="muted">
        {timed
          ? 'The challenge stays open for 15 minutes. Keep Boxwood open, and the game starts as soon as it is accepted.'
          : `${who.username} has three days to answer. You don't have to wait here. The game will be under Friends.`}
      </p>
      <Button wide size="large" onClick={onClose}>
        {timed ? 'Do something else meanwhile' : 'Done'}
      </Button>
      <Button kind="quiet" wide disabled={!id} onClick={() => id && void doSocial(() => cancelChallenge(id), 'Challenge taken back').then(onClose)}>
        Take it back
      </Button>
    </div>
  )
}
