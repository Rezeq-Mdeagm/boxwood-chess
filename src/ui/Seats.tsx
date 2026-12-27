import type { ReactNode } from 'react'
import { AcrossIcon, PassIcon, SideBySideIcon } from '../menu/icons.tsx'
import { seatOf, seated, useSettings } from '../state/settings.ts'
import type { Seat } from '../state/settings.ts'
import { Choices } from './controls.tsx'
import './seats.css'

const label = (icon: ReactNode, text: string) => (
  <span className="seat">
    {icon}
    {text}
  </span>
)

const SEATS: readonly { value: Seat; label: ReactNode; note: string }[] = [
  { value: 'side', label: label(<SideBySideIcon size={40} />, 'Side by side'), note: 'The board stays as it is.' },
  { value: 'across', label: label(<AcrossIcon size={40} />, 'Across the table'), note: 'Put the device between you. Each of you sees your own pieces and clock the right way up.' },
  { value: 'pass', label: label(<PassIcon size={40} />, 'Pass it on'), note: 'The board turns after each move, to whoever is next.' },
]

/** Where two players at one device sit. The board follows. */
export const Seats = ({ legend = 'How do you sit?', onChange }: { legend?: string; onChange?: (seat: Seat) => void }) => {
  const seat = useSettings(seatOf)
  return (
    <div className="seats">
      <Choices
        legend={legend}
        options={SEATS}
        value={seat}
        onChange={(next) => {
          useSettings.getState().set(seated(next))
          onChange?.(next)
        }}
      />
      <p className="muted small">{SEATS.find((entry) => entry.value === seat)?.note}</p>
    </div>
  )
}
