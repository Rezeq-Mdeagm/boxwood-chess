import { Check, Copy, Share2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { cleanCode, colorName, controlLabel, controlOf, opposite } from '../core/index.ts'
import type { GameRow } from '../core/index.ts'
import { OnlineError, hasServer, look, play } from '../online/client.ts'
import type { Invite } from '../online/client.ts'
import { shareName } from '../online/identity.ts'
import { closeOnline, openOnline, useOnline } from '../online/online-store.ts'
import { clearResume } from '../online/resume.ts'
import { navigate, usePath } from '../router.tsx'
import { showToast } from '../state/announce.ts'
import { Box, Button, ConfirmButton, PageHead } from '../ui/controls.tsx'
import { NameField } from '../ui/NameField.tsx'
import { QrCode } from '../ui/QrCode.tsx'
import { copyText } from '../ui/share.ts'
import { Versus } from '../ui/Versus.tsx'
import { OnlineGame } from './OnlineGame.tsx'
import './people.css'

const clockWords = (game: Pick<GameRow, 'initial_ms' | 'increment_ms'>): string => {
  const control = controlOf(game)
  return control ? `${controlLabel(control)} game` : 'Game without a clock'
}

/** One address for a whole online game: the invitation, joining, playing and coming back after a refresh. */
export const PlayLink = () => {
  const code = cleanCode(usePath().split('/')[2] ?? '')
  // A new code is a new game, so nothing carries over from the last one.
  return <Opened key={code} code={code} />
}

const Opened = ({ code }: { code: string }) => {
  const view = useOnline((state) => state.view)
  const [invite, setInvite] = useState<Invite | null>(null)
  const [problem, setProblem] = useState<string | null>(hasServer ? null : "Online play isn't set up in this copy of Boxwood.")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!hasServer) return
    let current = true
    look(code)
      .then((answer) => {
        if (!current) return
        if ('game' in answer) void openOnline(answer)
        else setInvite(answer.invite)
      })
      .catch((error: unknown) => {
        if (current) setProblem(error instanceof OnlineError ? error.message : "Can't reach the server. Check your connection.")
      })
    return () => {
      current = false
    }
  }, [code, attempt])
  useEffect(() => closeOnline, [])

  const join = useCallback(async () => {
    await shareName().catch(() => {})
    const answer = await play('join', { code })
    await openOnline(answer)
  }, [code])

  if (view && view.row.code === code) return view.row.status === 'waiting' ? <Waiting row={view.row} /> : <OnlineGame view={view} />
  if (problem) {
    return (
      <Notice title="This game didn't open" text={problem}>
        {hasServer && (
          <Button
            kind="primary"
            size="large"
            onClick={() => {
              setProblem(null)
              setAttempt(attempt + 1)
            }}
          >
            Try again
          </Button>
        )}
      </Notice>
    )
  }
  if (invite && !invite.open) return <Notice title="This game is taken" text="Two players are already in it. Ask your friend for a new link." />
  if (invite) return <Join invite={invite} onJoin={join} />
  return <div className="loading" role="status" aria-label="Loading the game" />
}

const Notice = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <main className="page" data-narrow="">
    <PageHead title={title} back="/" />
    <Box className="meet">
      <p>{text}</p>
      {children}
      <Button size="large" onClick={() => navigate('/people', { replace: true })}>
        Start a new game
      </Button>
    </Box>
  </main>
)

const Join = ({ invite, onJoin }: { invite: Invite; onJoin: () => Promise<void> }) => {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (busy) return
    setBusy(true)
    try {
      await onJoin()
    } catch (error) {
      showToast(error instanceof OnlineError ? error.message : "Can't reach the server. Check your connection.")
      setBusy(false)
    }
  }
  return (
    <main className="page" data-narrow="">
      <PageHead title="You're invited" back="/" />
      <form
        className="meet box"
        onSubmit={(event) => {
          event.preventDefault()
          void go()
        }}
      >
        <div>
          <h2>{invite.from ?? 'A friend'} wants to play chess</h2>
          <p className="muted">
            {clockWords(invite)}. You play {colorName(invite.color)}.
          </p>
        </div>
        <Versus mine={invite.color} theirs={opposite(invite.color)} />
        <NameField note="Optional. This is what your friend will see." />
        <Button type="submit" kind="primary" size="large" wide aria-busy={busy}>
          {busy ? 'Joining' : 'Play'}
        </Button>
      </form>
    </main>
  )
}

const Waiting = ({ row }: { row: GameRow }) => {
  const link = `${location.origin}/play/${row.code}`
  const [copied, setCopied] = useState(false)
  const mine = row.white ? 'White' : 'Black'
  const copy = async () => {
    const done = await copyText(link)
    setCopied(done)
    showToast(done ? 'Link copied' : 'Select the link and copy it')
  }
  const share = async () => {
    try {
      await navigator.share({ title: 'Chess on Boxwood', text: `Play chess with me (${clockWords(row).toLowerCase()})`, url: link })
    } catch {
      // Closed without choosing an app.
    }
  }
  const cancel = async () => {
    await play('cancel', { game: row.id }).catch(() => {})
    clearResume(row.code)
    navigate('/people', { replace: true })
  }
  return (
    <main className="page" data-meet="">
      <PageHead title="Invite a friend" back="/people" />
      <Box className="meet" data-split="">
        <div className="stack">
          <h2>Send this link</h2>
          <input className="text-input meet-link" readOnly value={link} aria-label="Game link" onFocus={(event) => event.target.select()} />
          <div className="meet-actions">
            <Button kind="primary" onClick={() => void copy()}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            {typeof navigator.share === 'function' && (
              <Button onClick={() => void share()}>
                <Share2 aria-hidden="true" />
                Share
              </Button>
            )}
          </div>
        </div>
        <div className="meet-qr">
          <QrCode text={link} label="QR code of the game link" />
          <p className="muted">Or let your friend scan this</p>
        </div>
        <div className="meet-wait">
          <p role="status">
            <strong>Waiting for your friend</strong>
            {clockWords(row)}. You play {mine}.
          </p>
          <ConfirmButton confirm="Cancel the link? Tap again" onConfirm={() => void cancel()}>
            Cancel
          </ConfirmButton>
        </div>
      </Box>
    </main>
  )
}
