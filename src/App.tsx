import { Component, Suspense, lazy, useEffect } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Room } from './menu/Room.tsx'
import { startOffline } from './offline.ts'
import { navigate, usePath } from './router.tsx'
import { Home } from './screens/Home.tsx'
import { readNote, useAnnouncement, useToasts } from './state/announce.ts'
import { useSettings } from './state/settings.ts'
import { readJson } from './state/storage.ts'

const screens = {
  puzzles: () => import('./screens/Puzzles.tsx').then((module) => ({ default: module.Puzzles })),
  daily: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.DailyPuzzle })),
  rated: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.RatedPuzzles })),
  theme: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.ThemePuzzles })),
  mixed: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.MixedPuzzles })),
  mistakes: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.MistakePuzzles })),
  rush: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.PuzzleRush })),
  streak: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.PuzzleStreak })),
  explore: () => import('./screens/Explore.tsx').then((module) => ({ default: module.Explore })),
  look: () => import('./screens/BoardLook.tsx').then((module) => ({ default: module.BoardLook })),
  computer: () => import('./screens/Computer.tsx').then((module) => ({ default: module.Computer })),
  people: () => import('./screens/People.tsx').then((module) => ({ default: module.People })),
  match: () => import('./screens/Match.tsx').then((module) => ({ default: module.Match })),
  play: () => import('./screens/PlayLink.tsx').then((module) => ({ default: module.PlayLink })),
  profile: () => import('./screens/Profile.tsx').then((module) => ({ default: module.Profile })),
  settings: () => import('./screens/Settings.tsx').then((module) => ({ default: module.Settings })),
  import: () => import('./screens/Import.tsx').then((module) => ({ default: module.Import })),
  credits: () => import('./screens/Credits.tsx').then((module) => ({ default: module.Credits })),
  review: () => import('./screens/Review.tsx').then((module) => ({ default: module.Review })),
  learn: () => import('./screens/Learn.tsx').then((module) => ({ default: module.Learn })),
  lesson: () => import('./screens/Lesson.tsx').then((module) => ({ default: module.LessonScreen })),
  opening: () => import('./screens/Opening.tsx').then((module) => ({ default: module.OpeningScreen })),
  finder: () => import('./screens/FindSquare.tsx').then((module) => ({ default: module.FindSquare })),
  own: () => import('./screens/OwnMistakes.tsx').then((module) => ({ default: module.OwnMistakes })),
  setup: () => import('./screens/Setup.tsx').then((module) => ({ default: module.Setup })),
  game: () => import('./screens/GameScreen.tsx').then((module) => ({ default: module.GameScreen })),
}

const Puzzles = lazy(screens.puzzles)
const DailyPuzzle = lazy(screens.daily)
const RatedPuzzles = lazy(screens.rated)
const ThemePuzzles = lazy(screens.theme)
const MixedPuzzles = lazy(screens.mixed)
const MistakePuzzles = lazy(screens.mistakes)
const PuzzleRush = lazy(screens.rush)
const PuzzleStreak = lazy(screens.streak)
const Explore = lazy(screens.explore)
const BoardLook = lazy(screens.look)
const Computer = lazy(screens.computer)
const People = lazy(screens.people)
const Match = lazy(screens.match)
const PlayLink = lazy(screens.play)
const Profile = lazy(screens.profile)
const Settings = lazy(screens.settings)
const Import = lazy(screens.import)
const Credits = lazy(screens.credits)
const Review = lazy(screens.review)
const GameScreen = lazy(screens.game)
const Learn = lazy(screens.learn)
const Setup = lazy(screens.setup)
const OwnMistakes = lazy(screens.own)
const Lesson = lazy(screens.lesson)
const Opening = lazy(screens.opening)
const FindSquare = lazy(screens.finder)

