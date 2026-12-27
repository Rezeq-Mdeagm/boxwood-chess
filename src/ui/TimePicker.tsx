import { useState } from 'react'
import { CUSTOM_LIMITS, TIME_CONTROLS, controlLabel, customControl, parseControl } from '../core/index.ts'
import { Choices } from './controls.tsx'
import './time-picker.css'

/** Picks a time control. The value is a label such as "3+2", or "untimed". */
export const TimePicker = ({
  value,
  onChange,
  allowUntimed = true,
}: {
  value: string
  onChange: (value: string) => void
  allowUntimed?: boolean
}) => {
  const standard = TIME_CONTROLS.some((entry) => entry.id === value)
  const [custom, setCustom] = useState(!standard)
  const control = parseControl(value) ?? { initial: 600_000, increment: 5000 }
  const minutes = control.initial / 60_000
  const seconds = control.increment / 1000
  const options = TIME_CONTROLS.filter((entry) => allowUntimed || entry.control).map((entry) => ({
    value: entry.id,
    label: entry.label,
  }))
  return (
    <div className="time-picker" data-timed={!allowUntimed || undefined}>
      <Choices
        legend="Clock"
        minWidth={92}
        options={[...options, { value: 'custom', label: 'Custom' }]}
        value={custom ? 'custom' : value}
        onChange={(next) => {
          setCustom(next === 'custom')
          onChange(next === 'custom' ? controlLabel(control) : next)
        }}
      />
      <p className="muted small">Minutes each, plus seconds added after every move.</p>
      {custom && (
        <div className="time-custom">
          <NumberField
            label="Minutes each"
            value={minutes}
            limits={CUSTOM_LIMITS.minutes}
            onChange={(next) => onChange(controlLabel(customControl(next, seconds)))}
          />
          <NumberField
            label="Seconds added per move"
            value={seconds}
            limits={CUSTOM_LIMITS.increment}
            onChange={(next) => onChange(controlLabel(customControl(minutes, next)))}
          />
        </div>
      )}
    </div>
  )
}

const NumberField = ({
  label,
  value,
  limits,
  onChange,
}: {
  label: string
  value: number
  limits: { min: number; max: number }
  onChange: (value: number) => void
}) => {
  const [text, setText] = useState(String(value))
  const parsed = Number(text)
  const valid = text.trim() !== '' && Number.isInteger(parsed) && parsed >= limits.min && parsed <= limits.max
  return (
    <label className="time-field">
      <span>{label}</span>
      <input
        className="text-input"
        type="number"
        inputMode="numeric"
        min={limits.min}
        max={limits.max}
        value={text}
        aria-invalid={!valid}
        onChange={(event) => {
          setText(event.target.value)
          const next = Number(event.target.value)
          if (event.target.value.trim() !== '' && Number.isInteger(next) && next >= limits.min && next <= limits.max) onChange(next)
        }}
        onBlur={() => setText(String(value))}
      />
      {!valid && (
        <small className="time-problem">
          Use a whole number from {limits.min} to {limits.max}
        </small>
      )}
    </label>
  )
}
