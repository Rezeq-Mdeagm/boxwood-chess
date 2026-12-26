import { useEffect, useState } from 'react'
import type { Color } from '../core/index.ts'
import { parseControl } from '../core/index.ts'
import { warmUpEngine } from '../engine/engine.ts'
import { LEVELS, findLevel } from '../engine/levels.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { navigate } from '../router.tsx'
import { useSettings } from '../state/settings.ts'
import type { Pace, SideChoice } from '../state/settings.ts'
import { useStats } from '../state/stats.ts'
import { Button, Choices, PageHead, Switch } from '../ui/controls.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'
import './computer.css'

const SIDES: readonly { value: SideChoice; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
  { value: 'random', label: 'Random' },
]

const PACES: readonly { value: Pace; label: string }[] = [
  { value: 'natural', label: 'Natural' },
  { value: 'instant', label: 'Instant' },
]

export const pickSide = (side: SideChoice): Color =>
  side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side === 'white' ? 'w' : 'b'

export const Computer = () => {
  const settings = useSettings()
  const records = useStats((state) => state.levels)
  const [control, setControl] = useState(settings.control)
  const level = findLevel(settings.level)
  useEffect(warmUpEngine, [])

  const start = () => {
    settings.set({ control })
    startComputerGame({ level: settings.level, human: pickSide(settings.side), control: parseControl(control) })
    navigate('/game')
  }

  return (
    <main className="page" data-narrow="">
      <PageHead title="Play the computer" />
      <div className="stack" data-gap="large">
        <fieldset className="field">
          <legend>Level</legend>
          <div className="levels">
            {LEVELS.map((entry) => {
              const wins = records[entry.id]?.win ?? 0
              return (
                <label className="choice level" key={entry.id}>
                  <input
                    type="radio"
                    name="level"
                    checked={entry.id === settings.level}
                    onChange={() => settings.set({ level: entry.id })}
                  />
                  <b aria-hidden="true">{entry.id}</b>
                  <span>
                    <span className="visually-hidden">Level {entry.id}, </span>
                    {entry.name}
                    {wins > 0 && (
                      <small>
                        {wins} {wins === 1 ? 'win' : 'wins'}
                      </small>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="level-blurb" aria-live="polite">
            {level.blurb}
          </p>
        </fieldset>
        <Choices legend="Your side" options={SIDES} value={settings.side} onChange={(side) => settings.set({ side })} />
        <TimePicker value={control} onChange={setControl} />
        <div>
          <Choices legend="Pace" options={PACES} value={settings.pace} onChange={(pace) => settings.set({ pace })} />
          <p className="muted small level-pace">
            {settings.pace === 'natural'
              ? 'The computer waits about half a second, so its moves are easy to follow.'
              : 'The computer moves as soon as it has an answer.'}
          </p>
        </div>
        <Switch
          label="Change level as I improve"
          note="Two wins in a row move you up a level. Two losses move you down."
          checked={settings.autoLevel}
          onChange={(autoLevel) => settings.set({ autoLevel })}
        />
        <div className="setup-go">
          <Button kind="primary" size="large" wide onClick={start}>
            Play level {settings.level}
          </Button>
        </div>
      </div>
    </main>
  )
}
