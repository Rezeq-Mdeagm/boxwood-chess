import { Component, Suspense, lazy, useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Room } from './menu/Room.tsx'
import { startOffline } from './offline.ts'
import { useAccount } from './online/account-state.ts'
import { navigate, usePath } from './router.tsx'
import { Home } from './screens/Home.tsx'
import { readNote, useAnnouncement, useToasts } from './state/announce.ts'
import { useSettings } from './state/settings.ts'
import { readJson } from './state/storage.ts'

/** Those that people open first come first, because they are fetched in this order. */
const screens = {
  computer: () => import('./screens/Computer.tsx').then((module) => ({ default: module.Computer })),
  game: () => import('./screens/GameScreen.tsx').then((module) => ({ default: module.GameScreen })),
  people: () => import('./screens/People.tsx').then((module) => ({ default: module.People })),
  face: () => import('./screens/FaceToFace.tsx').then((module) => ({ default: module.FaceToFace })),
  puzzles: () => import('./screens/Puzzles.tsx').then((module) => ({ default: module.Puzzles })),
  learn: () => import('./screens/Learn.tsx').then((module) => ({ default: module.Learn })),
  friends: () => import('./screens/Friends.tsx').then((module) => ({ default: module.Friends })),
  leaders: () => import('./screens/Leaderboard.tsx').then((module) => ({ default: module.Leaderboard })),
  profile: () => import('./screens/Profile.tsx').then((module) => ({ default: module.Profile })),
  look: () => import('./screens/BoardLook.tsx').then((module) => ({ default: module.BoardLook })),
  settings: () => import('./screens/Settings.tsx').then((module) => ({ default: module.Settings })),
  daily: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.DailyPuzzle })),
  rated: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.RatedPuzzles })),
  theme: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.ThemePuzzles })),
  lesson: () => import('./screens/Lesson.tsx').then((module) => ({ default: module.LessonScreen })),
  match: () => import('./screens/Match.tsx').then((module) => ({ default: module.Match })),
  play: () => import('./screens/PlayLink.tsx').then((module) => ({ default: module.PlayLink })),
  player: () => import('./screens/Player.tsx').then((module) => ({ default: module.Player })),
  review: () => import('./screens/Review.tsx').then((module) => ({ default: module.Review })),
  mixed: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.MixedPuzzles })),
  mistakes: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.MistakePuzzles })),
  rush: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.PuzzleRush })),
  streak: () => import('./screens/PuzzleModes.tsx').then((module) => ({ default: module.PuzzleStreak })),
  explore: () => import('./screens/Explore.tsx').then((module) => ({ default: module.Explore })),
  import: () => import('./screens/Import.tsx').then((module) => ({ default: module.Import })),
  credits: () => import('./screens/Credits.tsx').then((module) => ({ default: module.Credits })),
  opening: () => import('./screens/Opening.tsx').then((module) => ({ default: module.OpeningScreen })),
  finder: () => import('./screens/FindSquare.tsx').then((module) => ({ default: module.FindSquare })),
  own: () => import('./screens/OwnMistakes.tsx').then((module) => ({ default: module.OwnMistakes })),
  setup: () => import('./screens/Setup.tsx').then((module) => ({ default: module.Setup })),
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
const FaceToFace = lazy(screens.face)
const Match = lazy(screens.match)
const PlayLink = lazy(screens.play)
const Friends = lazy(screens.friends)
const Leaderboard = lazy(screens.leaders)
const Player = lazy(screens.player)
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

/** Friends and their challenges. If it can't be loaded, for example offline, the rest of the app doesn't mind. */
const SocialBar = lazy(() =>
  import('./social/SocialBar.tsx').then(
    (module): { default: ComponentType<{ path: string }> } => ({ default: module.SocialBar }),
    () => ({ default: () => null }),
  ),
)

const ROUTES: readonly [RegExp, ComponentType][] = [
  [/^\/$/, Home],
  [/^\/board$/, BoardLook],
  [/^\/computer$/, Computer],
  [/^\/people$/, People],
  [/^\/face-to-face$/, FaceToFace],
  [/^\/match$/, Match],
  [/^\/play\/\w+$/, PlayLink],
  [/^\/game$/, GameScreen],
  [/^\/friends(\/find)?$/, Friends],
  // The leaderboard used to be a part of the friends page. That address still works.
  [/^\/(friends\/)?leaders$/, Leaderboard],
  [/^\/player\/\w{3,20}(\/(results|moves|rating|puzzles))?$/, Player],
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

/** Fetches the other pages a few at a time, in moments when nothing else goes on, so that no tap has to wait for it. */
const fetchScreens = async () => {
  const all = Object.values(screens)
  for (let index = 0; index < all.length; index += 4) {
    await Promise.all(all.slice(index, index + 4).map((load) => load().catch(() => {})))
    await new Promise<void>((resolve) => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 400 })
      else setTimeout(resolve, 40)
    })
  }
}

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

  const signedIn = useAccount((state) => state.username !== null && !state.ended)
  // Pages about other players need this at once. Everywhere else it waits until the first screen has settled.
  const [settled, setSettled] = useState(false)
  const social = signedIn && (settled || /^\/(friends|leaders|people|player)\b/.test(path))

  useEffect(readNote, [])
  // Once the first screen has settled, fetch the others and wake the engine, so the next tap is instant.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(true)
      void fetchScreens()
      import('./engine/engine.ts').then((module) => module.warmUpEngine()).catch(() => {})
      if (useSettings.getState().view3d) import('./board3d/Board3D.tsx').catch(() => {})
      const account = readJson<{ ended?: boolean }>('boxwood.account')
      if (account && !account.ended) import('./online/sync.ts').then((module) => module.startSync()).catch(() => {})
    }, 1200)
    const later = setTimeout(() => {
      startOffline()
      // After an update there may be puzzles of an older pack left.
      import('./puzzles/library.ts').then((library) => library.renewSaved()).catch(() => {})
      // The app may have been closed before the last game was reviewed.
      import('./review/queue.ts').then((queue) => queue.reviewLatest(86_400_000)).catch(() => {})
    }, 4000)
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
      {social && (
        <Suspense fallback={null}>
          <SocialBar path={path} />
        </Suspense>
      )}
      <Announcer />
      <Toast />
    </Boundary>
  )
}
