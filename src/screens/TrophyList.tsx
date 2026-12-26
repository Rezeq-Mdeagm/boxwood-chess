import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Castle,
  ChartNoAxesCombined,
  Contrast,
  Crosshair,
  DoorOpen,
  Eye,
  Flag,
  Flame,
  GraduationCap,
  Infinity as Endless,
  Medal as MedalIcon,
  MountainSnow,
  Puzzle,
  Sparkles,
  Star,
  Swords,
  Target,
  Timer,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { CrownIcon, CupIcon } from '../menu/icons.tsx'
import { gameStats } from '../progress/game-stats.ts'
import { settleTrophies, trophyState, useTrophies } from '../progress/trophy-store.ts'
import { TROPHIES, progressTo } from '../progress/trophies.ts'
import type { TrophyGroup, TrophyProgress } from '../progress/trophies.ts'
import { TIER_NAMES } from '../puzzles/categories.ts'
import { useLearn } from '../learn/learn-store.ts'
import { usePuzzles } from '../puzzles/puzzle-store.ts'
import type { SavedGame } from '../state/archive.ts'
import { useStats } from '../state/stats.ts'
import { Box } from '../ui/controls.tsx'
import { TierBar, useTotals } from '../ui/MedalProgress.tsx'

const ICONS: Record<string, LucideIcon | string> = {
  roll: Flame,
  'both-sides': Contrast,
  brilliant: Sparkles,
  sharp: Target,
  quick: Zap,
  comeback: TrendingUp,
  'back-row': DoorOpen,
  knight: 'wn',
  pawn: 'wp',
  'long-castle': Castle,
  'en-passant': Swords,
  modest: 'wb',
  marathon: MountainSnow,
  regular: CalendarCheck,
  company: Users,
  puzzler: Puzzle,
  climber: ChartNoAxesCombined,
  'day-by-day': CalendarDays,
  rush: Timer,
  unbroken: Endless,
  cabinet: MedalIcon,
  'fine-eye': Eye,
  student: GraduationCap,
  stars: Star,
  book: BookOpen,
  finisher: Flag,
  hardest: 'wk',
  eagle: Crosshair,
}

export const TrophyIcon = ({ id }: { id: string }) => {
  const Icon = ICONS[id]
  if (typeof Icon === 'string') return <span className="pc-still" data-p={Icon} aria-hidden="true" />
  if (Icon) return <Icon aria-hidden="true" strokeWidth={2.3} />
  return id === 'crowns' ? <CrownIcon /> : <CupIcon />
}

const GROUPS: readonly { id: TrophyGroup; name: string }[] = [
  { id: 'games', name: 'Games' },
  { id: 'puzzles', name: 'Puzzles' },
  { id: 'learn', name: 'Learning' },
]

/** Every trophy with how far it is. Anything reached since the last look is noted quietly. */
export const useTrophyProgress = (games: SavedGame[] | null): TrophyProgress[] => {
  const won = useTrophies((state) => state.won)
  // The state is read as a whole below. These make the list follow every change.
  const puzzles = usePuzzles()
  const learn = useLearn()
  const levels = useStats((state) => state.levels)
  const totals = useTotals()
  const state = useMemo(() => ({ ...trophyState(gameStats(games ?? [])), puzzles, learn, levels, totals }), [games, puzzles, learn, levels, totals])
  useEffect(() => {
    if (games) settleTrophies(state)
  }, [games, state])
  return useMemo(() => TROPHIES.map((trophy) => progressTo(trophy, state, won[trophy.id]?.step ?? 0)), [state, won])
}

export const TrophyList = ({ games }: { games: SavedGame[] | null }) => {
  const list = useTrophyProgress(games)
  const count = list.filter((entry) => entry.step).length
  return (
    <>
      <Box className="cup">
        <img src="/menu/trophy.webp" width={330} height={353} alt="" draggable={false} />
        <div>
          <h2>
            {count} of {list.length} trophies
          </h2>
          <p>Most of them come in steps, from bronze to crystal. Once you have won one, it stays yours.</p>
          <p className="cup-tiers">
            {(['bronze', 'silver', 'gold', 'crystal'] as const).map((tier) => (
              <span key={tier} data-tier={tier}>
                <i aria-hidden="true" /> {list.filter((entry) => entry.tier === tier).length} {TIER_NAMES[tier].toLowerCase()}
              </span>
            ))}
          </p>
        </div>
      </Box>
      {GROUPS.map((group) => (
        <Box key={group.id}>
          <h2>{group.name}</h2>
          <ul className="trophies">
            {list
              .filter((entry) => entry.trophy.group === group.id)
              .map((entry) => (
                <TrophyRow key={entry.trophy.id} entry={entry} />
              ))}
          </ul>
        </Box>
      ))}
    </>
  )
}

export const TrophyRow = ({ entry }: { entry: TrophyProgress }) => {
  const { trophy, tier, next, goal, value, share } = entry
  return (
    <li className="trophy" data-tier={tier} data-won={entry.step || undefined}>
      <span className="category-coin">
        <TrophyIcon id={trophy.id} />
      </span>
      <span className="trophy-text">
        <strong>
          {trophy.name}
          {tier !== 'none' && <span className="visually-hidden">, {TIER_NAMES[tier].toLowerCase()}</span>}
        </strong>
        <span>{trophy.text(goal)}</span>
        {next ? (
          <span className="trophy-way">
            <TierBar share={share} tier={next} />
            <small>
              {Math.min(value, goal)}/{goal}
            </small>
          </span>
        ) : (
          <small>Complete</small>
        )}
      </span>
    </li>
  )
}
