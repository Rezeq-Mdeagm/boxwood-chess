import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { describeOutcome } from '../core/index.ts'
import type { Outcome } from '../core/index.ts'

/** Who won and why. */
export const ResultPanel = ({ outcome, title, children }: { outcome: Outcome; title?: string; children?: ReactNode }) => {
  const text = describeOutcome(outcome)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section className="game-result" ref={box} tabIndex={-1} aria-label="Result">
      <h2>{title ?? text.title}</h2>
      <p>{text.detail}</p>
      {children}
    </section>
  )
}
