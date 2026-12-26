import { Component, Suspense, lazy, useEffect } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { navigate, usePath } from './router.tsx'
import { Home } from './screens/Home.tsx'
import { useAnnouncement, useToasts } from './state/announce.ts'

const screens = {
  people: () => import('./screens/People.tsx').then((module) => ({ default: module.People })),
  game: () => import('./screens/GameScreen.tsx').then((module) => ({ default: module.GameScreen })),
}

const People = lazy(screens.people)
const GameScreen = lazy(screens.game)

const ROUTES: readonly [RegExp, ComponentType][] = [
  [/^\/$/, Home],
  [/^\/people$/, People],
  [/^\/game$/, GameScreen],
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
          <div className="stack" style={{ textAlign: 'center' }}>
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
    <div className="toast" key={toast.id} aria-hidden="true">
      {toast.text}
    </div>
  ) : null
}

export const App = () => {
  const path = usePath()
  const Screen = ROUTES.find(([pattern]) => pattern.test(path))?.[1] ?? NotFound

  // Fetch the other screens once the first one has settled, so the next tap is instant.
  useEffect(() => {
    const timer = setTimeout(() => Object.values(screens).forEach((load) => void load().catch(() => {})), 1800)
    return () => clearTimeout(timer)
  }, [])

  return (
    <Boundary path={path}>
      <Suspense fallback={<div className="loading" role="status" aria-label="Loading" />}>
        <Screen />
      </Suspense>
      <Announcer />
      <Toast />
    </Boundary>
  )
}
