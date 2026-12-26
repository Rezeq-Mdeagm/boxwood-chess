import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { describeOutcome } from '../core/index.ts'
import type { Outcome } from '../core/index.ts'

/** Shown under or beside the board when a game ends, so the final position stays in view. */
export const ResultPanel = ({
  outcome,
  title,
  extra,
  children,
}: {
  outcome: Outcome
  title?: string
  extra?: ReactNode
  children: ReactNode
}) => {
  const text = describeOutcome(outcome)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section className="result" ref={box} tabIndex={-1} aria-label="Result">
      <h2>{title ?? text.title}</h2>
      <p>{text.detail}</p>
      {extra}
      <div className="result-actions">{children}</div>
    </section>
  )
}
