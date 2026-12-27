import type { LearnStats } from '../learn/learn-store.ts'
import { lessonsDone } from '../learn/progress.ts'
import { progressOf } from '../puzzles/categories.ts'
import type { Tier } from '../puzzles/categories.ts'
import type { PuzzleStats } from '../puzzles/puzzle-store.ts'
import type { LevelRecord } from '../state/stats.ts'
import type { GameStats } from './game-stats.ts'

export interface TrophyState {
  puzzles: Pick<PuzzleStats, 'solved' | 'history' | 'rating' | 'rated' | 'bestStreak' | 'rushBest' | 'streakBest' | 'categories' | 'brilliant' | 'tricky'>
  /** How many puzzles each category has, once that is known. */
  totals: Readonly<Record<string, number>> | null
  levels: Record<string, LevelRecord>
  learn: LearnStats
  games: GameStats
}

export type TrophyGroup = 'games' | 'puzzles' | 'learn'

export interface Trophy {
  id: string
  group: TrophyGroup
  name: string
  /** What it takes, with the number to reach. */
  text: (goal: number) => string
  goals: readonly number[]
  value: (state: TrophyState) => number
}

const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`

export const TROPHIES: readonly Trophy[] = [
  { id: 'winner', group: 'games', name: 'Winner', goals: [1, 10, 50, 200], text: (goal) => `Win ${many(goal, 'game', 'games')}`, value: ({ games }) => games.win },
  {
    id: 'crowns',
    group: 'games',
    name: 'Crown collector',
    goals: [1, 3, 5, 8],
    text: (goal) => (goal === 8 ? 'Beat all eight levels' : `Beat ${many(goal, 'level', 'levels')} of the computer`),
    value: ({ levels }) => Object.values(levels).filter((record) => record.win > 0).length,
  },
  { id: 'roll', group: 'games', name: 'On a roll', goals: [3, 5, 10], text: (goal) => `Win ${goal} games in a row`, value: ({ games }) => games.bestRun },
  {
    id: 'both-sides',
    group: 'games',
    name: 'Both sides',
    goals: [2],
    text: () => 'Win with White and with Black',
    value: ({ games }) => (games.white.win ? 1 : 0) + (games.black.win ? 1 : 0),
  },
  { id: 'brilliant', group: 'games', name: 'Brilliant', goals: [1, 5, 20], text: (goal) => `Play ${many(goal, 'brilliant move', 'brilliant moves')} in your games`, value: ({ games }) => games.brilliant },
  { id: 'sharp', group: 'games', name: 'Razor sharp', goals: [1, 5, 20], text: (goal) => `Reach 90% accuracy in ${many(goal, 'reviewed game', 'reviewed games')}`, value: ({ games }) => games.sharp },
  { id: 'quick', group: 'games', name: 'Short work', goals: [1, 10], text: (goal) => (goal === 1 ? 'Win within 20 moves' : `Win ${goal} games within 20 moves`), value: ({ games }) => games.feats['quick-win'] ?? 0 },
  { id: 'comeback', group: 'games', name: 'Comeback', goals: [1, 5], text: (goal) => (goal === 1 ? 'Win after falling 5 points behind' : `Turn ${goal} lost games around`), value: ({ games }) => games.feats.comeback ?? 0 },
  { id: 'back-row', group: 'games', name: 'Back door', goals: [1, 5], text: (goal) => (goal === 1 ? 'Give checkmate on the back row' : `Give ${goal} checkmates on the back row`), value: ({ games }) => games.feats['back-row-mate'] ?? 0 },
  { id: 'knight', group: 'games', name: 'On horseback', goals: [1], text: () => 'Give checkmate with a knight', value: ({ games }) => games.feats['knight-mate'] ?? 0 },
  { id: 'pawn', group: 'games', name: 'Small but mighty', goals: [1], text: () => 'Give checkmate with a pawn', value: ({ games }) => games.feats['pawn-mate'] ?? 0 },
  { id: 'long-castle', group: 'games', name: 'The long side', goals: [1, 10], text: (goal) => (goal === 1 ? "Castle on the queen's side and win" : `Win ${goal} games after castling there`), value: ({ games }) => games.feats['long-castle'] ?? 0 },
  { id: 'en-passant', group: 'games', name: 'In passing', goals: [1], text: () => 'Take a pawn en passant', value: ({ games }) => games.feats['en-passant'] ?? 0 },
  { id: 'modest', group: 'games', name: 'Modest', goals: [1], text: () => 'Promote to something other than a queen', value: ({ games }) => games.feats['small-promotion'] ?? 0 },
  { id: 'marathon', group: 'games', name: 'Long breath', goals: [1], text: () => 'Play a game of 80 moves', value: ({ games }) => games.feats.marathon ?? 0 },
  { id: 'regular', group: 'games', name: 'Regular', goals: [10, 50, 200, 500], text: (goal) => `Finish ${goal} games`, value: ({ games }) => games.played },
  { id: 'company', group: 'games', name: 'Good company', goals: [1, 10, 50], text: (goal) => `Play ${many(goal, 'game', 'games')} online`, value: ({ games }) => games.online },

  { id: 'puzzler', group: 'puzzles', name: 'Puzzler', goals: [10, 100, 500, 2000], text: (goal) => `Solve ${goal} puzzles`, value: ({ puzzles }) => puzzles.solved },
  {
    id: 'climber',
    group: 'puzzles',
    name: 'Climber',
    goals: [1300, 1500, 1800, 2100],
    text: (goal) => `Reach a puzzle rating of ${goal}`,
    value: ({ puzzles }) => (puzzles.rated ? Math.max(puzzles.rating, ...puzzles.history.map((entry) => entry.rating)) : 0),
  },
  { id: 'day-by-day', group: 'puzzles', name: 'Day by day', goals: [3, 7, 30, 100], text: (goal) => `Solve the daily puzzle ${goal} days in a row`, value: ({ puzzles }) => puzzles.bestStreak },
  { id: 'rush', group: 'puzzles', name: 'Rush hour', goals: [10, 20, 30, 45], text: (goal) => `Solve ${goal} in a three-minute rush`, value: ({ puzzles }) => puzzles.rushBest },
  { id: 'unbroken', group: 'puzzles', name: 'Unbroken', goals: [5, 15, 30, 50], text: (goal) => `Solve ${goal} in a row in the puzzle streak`, value: ({ puzzles }) => puzzles.streakBest },
  {
    id: 'cabinet',
    group: 'puzzles',
    name: 'Medal cabinet',
    goals: [3, 10, 25, 39],
    text: (goal) => (goal === 39 ? 'Win a medal in every category' : `Win a medal in ${goal} categories`),
    value: ({ puzzles, totals }) => Object.entries(puzzles.categories).filter(([id, record]) => progressOf(record.won, totals?.[id] ?? 1000).tier !== 'none').length,
  },
  { id: 'fine-eye', group: 'puzzles', name: 'A fine eye', goals: [5, 25, 100], text: (goal) => `Find ${goal} brilliant or tricky moves`, value: ({ puzzles }) => puzzles.brilliant + puzzles.tricky },

  { id: 'student', group: 'learn', name: 'Student', goals: [1, 6, 12, 19], text: (goal) => (goal === 19 ? 'Finish every lesson' : `Finish ${many(goal, 'lesson', 'lessons')}`), value: ({ learn }) => lessonsDone(learn) },
  { id: 'stars', group: 'learn', name: 'Star student', goals: [15, 35, 57], text: (goal) => (goal === 57 ? 'Three stars in every lesson' : `Collect ${goal} stars in lessons`), value: ({ learn }) => Object.values(learn.lessons).reduce((sum, stars) => sum + stars, 0) },
  { id: 'book', group: 'learn', name: 'Opening book', goals: [1, 10, 40, 88], text: (goal) => (goal === 88 ? 'Learn every opening line' : `Learn ${many(goal, 'opening line', 'opening lines')}`), value: ({ learn }) => Object.values(learn.lines).filter(Boolean).length },
  { id: 'finisher', group: 'learn', name: 'Finisher', goals: [1, 4, 7, 10], text: (goal) => (goal === 10 ? 'Master all ten endings' : `Master ${many(goal, 'ending', 'endings')}`), value: ({ learn }) => Object.values(learn.endings).filter((entry) => entry.won > 0).length },
  { id: 'hardest', group: 'learn', name: 'The hardest one', goals: [1], text: () => 'Win with bishop and knight', value: ({ learn }) => learn.endings['bishop-knight']?.won ?? 0 },
  { id: 'eagle', group: 'learn', name: 'Eagle eye', goals: [10, 20, 30, 40], text: (goal) => `Find ${goal} squares in 30 seconds`, value: ({ learn }) => Math.max(learn.squares.w, learn.squares.b) },
]

const LADDERS: Record<number, readonly Tier[]> = {
  1: ['gold'],
  2: ['silver', 'gold'],
  3: ['bronze', 'silver', 'gold'],
  4: ['bronze', 'silver', 'gold', 'crystal'],
}

/** The metal of a trophy after so many of its steps. */
export const tierOf = (trophy: Trophy, step: number): Tier => (step ? (LADDERS[trophy.goals.length] as readonly Tier[])[step - 1] : null) ?? 'none'

export interface TrophyProgress {
  trophy: Trophy
  /** How many of its steps have been reached. */
  step: number
  tier: Tier
  /** The tier to reach next, or null when there is nothing left. */
  next: Tier | null
  value: number
  goal: number
  /** From 0 to 1, toward the next step. */
  share: number
}

export const progressTo = (trophy: Trophy, state: TrophyState, kept = 0): TrophyProgress => {
  const value = trophy.value(state)
  const ladder = LADDERS[trophy.goals.length] as readonly Tier[]
  // A trophy stays won, even if the games behind it are deleted.
  const step = Math.max(kept, trophy.goals.filter((goal) => value >= goal).length)
  const goal = trophy.goals[step] ?? (trophy.goals.at(-1) as number)
  return {
    trophy,
    step,
    tier: step ? (ladder[step - 1] as Tier) : 'none',
    next: ladder[step] ?? null,
    value,
    goal,
    share: step >= trophy.goals.length ? 1 : Math.min(1, value / goal),
  }
}

