import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { Color } from '../core/index.ts'
import { parseControl } from '../core/index.ts'
import { warmUpEngine } from '../engine/engine.ts'
import { LEVELS, findLevel } from '../engine/levels.ts'
import { startComputerGame } from '../engine/opponent.ts'
import { CrownIcon, NextIcon, PreviousIcon } from '../menu/icons.tsx'
import { navigate } from '../router.tsx'
import { useSettings } from '../state/settings.ts'
import type { Pace, SideChoice } from '../state/settings.ts'
import { emptyRecord, useStats } from '../state/stats.ts'
import type { LevelRecord } from '../state/stats.ts'
import { Box, Button, Choices, IconButton, PageHead, Switch } from '../ui/controls.tsx'
import { SIDE_LABELS } from '../ui/SideLabel.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'
import './computer.css'

const PACES: readonly { value: Pace; label: string }[] = [
  { value: 'natural', label: 'Natural' },
  { value: 'instant', label: 'Instant' },
]

export const pickSide = (side: SideChoice): Color =>
  side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side === 'white' ? 'w' : 'b'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const recordLine = ({ win, draw, loss }: LevelRecord): string =>
  win + draw + loss
    ? `Your record: ${plural(win, 'win', 'wins')}, ${plural(draw, 'draw', 'draws')}, ${plural(loss, 'loss', 'losses')}`
    : "You haven't played this one yet"

export const Computer = () => {
  const settings = useSettings()
  const records = useStats((state) => state.levels)
  const [control, setControl] = useState(settings.control)
  const [from, setFrom] = useState<'left' | 'right' | 'below'>('below')
  const swipe = useRef<number | null>(null)
  const level = findLevel(settings.level)
  useEffect(warmUpEngine, [])

  const choose = (id: number) => {
    if (id < 1 || id > LEVELS.length || id === level.id) return
    setFrom(id > level.id ? 'right' : 'left')
    settings.set({ level: id })
  }
  const start = () => {
    settings.set({ control })
    startComputerGame({
      level: settings.level,
      human: pickSide(settings.side),
      control: settings.coach ? null : parseControl(control),
      coach: settings.coach,
    })
    navigate('/game')
  }

  return (
    <main className="page">
      <PageHead title="Play the computer" />
      <div className="duel">
        <Box className="arena">
          <div
            className="stage"
            onPointerDown={(event: PointerEvent) => {
              swipe.current = event.clientX
            }}
            onPointerUp={(event: PointerEvent) => {
              const moved = event.clientX - (swipe.current ?? event.clientX)
              swipe.current = null
              if (Math.abs(moved) > 36) choose(level.id + (moved < 0 ? 1 : -1))
            }}
          >
            <IconButton label="Easier opponent" disabled={level.id === 1} onClick={() => choose(level.id - 1)}>
              <PreviousIcon />
            </IconButton>
            <img
              key={level.id}
              className="stage-figure"
              data-from={from}
              src={`/menu/level-${level.id}.webp`}
              width={480}
              height={655}
              alt=""
              draggable={false}
            />
            <IconButton label="Harder opponent" disabled={level.id === LEVELS.length} onClick={() => choose(level.id + 1)}>
              <NextIcon />
            </IconButton>
          </div>
          <div className="stage-plate screws" aria-hidden="true">
            <strong>{level.name}</strong>
            <span>Level {level.id}</span>
          </div>
          <div className="stage-words" aria-live="polite">
            <p>{level.blurb}</p>
            <p className="muted small">{recordLine({ ...emptyRecord(), ...records[level.id] })}</p>
          </div>
          <fieldset className="field">
            <legend className="visually-hidden">Level</legend>
            <div className="roster">
              {LEVELS.map((entry) => {
                const wins = records[entry.id]?.win ?? 0
                return (
                  <label className="choice" key={entry.id}>
                    <input type="radio" name="level" checked={entry.id === level.id} onChange={() => choose(entry.id)} />
                    <img src={`/menu/level-${entry.id}.webp`} width={480} height={655} alt="" draggable={false} />
                    <b aria-hidden="true">{entry.id}</b>
                    <span className="visually-hidden">
                      Level {entry.id}, {entry.name}
                      {wins > 0 && `, beaten ${plural(wins, 'time', 'times')}`}
                    </span>
                    {wins > 0 && <CrownIcon className="roster-crown" />}
                  </label>
                )
              })}
            </div>
          </fieldset>
        </Box>
        <Box className="duel-terms stack" data-gap="large">
          <Choices
            legend="Your side"
            options={SIDE_LABELS}
            value={settings.side}
            onChange={(side) => settings.set({ side })}
          />
          <Switch
            label="Play with the coach"
            note="It explains every move, warns you of danger and stops you before a big mistake. There is no clock."
            checked={settings.coach}
            onChange={(coach) => settings.set({ coach })}
          />
          {!settings.coach && <TimePicker value={control} onChange={setControl} />}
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
        </Box>
        <div className="setup-go">
          <Button kind="primary" size="large" wide onClick={start}>
            Play level {settings.level}
          </Button>
        </div>
      </div>
    </main>
  )
}
