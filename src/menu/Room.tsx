import { useEffect, useRef, useState } from 'react'
import { tintBrowser, useDark } from '../state/theme-store.ts'
import './room.css'
import './soft-scenes.css'

/** `title` shows the table, `menu` moves the camera in close, and `away` is for boards, which have a table of their own. */
type View = 'title' | 'menu' | 'away'

const AWAY = /^\/(game|explore|setup|review|puzzles\/(daily|rated|theme|mixed)|learn\/(lesson|find|opening\/[^/]+\/))/
const viewOf = (path: string): View => (path === '/' ? 'title' : AWAY.test(path) ? 'away' : 'menu')

const DUST = 16

/** The room behind the menus: one table that stays in place while the menus come and go. */
export const Room = ({ path }: { path: string }) => {
  const dark = useDark((state) => state.dark)
  const view = viewOf(path)
  const room = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(view === 'title')
  if (view === 'title' && !ready) setReady(true)

  useEffect(() => {
    document.documentElement.dataset['room'] = view
    tintBrowser()
  }, [view, dark])

  // With a mouse, the table shifts a little as you look around.
  useEffect(() => {
    if (view === 'away' || !matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return
    const element = room.current
    if (!element) return
    const goal = { x: 0, y: 0 }
    const now = { x: 0, y: 0 }
    let frame = 0
    const step = () => {
      now.x += (goal.x - now.x) * 0.07
      now.y += (goal.y - now.y) * 0.07
      element.style.setProperty('--look-x', now.x.toFixed(4))
      element.style.setProperty('--look-y', now.y.toFixed(4))
      frame = Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.002 ? requestAnimationFrame(step) : 0
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      goal.x = event.clientX / innerWidth - 0.5
      goal.y = event.clientY / innerHeight - 0.5
      if (!frame) frame = requestAnimationFrame(step)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(frame)
    }
  }, [view])

  const time = dark ? 'night' : 'day'
  return (
    <div className="room" data-view={view} data-time={time} aria-hidden="true" ref={room}>
      <div className="room-camera">
        <div className="soft room-tall" data-scene={`tall-${time}`} />
        <div className="soft room-wide" data-scene={`wide-${time}`} />
        {ready && (
          <picture key={time}>
            <source media="(min-aspect-ratio: 1/1)" srcSet={`/menu/wide-${time}.webp`} width={2048} height={1280} />
            <img
              className="room-scene"
              src={`/menu/tall-${time}.webp`}
              width={960}
              height={1920}
              alt=""
              fetchPriority="high"
              decoding="async"
              draggable={false}
            />
          </picture>
        )}
        <div className="soft room-near room-tall" data-scene={`tall-${time}`} />
        <div className="soft room-near room-wide" data-scene={`wide-${time}`} />
      </div>
      <div className="room-veil" />
      {ready && (
        <div className="dust">
          {Array.from({ length: DUST }, (_, index) => (
            <i key={index} />
          ))}
        </div>
      )}
    </div>
  )
}
