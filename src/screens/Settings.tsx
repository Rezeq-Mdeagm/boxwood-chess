import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { downloadAll, savedShare } from '../puzzles/library.ts'
import { Link } from '../router.tsx'
import { playSound } from '../sound/play.ts'
import { useSettings } from '../state/settings.ts'
import type { Look, Pace } from '../state/settings.ts'
import { Button, Choices, ConfirmButton, PageHead, Switch } from '../ui/controls.tsx'
import { NameField } from '../ui/NameField.tsx'
import './people.css'
import './profile.css'

const LOOKS: readonly { value: Look; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]
const PACES: readonly { value: Pace; label: string }[] = [
  { value: 'natural', label: 'Natural' },
  { value: 'instant', label: 'Instant' },
]

export const Settings = () => {
  const settings = useSettings()
  const { set } = settings
  const canVibrate = typeof navigator.vibrate === 'function'
  return (
    <main className="page" data-narrow="">
      <PageHead title="Settings" />
      <div className="settings">
        <section>
          <NameField note="Other players see this name." />
        </section>
        <section aria-labelledby="set-look">
          <h2 id="set-look">Look</h2>
          <Choices legend="Light or dark" options={LOOKS} value={settings.look} onChange={(look) => set({ look })} />
          <Switch label="3D board" note="You can also switch during a game" checked={settings.view3d} onChange={(view3d) => set({ view3d })} />
          <Link className="settings-link" to="/board">
            Board, pieces and colors
            <ChevronRight aria-hidden="true" />
          </Link>
        </section>
        <section aria-labelledby="set-sound">
          <h2 id="set-sound">Sound</h2>
          <Switch label="Sounds" checked={!settings.muted} onChange={(on) => set({ muted: !on })} />
          <div className="field">
            <label className="field-label" htmlFor="volume">
              Volume
            </label>
            <input
              id="volume"
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.volume * 100)}
              disabled={settings.muted}
              aria-valuetext={`${Math.round(settings.volume * 100)} percent`}
              onChange={(event) => set({ volume: Number(event.target.value) / 100 })}
              onPointerUp={() => playSound('move')}
              onKeyUp={() => playSound('move')}
            />
          </div>
          {canVibrate && (
            <Switch label="Vibration" note="A light tap with each move" checked={settings.vibration} onChange={(vibration) => set({ vibration })} />
          )}
        </section>
        <section aria-labelledby="set-play">
          <h2 id="set-play">During a game</h2>
          <Choices legend="Pace of the computer" options={PACES} value={settings.pace} onChange={(pace) => set({ pace })} />
          <Switch
            label="Evaluation bar"
            note="Shows who is ahead. It is always off in online games."
            checked={settings.evalBar}
            onChange={(evalBar) => set({ evalBar })}
          />
          <Switch
            label="Turn the board after each move"
            note="For two players on one device"
            checked={settings.turnBoard}
            onChange={(turnBoard) => set({ turnBoard })}
          />
        </section>
        <Offline />
        <section aria-labelledby="set-about">
          <h2 id="set-about">About</h2>
          <Link className="settings-link" to="/credits">
            Credits and licenses
            <ChevronRight aria-hidden="true" />
          </Link>
          <ConfirmButton confirm="Erase games, puzzles and settings here? Tap again" onConfirm={() => void eraseAll()}>
            Erase everything on this device
          </ConfirmButton>
        </section>
      </div>
    </main>
  )
}

const Offline = () => {
  const [share, setShare] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    void savedShare().then(setShare)
  }, [])
  const download = async () => {
    setBusy(true)
    setProblem('')
    try {
      await downloadAll(setShare)
    } catch {
      setProblem("The download stopped. Check your connection, then try again. What's saved so far is kept.")
    }
    setBusy(false)
  }
  if (share === null) return null
  return (
    <section aria-labelledby="set-offline">
      <h2 id="set-offline">Without internet</h2>
      <p className="muted">
        Games against the computer and on this device work offline. So do the puzzles that are saved here.
      </p>
      {busy ? (
        <label className="field">
          <span className="field-label">Saving puzzles, {Math.round(share * 100)}%</span>
          <progress className="progress" max={1} value={share} />
        </label>
      ) : share >= 1 ? (
        <p>
          <strong>All 20,500 puzzles are saved on this device.</strong>
        </p>
      ) : (
        <Button onClick={() => void download()}>Save all puzzles (3 MB)</Button>
      )}
      {problem && (
        <p role="alert" className="form-problem">
          {problem}
        </p>
      )}
    </section>
  )
}

const eraseAll = async () => {
  const { savedAccount, signOut } = await import('../online/account.ts')
  if (savedAccount()) await signOut().catch(() => {})
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('boxwood.')) localStorage.removeItem(key)
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase('boxwood')
      request.onsuccess = request.onerror = request.onblocked = () => resolve()
    })
  } finally {
    location.assign('/')
  }
}
