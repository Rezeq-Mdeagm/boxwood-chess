import { memo } from 'react'
import type { ReactNode } from 'react'
import { PIECE_NAMES, opposite } from '../core/index.ts'
import type { ClockState, Color, PieceType } from '../core/index.ts'
import { ClockFace } from './ClockFace.tsx'
import './player-bar.css'

const spoken = (pieces: readonly PieceType[]): string => {
  if (!pieces.length) return 'No pieces taken'
  const counts = new Map<PieceType, number>()
  for (const piece of pieces) counts.set(piece, (counts.get(piece) ?? 0) + 1)
  return `Taken: ${[...counts].map(([piece, count]) => `${count} ${PIECE_NAMES[piece]}${count > 1 ? 's' : ''}`).join(', ')}`
}

export interface PlayerBarProps {
  name: string
  color: Color
  taken: readonly PieceType[]
  /** Material lead in pawns. Shown only when positive. */
  lead: number
  active: boolean
  clock?: ClockState | null
  clockOffset?: number
  paused?: boolean
  onLowTime?: () => void
  note?: ReactNode
  /** Who it is. Without one, only the disc in the color of the side is shown. */
  picture?: ReactNode
}

export const PlayerBar = memo(function PlayerBar({
  name,
  color,
  taken,
  lead,
  active,
  clock,
  clockOffset,
  paused,
  onLowTime,
  note,
  picture,
}: PlayerBarProps) {
  const enemy = opposite(color)
  return (
    <div className="player" data-active={active || undefined}>
      {picture ? (
        <span className="player-face" aria-hidden="true">
          {picture}
          <span className="player-side" data-color={color} />
        </span>
      ) : (
        <span className="player-side" data-color={color} aria-hidden="true" />
      )}
      <div className="player-text">
        <span className="player-name">
          {name}
          {note && <span className="player-note">{note}</span>}
        </span>
        <span className="player-taken" data-empty={!taken.length && lead <= 0 ? '' : undefined}>
          <span className="visually-hidden">
            {spoken(taken)}
            {lead > 0 ? `, ahead by ${lead}` : ''}
          </span>
          <span aria-hidden="true" className="taken-row">
            {taken.map((piece, index) => (
              <span
                key={index}
                className="pc-still taken-piece"
                data-p={`${enemy}${piece}`}
                data-gap={index > 0 && taken[index - 1] !== piece ? '' : undefined}
              />
            ))}
            {lead > 0 && <span className="taken-lead">+{lead}</span>}
          </span>
        </span>
      </div>
      {clock && (
        <ClockFace
          clock={clock}
          color={color}
          {...(clockOffset === undefined ? {} : { offset: clockOffset })}
          {...(paused === undefined ? {} : { paused })}
          {...(onLowTime ? { onLow: onLowTime } : {})}
        />
      )}
    </div>
  )
})
