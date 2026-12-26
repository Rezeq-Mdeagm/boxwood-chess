import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { PASSWORD_MIN, USERNAME, deleteAccount, register, savedAccount, signIn, signOut } from '../online/account.ts'
import { hasServer } from '../online/client.ts'
import { useIdentity } from '../online/identity.ts'
import { showToast } from '../state/announce.ts'
import { Button, ConfirmButton, Sheet } from '../ui/controls.tsx'

type Mode = 'register' | 'sign-in'

/** Creating an account, signing in and out, and deleting it again. None of it is needed to play. */
export const AccountPanel = () => {
  const me = useIdentity((state) => state.me)
  const [name, setName] = useState(savedAccount)
  const [mode, setMode] = useState<Mode | null>(null)
  const [busy, setBusy] = useState(false)
  const username = me?.username ?? name
  if (!hasServer) return null

  const leave = async (action: () => Promise<void>, message: string) => {
    setBusy(true)
    try {
      await action()
      setName(null)
      showToast(message)
    } catch (error) {
      showToast((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="account" aria-labelledby="account-title">
      {username ? (
        <>
          <div>
            <h2 id="account-title">{username}</h2>
            <p className="muted">Your settings, puzzles and saved games follow you to any device you sign in on.</p>
          </div>
          <div className="row">
            <Button disabled={busy} onClick={() => void leave(signOut, 'Signed out. Your games are still on this device.')}>
              Sign out
            </Button>
            <ConfirmButton confirm="Delete it for good? Tap again" onConfirm={() => void leave(deleteAccount, 'Account deleted')}>
              Delete account
            </ConfirmButton>
          </div>
        </>
      ) : (
        <>
          <div>
            <h2 id="account-title">Playing as a guest</h2>
            <p className="muted">Everything is saved on this device. With an account, it's on your other devices too.</p>
          </div>
          <div className="row">
            <Button kind="primary" onClick={() => setMode('register')}>
              Create an account
            </Button>
            <Button onClick={() => setMode('sign-in')}>Sign in</Button>
          </div>
        </>
      )}
      <Sheet title={mode === 'register' ? 'Create an account' : 'Sign in'} open={mode !== null} onClose={() => setMode(null)}>
        {mode && (
          <AccountForm
            key={mode}
            mode={mode}
            onSwitch={() => setMode(mode === 'register' ? 'sign-in' : 'register')}
            onDone={(done) => {
              setMode(null)
              setName(done)
              showToast(mode === 'register' ? 'Account created' : 'Signed in')
            }}
          />
        )}
      </Sheet>
    </section>
  )
}

const AccountForm = ({ mode, onSwitch, onDone }: { mode: Mode; onSwitch: () => void; onDone: (username: string) => void }) => {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useId()
  const creating = mode === 'register'
  useEffect(() => document.getElementById(`${id}-name`)?.focus(), [id])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const name = username.trim().toLowerCase()
    if (!USERNAME.test(name)) return setProblem('User names have 3 to 20 letters, numbers or underscores.')
    if (password.length < PASSWORD_MIN) return setProblem(`Passwords have at least ${PASSWORD_MIN} characters.`)
    setBusy(true)
    setProblem('')
    try {
      await (creating ? register(name, password) : signIn(name, password))
      onDone(name)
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
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>
      <div className="name-field">
        <label htmlFor={`${id}-password`}>Password</label>
        <div className="password">
          <input
            id={`${id}-password`}
            className="text-input"
            type={visible ? 'text' : 'password'}
            value={password}
            autoComplete={creating ? 'new-password' : 'current-password'}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={72}
            aria-describedby={creating ? `${id}-note` : undefined}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button type="button" aria-label={visible ? 'Hide what I typed' : 'Show what I typed'} aria-pressed={visible} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
        </div>
        {creating && (
          <small id={`${id}-note`} className="muted">
            There is no email address, so a forgotten password can't be reset. Keep it somewhere safe.
          </small>
        )}
      </div>
      <p role="alert" className={problem ? 'form-problem' : 'visually-hidden'}>
        {problem}
      </p>
      <Button type="submit" kind="primary" size="large" wide disabled={busy}>
        {busy ? 'One moment' : creating ? 'Create account' : 'Sign in'}
      </Button>
      <Button kind="quiet" wide onClick={onSwitch}>
        {creating ? 'I have an account already' : 'Create an account instead'}
      </Button>
    </form>
  )
}
