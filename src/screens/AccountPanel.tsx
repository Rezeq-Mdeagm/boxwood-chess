import { Eye, EyeOff, Pencil } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { forgetAccount, useAccount, useSaved } from '../online/account-state.ts'
import { PASSWORD_MIN, USERNAME, changePassword, deleteAccount, passwordProblem, register, signIn, signOut, tidyUsername } from '../online/account.ts'
import { hasServer } from '../online/client.ts'
import { useIdentity } from '../online/identity.ts'
import { navigate } from '../router.tsx'
import { usePhoto } from '../social/photo.ts'
import { useSettings } from '../state/settings.ts'
import { Picture } from '../ui/Picture.tsx'
import { PictureSheet } from './PictureSheet.tsx'
import { leaveNote, showToast } from '../state/announce.ts'
import { Button, ConfirmButton, Sheet } from '../ui/controls.tsx'

type Task = 'register' | 'sign-in' | 'manage' | 'password' | 'leave'

const TITLES: Record<Task, string> = { register: 'Create an account', 'sign-in': 'Sign in', manage: 'Your account', password: 'Change password', leave: 'Sign out?' }

const SAVED = {
  unknown: 'Your settings, puzzles and saved games follow you to any device you sign in on.',
  saved: 'Everything on this device is saved in your account.',
  waiting: "Your latest changes aren't in your account yet. They go there by themselves as soon as the server answers.",
}

const joined = (at: number) => `Joined ${new Date(at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`

/** Who you are here: your picture and name, and the account, if there is one. None of it is needed to play. */
export const AccountPanel = () => {
  const { username, ended } = useAccount()
  const saved = useSaved((state) => state.state)
  const [task, setTask] = useState<Task | null>(null)
  const [choosing, setChoosing] = useState(false)
  const { avatar, name } = useSettings()
  const photo = usePhoto((state) => state.photo)
  const me = useIdentity((state) => state.me)
  const signedIn = username !== null && !ended
  const close = () => setTask(null)
  return (
    <section className="account" aria-labelledby="account-title">
      <button type="button" className="picture-button" aria-label="Change your picture" title="Change your picture" onClick={() => setChoosing(true)}>
        <Picture avatar={avatar} photo={photo?.image} size={88} />
        <Pencil aria-hidden="true" />
      </button>
      <PictureSheet open={choosing} onClose={() => setChoosing(false)} />
      <div>
        <h2 id="account-title">{signedIn ? username : ended ? "You've been signed out" : name || 'Playing as a guest'}</h2>
        {signedIn && me?.username === username && <p className="account-joined">{joined(me.joined)}</p>}
        <p className="muted">
          {signedIn
            ? SAVED[saved]
            : ended
              ? `Sign in to ${username} again to keep saving to your account. Nothing on this device is lost.`
              : hasServer
                ? "Everything is saved on this device. With an account, it's on your other devices too, and you can add friends."
                : 'Everything is saved on this device.'}
        </p>
      </div>
      {hasServer && <div className="row">
        {signedIn ? (
          <>
            <Button onClick={() => setTask('manage')}>Manage account</Button>
            <Button onClick={() => navigate(`/player/${username}`)}>Your page</Button>
          </>
        ) : ended ? (
          <>
            <Button kind="primary" onClick={() => setTask('sign-in')}>
              Sign in again
            </Button>
            <Button onClick={forgetAccount}>Stay a guest</Button>
          </>
        ) : (
          <>
            <Button kind="primary" onClick={() => setTask('register')}>
              Create an account
            </Button>
            <Button onClick={() => setTask('sign-in')}>Sign in</Button>
          </>
        )}
      </div>}
      <Sheet title={task ? TITLES[task] : ''} open={task !== null} onClose={close}>
        {task === 'manage' ? (
          <Manage username={username ?? ''} onPick={setTask} onClose={close} />
        ) : task === 'leave' ? (
          <Leave onClose={close} />
        ) : task === 'password' ? (
          <PasswordForm onDone={close} />
        ) : (
          task && <AccountForm key={task} mode={task} name={username ?? ''} onSwitch={() => setTask(task === 'register' ? 'sign-in' : 'register')} onDone={close} />
        )}
      </Sheet>
    </section>
  )
}

const Manage = ({ username, onPick, onClose }: { username: string; onPick: (task: Task) => void; onClose: () => void }) => {
  const erase = async () => {
    try {
      await deleteAccount()
      showToast('Account deleted. Your games are still on this device.')
    } catch (error) {
      showToast((error as Error).message)
    }
    onClose()
  }
  return (
    <div className="stack">
      <p>
        You're signed in as <strong>{username}</strong>.
      </p>
      <Button wide onClick={() => onPick('password')}>
        Change password
      </Button>
      <Button wide onClick={() => onPick('leave')}>
        Sign out
      </Button>
      <ConfirmButton confirm="Delete it for good? Tap again" onConfirm={() => void erase()}>
        Delete account
      </ConfirmButton>
    </div>
  )
}