const ROUTES: readonly [RegExp, ComponentType][] = [
  [/^\/$/, Home],
  [/^\/board$/, BoardLook],
  [/^\/computer$/, Computer],
  [/^\/people$/, People],
  [/^\/match$/, Match],
  [/^\/play\/\w+$/, PlayLink],
  [/^\/game$/, GameScreen],
  [/^\/puzzles$/, Puzzles],
  [/^\/puzzles\/daily$/, DailyPuzzle],
  [/^\/puzzles\/rated$/, RatedPuzzles],
  [/^\/puzzles\/rush$/, PuzzleRush],
  [/^\/puzzles\/streak$/, PuzzleStreak],
  [/^\/puzzles\/mistakes$/, MistakePuzzles],
  [/^\/puzzles\/own$/, OwnMistakes],
  [/^\/puzzles\/mixed\/\w+$/, MixedPuzzles],
  [/^\/puzzles\/theme\/\w+$/, ThemePuzzles],
  [/^\/learn(\/(openings|endings|squares))?$/, Learn],
  [/^\/learn\/lesson\/[\w-]+$/, Lesson],
  [/^\/learn\/opening\/[\w-]+(\/[\w-]+)?$/, Opening],
  [/^\/learn\/find\/[wb]$/, FindSquare],
  [/^\/explore$/, Explore],
  [/^\/setup$/, Setup],
  [/^\/review\/[\w-]+$/, Review],
  [/^\/profile(\/(stats(\/(moves|rating|puzzles))?|trophies|games))?$/, Profile],
  [/^\/settings$/, Settings],
  [/^\/import$/, Import],
  [/^\/credits$/, Credits],
]

const NotFound = () => {
  useEffect(() => navigate('/', { replace: true }), [])
  return null
}

/** Shows a way out instead of a blank page if a screen ever crashes. */
class Boundary extends Component<{ path: string; children: ReactNode }, { failed: boolean; path: string }> {
  override state = { failed: false, path: this.props.path }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  static getDerivedStateFromProps(props: { path: string }, state: { failed: boolean; path: string }) {
    return props.path === state.path ? null : { failed: false, path: props.path }
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page" data-narrow="">
        <div className="loading">
          <div className="stack box" style={{ textAlign: 'center' }}>
            <h1>This page didn't load</h1>
            <p>Check your connection, then reload. Your games are saved on this device.</p>
            <button type="button" className="btn" data-kind="primary" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        </div>
      </main>
    )
  }
}

const Announcer = () => {
  const { text, count } = useAnnouncement()
  // Alternating between two regions makes screen readers repeat a message that hasn't changed.
  return (
    <div className="visually-hidden">
      <div aria-live="polite">{count % 2 ? text : ''}</div>
      <div aria-live="polite">{count % 2 ? '' : text}</div>
    </div>
  )
}

const Toast = () => {
  const toast = useToasts((state) => state.toast)
  return toast ? (
    <div className="toast screws" key={toast.id} aria-hidden="true">
      {toast.text}
    </div>
  ) : null
}

export const App = () => {
  const path = usePath()
  const Screen = ROUTES.find(([pattern]) => pattern.test(path))?.[1] ?? NotFound

  useEffect(readNote, [])
  // Once the first screen has settled, fetch the others and wake the engine, so the next tap is instant.
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const load of Object.values(screens)) load().catch(() => {})
      import('./engine/engine.ts').then((module) => module.warmUpEngine()).catch(() => {})
      if (useSettings.getState().view3d) import('./board3d/Board3D.tsx').catch(() => {})
      const account = readJson<{ ended?: boolean }>('boxwood.account')
      if (account && !account.ended) import('./online/sync.ts').then((module) => module.startSync()).catch(() => {})
    }, 1200)
    const later = setTimeout(startOffline, 4000)
    return () => {
      clearTimeout(timer)
      clearTimeout(later)
    }
  }, [])

  return (
    <Boundary path={path}>
      <Room path={path} />
      <Suspense fallback={<div className="loading" role="status" aria-label="Loading" />}>
        <Screen />
      </Suspense>
      <Announcer />
      <Toast />
    </Boundary>
  )
}
