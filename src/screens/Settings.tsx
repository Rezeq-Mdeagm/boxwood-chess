import { useEffect, useState } from 'react'
import { NextIcon } from '../menu/icons.tsx'
import { downloadAll, loadIndex, savedShare } from '../puzzles/library.ts'
import type { PuzzleIndex } from '../puzzles/library.ts'
import { Link } from '../router.tsx'
import { playSound } from '../sound/play.ts'
import { useSettings } from '../state/settings.ts'
import { readJson } from '../state/storage.ts'
import type { Look, Pace } from '../state/settings.ts'
import { Box, Button, Choices, ConfirmButton, PageHead, Slider, Switch } from '../ui/controls.tsx'
import { NameField } from '../ui/NameField.tsx'
import { Seats } from '../ui/Seats.tsx'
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
    <main className="page">
      <PageHead title="Settings" />
      <div className="settings">
        <Box role="group" aria-labelledby="set-look">
          <h2 id="set-look">Look</h2>
          <Choices legend="Light or dark" options={LOOKS} value={settings.look} onChange={(look) => set({ look })} />
          <Switch label="3D board" note="You can also switch during a game" checked={settings.view3d} onChange={(view3d) => set({ view3d })} />
          <Link className="btn settings-link" to="/board">
            Board, pieces and colors
            <NextIcon />
          </Link>
        </Box>
        <Box role="group" aria-labelledby="set-sound">
          <h2 id="set-sound">Sound</h2>
          <Switch label="Sounds" checked={!settings.muted} onChange={(on) => set({ muted: !on })} />
          <div className="field">
            <label className="field-label" htmlFor="volume">
              Volume
            </label>
            <Slider
              id="volume"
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
        </Box>
        <Box role="group" aria-labelledby="set-play">
          <h2 id="set-play">During a game</h2>
          <Choices legend="Pace of the computer" options={PACES} value={settings.pace} onChange={(pace) => set({ pace })} />
          <Switch
            label="Evaluation bar"
            note="Shows who is ahead. It is always off in online games."
            checked={settings.evalBar}
            onChange={(evalBar) => set({ evalBar })}
          />
          <Switch
            label="Review finished games by themselves"
            note="Takes about 20 seconds in the background. Your statistics count every kind of move that way."
            checked={settings.reviewGames}
            onChange={(reviewGames) => set({ reviewGames })}
          />
          <Seats legend="Face to face: how you sit" />
        </Box>
        <Offline />
        <Box role="group" aria-labelledby="set-about">
          <h2 id="set-about">You and this device</h2>
          <NameField note="Other players see this name." />
          <Link className="btn settings-link" to="/credits">
            Credits and licenses
            <NextIcon />
          </Link>
          <ConfirmButton confirm="Erase games, puzzles and settings here? Tap again" onConfirm={() => void eraseAll()}>
            Erase everything on this device
          </ConfirmButton>
        </Box>
      </div>
    </main>
  )
}

const Offline = () => {
  const [share, setShare] = useState<number | null>(null)
  const [pack, setPack] = useState<PuzzleIndex | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    void savedShare().then(setShare)
    loadIndex().then(setPack, () => {})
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
  if (share === null || !pack) return null
  return (
    <Box role="group" aria-labelledby="set-offline">
      <h2 id="set-offline">Without internet</h2>
      <p className="muted">
        Games against the computer and face to face work offline. So do the puzzles that are saved here.
      </p>
      {busy ? (
        <label className="field">
          <span className="field-label">Saving puzzles, {Math.round(share * 100)}%</span>
          <progress className="progress" max={1} value={share} />
        </label>
      ) : share >= 1 ? (
        <p>
          <strong>All {(pack.total + pack.daily).toLocaleString('en-US')} puzzles are saved on this device.</strong>
        </p>
      ) : (
        <Button onClick={() => void download()}>Save all puzzles ({Math.ceil(pack.bytes / 1e6)} MB)</Button>
      )}
      {problem && (
        <p role="alert" className="form-problem">
          {problem}
        </p>
      )}
    </Box>
  )
}

const eraseAll = async () => {
  const { signOut } = await import('../online/account.ts')
  // The account keeps what it has. Only this device forgets.
  if (readJson('boxwood.account')) await signOut().then((done) => done || signOut(true)).catch(() => {})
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
