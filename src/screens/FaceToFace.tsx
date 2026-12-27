import { useState } from 'react'
import { parseControl } from '../core/index.ts'
import { navigate } from '../router.tsx'
import { startGame } from '../state/game-store.ts'
import { useSettings } from '../state/settings.ts'
import { Box, Button, PageHead } from '../ui/controls.tsx'
import { Seats } from '../ui/Seats.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'
import './computer.css'

/** Two players at one device. */
export const FaceToFace = () => {
  const settings = useSettings()
  const [control, setControl] = useState(parseControl(settings.control) ? settings.control : 'untimed')
  const start = () => {
    settings.set({ control })
    startGame({ mode: 'local', players: { w: 'White', b: 'Black' }, control: parseControl(control) })
    navigate('/game')
  }
  return (
    <main className="page">
      <PageHead title="Face to face" />
      <div className="duel">
        <Box className="arena">
          <div className="stage" data-scene="pair">
            <img className="stage-figure" data-from="below" src="/menu/facing-large.webp" width={660} height={578} alt="" draggable={false} />
          </div>
          <div className="stage-plate screws">
            <strong>Two players</strong>
            <span>one device</span>
          </div>
          <div className="stage-words">
            <p>No internet needed. Your games are saved under Profile.</p>
          </div>
        </Box>
        <Box className="duel-terms stack" data-gap="large">
          <Seats />
          <TimePicker value={control} onChange={setControl} />
        </Box>
        <div className="setup-go">
          <Button kind="primary" size="large" wide onClick={start}>
            Start game
          </Button>
        </div>
      </div>
    </main>
  )
}
