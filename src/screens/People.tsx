import { useEffect, useState } from 'react'
import { TIME_CONTROLS, parseControl } from '../core/index.ts'
import type { Color } from '../core/index.ts'
import { OnlineError, hasServer, play } from '../online/client.ts'
import { shareName } from '../online/identity.ts'
import { checkServer, useServer } from '../online/status.ts'
import { navigate } from '../router.tsx'
import { showToast } from '../state/announce.ts'
import { startGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import type { SideChoice } from '../state/settings.ts'
import { Button, Choices, PageHead, Switch } from '../ui/controls.tsx'
import { NameField } from '../ui/NameField.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'
import './people.css'

const SIDES: readonly { value: SideChoice; label: string }[] = [
  { value: 'random', label: 'Random' },
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
]

const COLOR: Record<SideChoice, Color | 'random'> = { white: 'w', black: 'b', random: 'random' }

export const People = () => {
  const settings = useSettings()
  const [control, setControl] = useState(
    TIME_CONTROLS.some((entry) => entry.id === settings.control) || parseControl(settings.control) ? settings.control : 'untimed',
  )
  const [side, setSide] = useState<SideChoice>('random')
  const [busy, setBusy] = useState(false)
  const down = useServer((state) => state.state === 'down')
  const checking = useServer((state) => state.checking)
  const timed = parseControl(control)
  useEffect(() => void checkServer(), [])

  const invite = async () => {
    if (busy) return
    setBusy(true)
    settings.set({ control })
    try {
      await shareName()
      const { game } = await play('create', { control, color: COLOR[side] })
      navigate(`/play/${game.code}`)
    } catch (error) {
      showToast(error instanceof OnlineError ? error.message : "Can't reach the server. Check your connection.")
      setBusy(false)
    }
  }
  const match = () => {
    settings.set({ control })
    navigate(`/match?clock=${encodeURIComponent(control)}`)
  }
  const here = () => {
    settings.set({ control })
    startGame({ mode: 'local', players: { w: 'White', b: 'Black' }, control: timed })
    navigate('/game')
  }

  return (
    <main className="page">
      <PageHead title="Play people" back="/" />
      <div className="people">
        <TimePicker value={control} onChange={setControl} />
        <div className="ways">
          {hasServer ? (
            <>
              <section className="way" aria-labelledby="way-friend">
                <div>
                  <h2 id="way-friend">Invite a friend</h2>
                  {down ? (
                    <p className="way-down">The game server isn't answering. Games on this device work without it.</p>
                  ) : (
                    <p className="muted">Send a link or show a code. They play as a guest, with no sign-up.</p>
                  )}
                </div>
                <Choices legend="Your side" options={SIDES} value={side} onChange={setSide} minWidth={76} />
                {down ? (
                  <Button size="large" wide onClick={() => void checkServer()} aria-busy={checking}>
                    {checking ? 'Asking the server' : 'Try again'}
                  </Button>
                ) : (
                  <Button kind="primary" size="large" wide onClick={() => void invite()} aria-busy={busy}>
                    {busy ? 'Creating the link' : 'Create a link'}
                  </Button>
                )}
              </section>
              <section className="way" aria-labelledby="way-match">
                <div>
                  <h2 id="way-match">Quick match</h2>
                  <p className="muted">
                    {down
                      ? 'This needs the game server too.'
                      : timed
                        ? 'Play someone close to your rating. The result counts toward it.'
                        : 'Pick a clock above first. Rated games always have one.'}
                  </p>
                </div>
                <NameField />
                <Button kind="primary" size="large" wide disabled={!timed || down} onClick={match}>
                  Find an opponent
                </Button>
              </section>
            </>
          ) : (
            <section className="way" aria-labelledby="way-online">
              <div>
                <h2 id="way-online">Online play isn't set up</h2>
                <p className="muted">
                  This copy of Boxwood has no server address. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY as the README
                  explains, then build it again.
                </p>
              </div>
            </section>
          )}
          <section className="way" aria-labelledby="way-here">
            <div>
              <h2 id="way-here">On this device</h2>
              <p className="muted">Two players take turns on the same screen.</p>
            </div>
            <Switch
              label="Turn the board after each move"
              checked={settings.turnBoard}
              onChange={(turnBoard) => settings.set({ turnBoard })}
            />
            <Button kind="primary" size="large" wide onClick={here}>
              Start game
            </Button>
          </section>
        </div>
      </div>
    </main>
  )
}
