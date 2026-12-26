import { useEffect, useState } from 'react'

/** The time, refreshed every second while `active`. For counters that are fine with whole seconds. */
export const useNow = (active: boolean): number => {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

/** Seconds as 0:07 or 1:05. */
export const minutes = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
