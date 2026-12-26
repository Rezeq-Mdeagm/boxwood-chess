import type { MarkKind } from '../board/marks.ts'

export interface Category {
  /** The tag in the puzzle files. */
  id: string
  name: string
}

export interface CategoryGroup {
  id: 'mates' | 'tactics' | 'brilliant' | 'tricky' | 'endings'
  name: string
  note: string
  mark: MarkKind
  items: readonly Category[]
}

/** Everything there is to practice, in teaching order. */
export const GROUPS: readonly CategoryGroup[] = [
  {
    id: 'mates',
    name: 'Mates',
    note: 'Finish the game',
    mark: 'mate',
    items: [
      { id: 'mateIn1', name: 'Mate in 1' },
      { id: 'mateIn2', name: 'Mate in 2' },
      { id: 'mateIn3', name: 'Mate in 3' },
      { id: 'mateIn4', name: 'Mate in 4' },
      { id: 'backRankMate', name: 'Back rank' },
      { id: 'smotheredMate', name: 'Smothered' },
      { id: 'operaMate', name: 'Opera mate' },
      { id: 'pillsburysMate', name: "Pillsbury's" },
      { id: 'epauletteMate', name: 'Epaulette' },
    ],
  },
  {
    id: 'tactics',
    name: 'Tactics',
    note: 'Win pieces with a trick',
    mark: 'best',
    items: [
      { id: 'fork', name: 'Forks' },
      { id: 'pin', name: 'Pins' },
      { id: 'skewer', name: 'Skewers' },
      { id: 'discoveredAttack', name: 'Discovery' },
      { id: 'doubleCheck', name: 'Double check' },
      { id: 'hangingPiece', name: 'Loose pieces' },
      { id: 'trappedPiece', name: 'Trapped' },
      { id: 'capturingDefender', name: 'Defenders' },
      { id: 'xRayAttack', name: 'X-ray' },
    ],
  },
  {
    id: 'brilliant',
    name: 'Brilliant',
    note: 'Give something up to win more',
    mark: 'brilliant',
    items: [
      { id: 'sacrifice', name: 'Sacrifices' },
      { id: 'attraction', name: 'Lures' },
      { id: 'deflection', name: 'Deflection' },
      { id: 'clearance', name: 'Clearance' },
      { id: 'interference', name: 'Interference' },
      { id: 'exposedKing', name: 'Open king' },
    ],
  },
  {
    id: 'tricky',
    name: 'Tricky',
    note: 'Moves that are easy to miss',
    mark: 'tricky',
    items: [
      { id: 'quietMove', name: 'Quiet moves' },
      { id: 'intermezzo', name: 'In between' },
      { id: 'defensiveMove', name: 'Only defense' },
      { id: 'enPassant', name: 'En passant' },
      { id: 'underPromotion', name: 'Not a queen' },
      { id: 'zugzwang', name: 'Zugzwang' },
    ],
  },
  {
    id: 'endings',
    name: 'Endings',
    note: 'Few pieces, big decisions',
    mark: 'good',
    items: [
      { id: 'endgame', name: 'All endings' },
      { id: 'rookEndgame', name: 'Rooks' },
      { id: 'queenEndgame', name: 'Queens' },
      { id: 'bishopEndgame', name: 'Bishops' },
      { id: 'knightEndgame', name: 'Knights' },
      { id: 'pawnEndgame', name: 'Pawns' },
      { id: 'queenRookEndgame', name: 'Heavy pieces' },
      { id: 'advancedPawn', name: 'Far pawns' },
      { id: 'promotion', name: 'Promotion' },
    ],
  },
]

export const CATEGORIES: readonly Category[] = GROUPS.flatMap((group) => group.items)
const BY_ID = new Map(CATEGORIES.map((category) => [category.id, category]))

export const findCategory = (id: string): Category | null => BY_ID.get(id) ?? null
export const findGroup = (id: string): CategoryGroup | null => GROUPS.find((group) => group.id === id) ?? null
export const groupOf = (category: string): CategoryGroup | null =>
  GROUPS.find((group) => group.items.some((item) => item.id === category)) ?? null

// ---- Medals ----

export type Tier = 'none' | 'bronze' | 'silver' | 'gold' | 'crystal'
const TIERS: readonly Tier[] = ['bronze', 'silver', 'gold', 'crystal']
export const TIER_NAMES: Record<Tier, string> = { none: 'No medal yet', bronze: 'Bronze', silver: 'Silver', gold: 'Gold', crystal: 'Crystal' }

/** Puzzles to solve at the first try for each medal. Small categories ask for less. */
export const medalSteps = (total: number): number[] =>
  [
    [5, 0.2],
    [20, 0.45],
    [50, 0.7],
    [120, 0.95],
  ].map(([count, share]) => Math.max(1, Math.min(count as number, Math.ceil(total * (share as number)))))

export interface Progress {
  tier: Tier
  /** The next medal, or null when there is none left to win. */
  next: Tier | null
  /** Solves needed for the next medal. */
  goal: number
  /** How far along the way to it, from 0 to 1. */
  share: number
}

export const progressOf = (won: number, total: number): Progress => {
  const steps = medalSteps(total)
  const reached = steps.filter((step) => won >= step).length
  const from = reached ? (steps[reached - 1] as number) : 0
  const goal = steps[reached]
  return {
    tier: reached ? (TIERS[reached - 1] as Tier) : 'none',
    next: goal === undefined ? null : (TIERS[reached] as Tier),
    goal: goal ?? from,
    share: goal === undefined ? 1 : (won - from) / Math.max(1, goal - from),
  }
}
