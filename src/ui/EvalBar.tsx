import { formatScore, spokenScore, winChance } from '../core/index.ts'
import type { Color, Score } from '../core/index.ts'
import './eval-bar.css'

/** White's share of the bar grows with White's winning chances. */
export const EvalBar = ({ score, orientation }: { score: Score | null; orientation: Color }) => {
  const share = score ? winChance(score) : 0.5
  const shown = Math.min(0.97, Math.max(0.03, share))
  return (
    <div
      className="eval"
      data-orientation={orientation}
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      aria-valuetext={score ? spokenScore(score) : 'Working it out'}
    >
      <div className="eval-white" style={{ ['--share' as string]: shown }} />
      {score && (
        <span className="eval-text" data-side={share >= 0.5 ? 'w' : 'b'} aria-hidden="true">
          {formatScore(score).replace(/^[+-]/, '')}
        </span>
      )}
    </div>
  )
}
