import { MARKS } from '../board/marks.ts'
import type { Color } from '../core/index.ts'

export interface Category {
  /** The tag in the puzzle files. */
  id: string
  name: string
  /** Shown in place of a small picture: the pieces that give mate, such as "Rh5 kh7", with big letters for White. */
  mate?: string
  /** Or the first moves of an opening on the board, seen from the side that chooses it. */
  opening?: { fen: string; side: Color }
}

/** An enamel pin for a tab. */
export interface PinLook {
  color: string
  text?: string
  path?: string
}

export interface CategoryGroup {
  id: 'mates' | 'patterns' | 'tactics' | 'attack' | 'brilliant' | 'tricky' | 'endings' | 'openings'
  name: string
  note: string
  pin: PinLook
  items: readonly Category[]
}

/** Everything there is to practice, in teaching order. */
export const GROUPS: readonly CategoryGroup[] = [
  {
    id: 'mates',
    name: 'Mates',
    note: 'Finish the game',
    pin: MARKS.mate,
    items: [
      { id: 'mateIn1', name: 'Mate in\u00A01' },
      { id: 'mateIn2', name: 'Mate in\u00A02' },
      { id: 'mateIn3', name: 'Mate in\u00A03' },
      { id: 'mateIn4', name: 'Mate in\u00A04' },
      { id: 'mateIn5', name: 'Mate in\u00A05+' },
      { id: 'backRankMate', name: 'Back rank' },
      { id: 'smotheredMate', name: 'Smothered' },
      { id: 'operaMate', name: 'Opera mate' },
      { id: 'pillsburysMate', name: "Pillsbury's" },
    ],
  },
  {
    id: 'patterns',
    name: 'Patterns',
    note: 'Famous mates to recognize',
    // Four squares of a board.
    pin: { color: '#8a3f2a', path: 'M3.5 3.5H12V12H3.5zM12 12h8.5v8.5H12zM14.2 3.5h4.3a2 2 0 0 1 2 2v4.3h-2.2V5.7h-4.1zM3.5 14.2h2.2v4.1h4.1v2.2H5.5a2 2 0 0 1-2-2z' },
    items: [
      { id: 'epauletteMate', name: 'Epaulette', mate: 'rd8 Qe6 ke8 rf8' },
      { id: 'anastasiaMate', name: "Anastasia's", mate: 'Ne7 pg7 Rh5 kh7' },
      { id: 'arabianMate', name: 'Arabian', mate: 'Nf6 Rh7 kh8' },
      { id: 'bodenMate', name: "Boden's", mate: 'Be6 ne7 re8 kf8 Bh6' },
      { id: 'doubleBishopMate', name: 'Two bishops', mate: 'Bf6 Bf7 ph7 kh8' },
      { id: 'dovetailMate', name: 'Dovetail', mate: 'Pe4 Qf5 kg6 pg7 ph6' },
      { id: 'swallowstailMate', name: "Swallow's tail", mate: 'qd8 Qe6 ke7 bf8 Ng5' },
      { id: 'hookMate', name: 'Hook', mate: 'Pe5 ke7 Re8 Nf6 pf7' },
      { id: 'morphysMate', name: "Morphy's", mate: 'Bf6 Rg5 ph7 kh8' },
      { id: 'blindSwineMate', name: 'Two rooks', mate: 're8 Rf7 kf8 Rg7' },
      { id: 'cornerMate', name: 'Corner', mate: 'Nf7 Qg6 kh8' },
      { id: 'killBoxMate', name: 'Box', mate: 'Qf6 pf7 kg8 Rh8' },
      { id: 'triangleMate', name: 'Triangle', mate: 'Qf7 kg8 Rh7' },
      { id: 'vukovicMate', name: 'Vukovic', mate: 'Ng6 Rg7 kg8 Ph6' },
      { id: 'balestraMate', name: 'Balestra', mate: 'Qe6 kf8 Bh6' },
    ],
  },
  {
    id: 'tactics',
    name: 'Tactics',
    note: 'Win pieces with a trick',
    pin: MARKS.best,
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
    id: 'attack',
    name: 'Attack',
    note: 'Go for the king',
    // A target.
    pin: { color: '#b3261a', path: MARKS.miss.path as string },
    items: [
      { id: 'kingsideAttack', name: 'King side' },
      { id: 'queensideAttack', name: 'Queen side' },
      { id: 'attackingF2F7', name: 'Weak f7' },
      { id: 'discoveredCheck', name: 'Discovered check' },
      { id: 'castling', name: 'Castling' },
      { id: 'opening', name: 'Early traps' },
    ],
  },
  {
    id: 'brilliant',
    name: 'Brilliant',
    note: 'Give something up to win more',
    pin: MARKS.brilliant,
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
    pin: MARKS.tricky,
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
    pin: MARKS.good,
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
  {
    id: 'openings',
    name: 'Openings',
    note: 'From games with your opening',
    pin: MARKS.book,
    items: [
      { id: 'italian', name: 'Italian', opening: { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R', side: 'w' } },
      { id: 'ruyLopez', name: 'Ruy Lopez', opening: { fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R', side: 'w' } },
      { id: 'scotch', name: 'Scotch', opening: { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R', side: 'w' } },
      { id: 'vienna', name: 'Vienna', opening: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR', side: 'w' } },
      { id: 'kingsGambit', name: "King's Gambit", opening: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR', side: 'w' } },
      { id: 'fourKnights', name: 'Four Knights', opening: { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R', side: 'w' } },
      { id: 'petrov', name: "Petrov's", opening: { fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R', side: 'b' } },
      { id: 'philidor', name: 'Philidor', opening: { fen: 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R', side: 'b' } },
      { id: 'sicilian', name: 'Sicilian', opening: { fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR', side: 'b' } },
      { id: 'french', name: 'French', opening: { fen: 'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR', side: 'b' } },
      { id: 'caroKann', name: 'Caro-Kann', opening: { fen: 'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR', side: 'b' } },
      // With a place to break the word on a narrow tile.
      { id: 'scandinavian', name: 'Scandi\u00ADnavian', opening: { fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR', side: 'b' } },
      { id: 'pirc', name: 'Pirc', opening: { fen: 'rnbqkb1r/ppp1pp1p/3p1np1/8/3PP3/2N5/PPP2PPP/R1BQKBNR', side: 'b' } },
      { id: 'queensGambit', name: "Queen's Gambit", opening: { fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR', side: 'w' } },
      { id: 'london', name: 'London', opening: { fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/5N2/PPP1PPPP/RN1QKB1R', side: 'w' } },
      { id: 'slav', name: 'Slav', opening: { fen: 'rnbqkbnr/pp2pppp/2p5/3p4/2PP4/8/PP2PPPP/RNBQKBNR', side: 'b' } },
      { id: 'kingsIndian', name: "King's Indian", opening: { fen: 'rnbqk2r/ppp1ppbp/3p1np1/8/2PPP3/2N5/PP3PPP/R1BQKBNR', side: 'b' } },
      { id: 'nimzoIndian', name: 'Nimzo-Indian', opening: { fen: 'rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N5/PP2PPPP/R1BQKBNR', side: 'b' } },
      { id: 'benoni', name: 'Benoni', opening: { fen: 'rnbqkb1r/pp1p1ppp/4pn2/2pP4/2P5/8/PP2PPPP/RNBQKBNR', side: 'b' } },
      { id: 'dutch', name: 'Dutch', opening: { fen: 'rnbqkbnr/ppppp1pp/8/5p2/3P4/8/PPP1PPPP/RNBQKBNR', side: 'b' } },
      { id: 'english', name: 'English', opening: { fen: 'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR', side: 'w' } },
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

/** The first pack had few puzzles of these kinds, and their medals asked for less. */
const SMALL_ONCE: Record<string, number> = {
  mateIn4: 99, smotheredMate: 70, epauletteMate: 115, trappedPiece: 101, xRayAttack: 57, interference: 81, enPassant: 33, underPromotion: 10, zugzwang: 9, bishopEndgame: 95, knightEndgame: 26, pawnEndgame: 19,
}
/** The medal that so many solved puzzles were worth back then, from 0 for none to 4. */
export const medalOnce = (id: string, won: number): number => medalSteps(SMALL_ONCE[id] ?? 1000).filter((step) => won >= step).length

export interface Progress {
  tier: Tier
  /** The same as a number, from 0 for none to 4. */
  medal: number
  /** The next medal, or null when there is none left to win. */
  next: Tier | null
  /** Solves needed for the next medal. */
  goal: number
  /** How far along the way to it, from 0 to 1. */
  share: number
}

/** How a category is going. `medal` is the best medal so far, from 0 to 4. Once won, it stays. */
export const progressOf = (won: number, total: number, medal = 0): Progress => {
  const steps = medalSteps(total)
  const reached = Math.max(medal, steps.filter((step) => won >= step).length)
  const from = reached ? (steps[reached - 1] as number) : 0
  const goal = steps[reached]
  return {
    tier: reached ? (TIERS[reached - 1] as Tier) : 'none',
    medal: reached,
    next: goal === undefined ? null : (TIERS[reached] as Tier),
    goal: goal ?? from,
    share: goal === undefined ? 1 : Math.max(0, (won - from) / Math.max(1, goal - from)),
  }
}
