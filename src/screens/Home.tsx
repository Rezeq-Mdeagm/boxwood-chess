import { Suspense, lazy, useMemo, useRef } from 'react'
import { BoardIcon, FriendsIcon, NextIcon, PlayerIcon, PodiumIcon, SettingsIcon } from '../menu/icons.tsx'
import { useArrowKeys } from '../menu/use-arrow-keys.ts'
import { readResume } from '../online/resume.ts'
import { Link } from '../router.tsx'
import { useNews } from '../social/news.ts'
import { readCurrent } from '../state/archive.ts'
import './home.css'

/** Comes a moment after the menu, so it never holds it up. */
const TodayPlate = lazy(() => import('../progress/TodayPlate.tsx').then((module) => ({ default: module.TodayPlate })))

const MODES = [
  { to: '/computer', title: 'Play the computer', note: 'Eight opponents to choose from', art: 'computer', width: 230, height: 296 },
  { to: '/people', title: 'Play people', note: 'Quick match or invite friends', art: 'people', width: 330, height: 385 },
  { to: '/face-to-face', title: 'Face to face', note: 'Two players, one device', art: 'facing', width: 300, height: 263 },
  { to: '/puzzles', title: 'Puzzles', note: "Today's puzzle and 20,000 more", art: 'puzzles', width: 170, height: 369 },
  { to: '/learn', title: 'Learn', note: 'Lessons, openings and endings', art: 'learn', width: 290, height: 281 },
] as const

const DOCK = [
  { to: '/board', label: 'Board and pieces', short: 'Board', Icon: BoardIcon },
  { to: '/friends', label: 'Friends', short: 'Friends', Icon: FriendsIcon },
  { to: '/leaders', label: 'Leaders', short: 'Leaders', Icon: PodiumIcon },
  { to: '/profile', label: 'Profile', short: 'Profile', Icon: PlayerIcon },
  { to: '/settings', label: 'Settings', short: 'Settings', Icon: SettingsIcon },
] as const

export const Home = () => {
  const current = useMemo(readCurrent, [])
  const online = useMemo(readResume, [])
  const unfinished = current && !current.outcome && current.ply > 0 ? current : null
  const news = useNews()
  const menu = useRef<HTMLDivElement>(null)
  useArrowKeys(menu)
  return (
    <main className="title" ref={menu}>
      <h1 className="title-logo">
        <img src="/menu/logo.webp" width={1128} height={353} alt="Boxwood" fetchPriority="high" draggable={false} />
      </h1>
      <Suspense fallback={null}>
        <TodayPlate />
      </Suspense>
      <div className="title-menu">
        {online ? (
          <Link className="resume plank" data-gold="" to={`/play/${online.code}`}>
            <strong>{online.waiting ? 'Return to your invitation' : 'Return to your online game'}</strong>
            <NextIcon />
          </Link>
        ) : unfinished ? (
          <Link className="resume plank" data-gold="" to="/game">
            <strong>Continue your game</strong>
            <span>
              {unfinished.mode === 'computer' ? `Level ${unfinished.level}` : 'Face to face'}, move {Math.ceil(unfinished.ply / 2)}
            </span>
            <NextIcon />
          </Link>
        ) : null}
        {MODES.map((mode) => (
          <Link key={mode.to} to={mode.to} className="mode plank" data-mode={mode.art}>
            <span className="mode-art" aria-hidden="true">
              <img src={`/menu/${mode.art}.webp`} width={mode.width} height={mode.height} alt="" draggable={false} />
            </span>
            <span className="mode-text">
              <strong>{mode.title}</strong>
              <span>{mode.note}</span>
            </span>
          </Link>
        ))}
      </div>
      <nav className="dock" aria-label="Friends, board and profile">
        {DOCK.map(({ to, label, short, Icon }) => {
          const waiting = to === '/friends' && news.count > 0
          return (
            <Link key={to} className="dock-item" to={to} aria-label={waiting ? `${label}, ${news.words}` : label} title={label}>
              <span className="icon-btn" aria-hidden="true">
                <Icon />
              </span>
              <span aria-hidden="true">{short}</span>
              {waiting && (
                <b className="news-pin" aria-hidden="true">
                  {news.count > 9 ? '9+' : news.count}
                </b>
              )}
            </Link>
          )
        })}
      </nav>
    </main>
  )
}
