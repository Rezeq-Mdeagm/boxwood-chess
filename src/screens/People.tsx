import { useState } from 'react'
import { TIME_CONTROLS, parseControl } from '../core/index.ts'
import { navigate } from '../router.tsx'
import { startGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import { Button, PageHead, Switch } from '../ui/controls.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'

export const People = () => {
  const settings = useSettings()
  const [control, setControl] = useState(
    TIME_CONTROLS.some((entry) => entry.id === settings.control) || parseControl(settings.control) ? settings.control : 'untimed',
  )
  const start = () => {
    settings.set({ control })
    startGame({ mode: 'local', players: { w: 'White', b: 'Black' }, control: parseControl(control) })
    navigate('/game')
  }
  return (
    <main className="page" data-narrow="">
      <PageHead title="Play on this device" back="/" />
      <div className="stack" data-gap="large">
        <p className="muted">Two players take turns on the same screen.</p>
        <TimePicker value={control} onChange={setControl} />
        <Switch
          label="Turn the board after each move"
          note="Each player sees the board from their own side"
          checked={settings.turnBoard}
          onChange={(turnBoard) => settings.set({ turnBoard })}
        />
        <Button kind="primary" size="large" wide onClick={start}>
          Start game
        </Button>
      </div>
    </main>
  )
}