/** The account's games leave this device, but only after they are safe on the server. */
const Leave = ({ onClose }: { onClose: () => void }) => {
  const [state, setState] = useState<'asking' | 'busy' | 'offline'>('asking')
  const leave = async (keep: boolean) => {
    setState('busy')
    const done = await signOut(keep).catch(() => false)
    if (!done) return setState('offline')
    if (keep) {
      showToast('Signed out. Your games are still on this device.')
      return onClose()
    }
    // A fresh start, so nothing of the account stays in memory either.
    leaveNote('Signed out. Your games are safe in your account.')
    location.reload()
  }
  return (
    <div className="stack">
      <p role="status">
        {state === 'offline'
          ? "Your account can't be reached, so your latest changes aren't saved there yet. If you sign out anyway, everything stays on this device."
          : 'Your games and progress are safe in your account and come back when you sign in. This device starts fresh as a guest.'}
      </p>
      <Button kind="primary" size="large" wide disabled={state === 'busy'} onClick={() => void leave(false)}>
        {state === 'busy' ? 'Saving everything first' : state === 'offline' ? 'Try again' : 'Sign out'}
      </Button>
      {state === 'offline' ? (
        <Button kind="quiet" wide onClick={() => void leave(true)}>
          Sign out and keep everything here
        </Button>
      ) : (
        <Button kind="quiet" wide disabled={state === 'busy'} onClick={onClose}>
          Stay signed in
        </Button>
      )}
    </div>
  )
}

const PasswordField = ({ id, label, value, onChange, fresh, note }: { id: string; label: string; value: string; onChange: (value: string) => void; fresh: boolean; note?: string }) => {
  const [visible, setVisible] = useState(false)
  return (
    <div className="name-field">
      <label htmlFor={id}>{label}</label>
      <div className="password">
        <input
          id={id}
          className="text-input"
          type={visible ? 'text' : 'password'}
          value={value}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={72}
          aria-describedby={note ? `${id}-note` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" aria-label={visible ? 'Hide what I typed' : 'Show what I typed'} aria-pressed={visible} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </div>
      {note && (
        <small id={`${id}-note`} className="muted">
          {note}
        </small>
      )}
    </div>
  )
}

const Problem = ({ text }: { text: string }) => (
  <p role="alert" className={text ? 'form-problem' : 'visually-hidden'}>
    {text}
  </p>
)

export const AccountForm = ({ mode, name, onSwitch, onDone }: { mode: 'register' | 'sign-in'; name: string; onSwitch: () => void; onDone: () => void }) => {
  const [username, setUsername] = useState(name)
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useId()
  const creating = mode === 'register'
  useEffect(() => document.getElementById(name ? `${id}-password` : `${id}-name`)?.focus(), [id, name])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const wanted = username.trim()
    if (!USERNAME.test(wanted)) return setProblem('User names have 3 to 20 characters: a to z, numbers and _.')
    const wrong = passwordProblem(password)
    if (wrong) return setProblem(wrong)
    setBusy(true)
    setProblem('')
    try {
      const made = creating ? await register(wanted, password) : (await signIn(wanted, password), 'signed-in')
      showToast(made === 'created' ? 'Account created' : `Signed in as ${wanted}`)
      onDone()
    } catch (error) {
      setProblem((error as Error).message)
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={(event) => void submit(event)}>
      <div className="name-field">
        <label htmlFor={`${id}-name`}>User name</label>
        <input
          id={`${id}-name`}
          className="text-input"
          value={username}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          aria-describedby={creating ? `${id}-rule` : undefined}
          onChange={(event) => setUsername(tidyUsername(event.target.value))}
        />
        {creating && (
          <small id={`${id}-rule`} className="muted">
            3 to 20 characters: a to z, numbers and _. Other players see it.
          </small>
        )}
      </div>
      <PasswordField
        id={`${id}-password`}
        label="Password"
        value={password}
        onChange={setPassword}
        fresh={creating}
        {...(creating ? { note: `At least ${PASSWORD_MIN} characters. There is no email address, so a forgotten password can't be sent to you. Keep it somewhere safe.` } : {})}
      />
      {creating && <p className="muted small">Your statistics are open to other players at first. Under Friends you choose who sees them.</p>}
      <Problem text={problem} />
      <Button type="submit" kind="primary" size="large" wide disabled={busy}>
        {busy ? 'One moment' : creating ? 'Create account' : 'Sign in'}
      </Button>
      <Button kind="quiet" wide onClick={onSwitch}>
        {creating ? 'I have an account already' : 'Create an account instead'}
      </Button>
    </form>
  )
}

/** Also the way out for a forgotten password, on any device that is still signed in. */
const PasswordForm = ({ onDone }: { onDone: () => void }) => {
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useId()
  useEffect(() => document.getElementById(`${id}-new`)?.focus(), [id])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const wrong = passwordProblem(password)
    if (wrong) return setProblem(wrong)
    setBusy(true)
    setProblem('')
    try {
      await changePassword(password)
      showToast('Password changed')
      onDone()
    } catch (error) {
      setProblem((error as Error).message)
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={(event) => void submit(event)}>
      <PasswordField
        id={`${id}-new`}
        label="New password"
        value={password}
        onChange={setPassword}
        fresh
        note={`At least ${PASSWORD_MIN} characters. Your other devices will ask for it the next time you use them.`}
      />
      <Problem text={problem} />
      <Button type="submit" kind="primary" size="large" wide disabled={busy}>
        {busy ? 'One moment' : 'Save the new password'}
      </Button>
    </form>
  )
}
