import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { describeOutcome } from '../core/index.ts'
import type { Outcome } from '../core/index.ts'

const PICTURE = { w: 'white-won', b: 'black-won', none: 'draw' } as const

/** Who won and why, with the winner's king standing over the one that fell. */
export const ResultPanel = ({
  outcome,
  title,
  tone,
  children,
}: {
  outcome: Outcome
  title?: string
  /** How it went for the person looking, when there is one. */
  tone?: 'win' | 'loss'
  children?: ReactNode
}) => {
  const text = describeOutcome(outcome)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section className="game-result" ref={box} tabIndex={-1} aria-label="Result" data-tone={tone}>
      <div className="result-art" aria-hidden="true">
        <img src={`/menu/${PICTURE[outcome.winner ?? 'none']}.webp`} width={520} height={388} alt="" draggable={false} />
      </div>
      <h2>{title ?? text.title}</h2>
      <p>{text.detail}</p>
      {children}
    </section>
  )
}
