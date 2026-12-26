import { useEffect, useRef, useState } from 'react'
import { controlLabel, parseControl } from '../core/index.ts'
import type { GameRow } from '../core/index.ts'
import { warmUpEngine } from '../engine/engine.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { OnlineError, hasServer, leaveQueue, play } from '../online/client.ts'
import { loadIdentity, shareName, useIdentity } from '../online/identity.ts'
import { goBack, navigate, useQuery } from '../router.tsx'
import { announce } from '../state/announce.ts'
import { useSettings } from '../state/settings.ts'
import { Box, Button, PageHead } from '../ui/controls.tsx'
import { minutes, useNow } from '../ui/use-now.ts'
import { Versus } from '../ui/Versus.tsx'
import { pickSide } from './Computer.tsx'
import './people.css'

const ASK_MS = 2000
/** After this long, a game against the computer is offered. */
const PATIENCE = 30

type MatchAnswer = { waiting: true; reach: number; since: number } | { game: GameRow }

export const Match = () => {
  const query = useQuery()
  const control = parseControl(new URLSearchParams(query).get('clock') ?? '')
  useEffect(() => {
    if (!control || !hasServer) navigate('/people', { replace: true })
  }, [control])
  return control && hasServer ? <Searching key={controlLabel(control)} clock={controlLabel(control)} /> : null
}

const Searching = ({ clock }: { clock: string }) => {
  const me = useIdentity((state) => state.me)
  const [reach, setReach] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [started] = useState(Date.now)
  const now = useNow(true)
  const seconds = Math.floor((now - started) / 1000)
  const found = useRef(false)

  useEffect(() => {
    let stopped = false
    let timer = 0
    const ask = async () => {
      try {
        const answer = await play<MatchAnswer>('match', { control: clock })
        if ('game' in answer) {
          if (stopped) return
          found.current = true
          navigate(`/play/${answer.game.code}`, { replace: true })
          return
        }
        if (!stopped) {
          setReach(answer.reach)
          setProblem(null)
        }
      } catch (error) {
        if (!stopped) setProblem(error instanceof OnlineError ? error.message : 'Something went wrong. Trying again.')
      }
      if (!stopped) timer = window.setTimeout(ask, ASK_MS)
    }
    const begin = async () => {
      await loadIdentity()
        .then(shareName)
        .catch(() => {})
      if (!stopped) void ask()
    }
    const leave = () => {
      if (!found.current) void leaveQueue()
    }
    void begin()
    window.addEventListener('pagehide', leave)
    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [clock])

  const offerComputer = seconds >= PATIENCE
  useEffect(() => {
    if (!offerComputer) return
    warmUpEngine()
    announce('Nobody yet. You can play the computer instead.')
  }, [offerComputer])

  const playComputer = () => {
    const settings = useSettings.getState()
    startComputerGame({ level: settings.level, human: pickSide('random'), control: parseControl(clock) })
    navigate('/game', { replace: true })
  }

  return (
    <main className="page" data-narrow="">
      <PageHead title="Quick match" back="/people" />
      <Box className="meet">
        <div>
          <h2>Looking for an opponent</h2>
          <p className="muted">
            {clock} game{me ? `. Your rating is ${me.rating}.` : '.'}
          </p>
        </div>
        <Versus mine="w" theirs={null} />
        <p className="wait-clock" role="timer" aria-label={`Waiting for ${seconds} seconds`}>
          {minutes(seconds)}
        </p>
        <p aria-live="polite">
          {problem ??
            (reach && me
              ? `Matching ratings from ${Math.max(100, me.rating - reach)} to ${me.rating + reach}. The range widens as you wait.`
              : 'Joining the queue.')}
        </p>
        {offerComputer && (
          <div className="stack">
            <p>
              <strong>Nobody yet.</strong> The computer is free, with the same clock. You'd leave the queue.
            </p>
            <Button kind="primary" size="large" wide onClick={playComputer}>
              Play the computer
            </Button>
          </div>
        )}
        <Button size="large" wide onClick={() => goBack('/people')}>
          Stop looking
        </Button>
      </Box>
    </main>
  )
}
