import { useEffect, useState } from 'react'
import { TIER_NAMES, findCategory, progressOf } from '../puzzles/categories.ts'
import type { Tier } from '../puzzles/categories.ts'
import { kindTotals, loadIndex } from '../puzzles/library.ts'
import { usePuzzles } from '../puzzles/puzzle-store.ts'
import './medal-progress.css'

/** The totals for each category, as soon as they are known. */
export const useTotals = (): Readonly<Record<string, number>> | null => {
  const [totals, setTotals] = useState(kindTotals)
  useEffect(() => {
    if (totals) return
    let current = true
    loadIndex().then(
      () => current && setTotals(kindTotals()),
      () => {},
    )
    return () => {
      current = false
    }
  }, [totals])
  return totals
}

/** A bar that fills up to the next medal. */
export const TierBar = ({ share, tier }: { share: number; tier: Tier }) => (
  <span className="tier-bar" data-tier={tier} aria-hidden="true">
    <i style={{ transform: `scaleX(${share.toFixed(3)})` }} />
  </span>
)

/** How far a category is from its next medal, after a puzzle in it. */
export const MedalProgress = ({ category }: { category: string }) => {
  const totals = useTotals()
  const { won, medal } = usePuzzles((state) => state.categories[category]) ?? { won: 0, medal: 0 }
  const total = totals?.[category]
  if (!total) return null
  const { tier, next, goal, share } = progressOf(won, total, medal)
  return (
    <span className="medal-progress">
      <TierBar share={share} tier={next ?? tier} />
      <span>
        {next
          ? `${findCategory(category)?.name}: ${won} of ${goal} for ${TIER_NAMES[next].toLowerCase()}`
          : `${findCategory(category)?.name}: every medal won`}
      </span>
    </span>
  )
}
