import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { TIME_CONTROLS, parseControl } from '../core/index.ts'
import type { Color } from '../core/index.ts'
import { FriendsIcon } from '../menu/icons.tsx'
import { OnlineError, hasServer, play } from '../online/client.ts'
import { shareName } from '../online/identity.ts'
import { checkServer, useServer } from '../online/status.ts'
import { navigate } from '../router.tsx'
import { showToast } from '../state/announce.ts'
import { startGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import type { SideChoice } from '../state/settings.ts'
import { Box, Button, Choices, PageHead, Switch } from '../ui/controls.tsx'
import { NameField } from '../ui/NameField.tsx'
import { SIDE_LABELS } from '../ui/SideLabel.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'
import './people.css'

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
        <Box className="people-clock">
          <TimePicker value={control} onChange={setControl} />
        </Box>
        <div className="ways">
          <Way id="here" title="On this device" note="Two players take turns on the same screen." art="people">
            <Switch
              label="Turn the board after each move"
              checked={settings.turnBoard}
              onChange={(turnBoard) => settings.set({ turnBoard })}
            />
            <Button kind="primary" size="large" wide onClick={here}>
              Start game
            </Button>
          </Way>
          {hasServer ? (
            <>
              <Way
                id="friend"
                title="Invite a friend"
                art="friend"
                note={
                  down ? (
                    <strong className="way-down">The game server isn't answering. Games on this device work without it.</strong>
                  ) : (
                    'Send a link or show a code. They play as a guest, with no sign-up.'
                  )
                }
              >
                <Choices legend="Your side" options={SIDE_LABELS} value={side} onChange={setSide} minWidth={76} />
                {down ? (
                  <Button size="large" wide onClick={() => void checkServer()} aria-busy={checking}>
                    {checking ? 'Asking the server' : 'Try again'}
                  </Button>
                ) : (
                  <Button kind="primary" size="large" wide onClick={() => void invite()} aria-busy={busy}>
                    {busy ? 'Creating the link' : 'Create a link'}
                  </Button>
                )}
                <Button wide onClick={() => navigate('/friends')}>
                  <FriendsIcon size={22} />
                  Challenge a friend
                </Button>
              </Way>
              <Way
                id="match"
                title="Quick match"
                art="match"
                note={
                  down
                    ? 'This needs the game server too.'
                    : timed
                      ? 'Play someone close to your rating. The result counts toward it.'
                      : 'Pick a clock first. Rated games always have one.'
                }
              >
                <NameField />
                <Button kind="primary" size="large" wide disabled={!timed || down} onClick={match}>
                  Find an opponent
                </Button>
              </Way>
            </>
          ) : (
            <Way
              id="online"
              title="Online play isn't set up"
              art="friend"
              note="This copy of Boxwood has no server address. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY as the README explains, then build it again."
            />
          )}
        </div>
      </div>
    </main>
  )
}

const ART = { people: ['people'], friend: ['level-1', 'level-5'], match: ['level-6', 'level-8'] } as const

/** One way to play, with its own start button, so every way is one tap. */
const Way = ({
  id,
  title,
  note,
  art,
  children,
}: {
  id: string
  title: string
  note: ReactNode
  art: keyof typeof ART
  children?: ReactNode
}) => (
  <section className="way box" aria-labelledby={`way-${id}`}>
    <div className="way-art" data-art={art} aria-hidden="true">
      {ART[art].map((name) => (
        <img key={name} src={`/menu/${name}.webp`} alt="" draggable={false} />
      ))}
    </div>
    <div className="way-words">
      <h2 id={`way-${id}`}>{title}</h2>
      <p>{note}</p>
    </div>
    {children}
  </section>
)
