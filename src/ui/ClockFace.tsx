import { memo, useEffect, useRef, useState } from 'react'
import { formatTime, spokenTime, timeLeft } from '../core/index.ts'
import type { ClockState, Color } from '../core/index.ts'
import './clock.css'

const LOW = 20_000

/**
 * A running clock. It redraws itself about when the shown digits change, without
 * asking the rest of the screen to render.
 */
export const ClockFace = memo(function ClockFace({
  clock,
  color,
  offset = 0,
  paused = false,
  onLow,
}: {
  clock: ClockState
  color: Color
  /** Server time minus device time, for online games. */
  offset?: number
  paused?: boolean
  onLow?: () => void
}) {
  const [now, setNow] = useState(() => Date.now() + offset)
  const running = clock.running === color
  const warned = useRef(false)
  // A fresh turn starts from the clock's own time, so the first frame never shows a stale number.
  const left = timeLeft(clock, color, running ? Math.max(now, clock.since) : now)

  useEffect(() => {
    if (!running) return
    let timer = 0
    const tick = () => {
      const time = Date.now() + offset
      setNow(time)
      const remaining = timeLeft(clock, color, time)
      if (remaining <= 0) return
      const wait = remaining < 10_000 ? 100 : (remaining % 1000) + 5
      timer = window.setTimeout(tick, Math.min(wait, 1000))
    }
    tick()
    return () => clearTimeout(timer)
  }, [clock, color, offset, running])

  const low = left < LOW
  useEffect(() => {
    if (running && low && left > 0 && !warned.current) {
      warned.current = true
      onLow?.()
    }
    if (!low) warned.current = false
  }, [running, low, left, onLow])

  return (
    <div className="clock" role="timer" data-running={running || undefined} data-low={low || undefined} data-paused={paused || undefined}>
      <span className="visually-hidden">{spokenTime(left)} left</span>
      <span aria-hidden="true" className="clock-digits">
        {[...formatTime(left)].map((char, index) => (
          <span key={index} className={/\d/.test(char) ? 'digit' : 'mark'}>
            {char}
          </span>
        ))}
      </span>
    </div>
  )
})
