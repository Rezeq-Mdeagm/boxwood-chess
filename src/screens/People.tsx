import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { parseControl } from '../core/index.ts'
import type { Color } from '../core/index.ts'
import { FindIcon, FriendsIcon } from '../menu/icons.tsx'
import { useAccount } from '../online/account-state.ts'
import { OnlineError, hasServer, play } from '../online/client.ts'
import { shareName } from '../online/identity.ts'
import { checkServer, useServer } from '../online/status.ts'
import { navigate } from '../router.tsx'
import { ChallengeSheet } from '../social/ChallengeSheet.tsx'
import { FriendRow, byHere } from '../social/FriendRow.tsx'
import { useSocial } from '../social/social-store.ts'
import { showToast } from '../state/announce.ts'
import { useSettings } from '../state/settings.ts'
import type { SideChoice } from '../state/settings.ts'
import { Button, Choices, PageHead, Sheet } from '../ui/controls.tsx'
import { NameField } from '../ui/NameField.tsx'
import { SIDE_LABELS } from '../ui/SideLabel.tsx'
import { TimePicker } from '../ui/TimePicker.tsx'
import './people.css'

const COLOR: Record<SideChoice, Color | 'random'> = { white: 'w', black: 'b', random: 'random' }
/** How many friends fit here. The rest are one tap away. */
const FEW = 4

/** Playing over the internet: someone new, or someone you know. */
export const People = () => {
  const down = useServer((state) => state.state === 'down')
  useEffect(() => void checkServer(), [])
  return (
    <main className="page">
      <PageHead title="Play people" />
      <div className="ways" data-one={!hasServer || down || undefined}>
        {!hasServer ? (
          <NotSetUp />
        ) : down ? (
          <NoServer />
        ) : (
          <>
            <QuickMatch />
            <InviteFriends />
          </>
        )}
      </div>
    </main>
  )
}

const useSignedIn = () => useAccount((state) => state.username !== null && !state.ended)

const QuickMatch = () => {
  const settings = useSettings()
  const signedIn = useSignedIn()
  // Rated games always have a clock.
  const [control, setControl] = useState(parseControl(settings.control) ? settings.control : '10+0')
  const find = () => {
    settings.set({ control })
    navigate(`/match?clock=${encodeURIComponent(control)}`)
  }
  return (
    <Way id="match" title="Quick match" art="match" note="Play someone close to your rating. The result counts toward it.">
      <TimePicker value={control} onChange={setControl} allowUntimed={false} />
      {!signedIn && <NameField />}
      <Button kind="primary" size="large" wide onClick={find}>
        Find an opponent
      </Button>
    </Way>
  )
}

const InviteFriends = () => {
  const signedIn = useSignedIn()
  const data = useSocial((state) => state.data)
  const [challenging, setChallenging] = useState<string | null>(null)
  const [linking, setLinking] = useState(false)
  const friends = signedIn && data ? [...data.friends].sort(byHere) : []
  const some = friends.length > 0
  return (
    <Way
      id="friends"
      title="Invite friends"
      art="friends"
      note={some ? 'Challenge a friend, or send a link to anyone else.' : 'Send a link or show a code. Your friend plays as a guest, with no sign-up.'}
    >
      {some && (
        <ul className="people-list">
          {friends.slice(0, FEW).map((who) => (
            <FriendRow key={who.username} card={who} now={data?.now ?? 0} onChallenge={setChallenging} />
          ))}
        </ul>
      )}
      <div className="stack">
        <Button kind={some ? undefined : 'primary'} size="large" wide onClick={() => setLinking(true)}>
          Invite with a link
        </Button>
        {some ? (
          friends.length > FEW && (
            <Button wide onClick={() => navigate('/friends')}>
              <FriendsIcon size={22} />
              All {friends.length} friends
            </Button>
          )
        ) : (
          <Button wide onClick={() => navigate('/friends/find')}>
            <FindIcon size={21} />
            Find friends
          </Button>
        )}
      </div>
      <Sheet title="Invite with a link" open={linking} onClose={() => setLinking(false)}>
        <LinkTerms />
      </Sheet>
      <ChallengeSheet who={friends.find((who) => who.username === challenging) ?? null} onClose={() => setChallenging(null)} />
    </Way>
  )
}

/** What is agreed before there is a link: the clock and the sides. */
const LinkTerms = () => {
  const settings = useSettings()
  const [control, setControl] = useState(parseControl(settings.control) ? settings.control : 'untimed')
  const [side, setSide] = useState<SideChoice>('random')
  const [busy, setBusy] = useState(false)
  const create = async () => {
    if (busy) return
    setBusy(true)
    settings.set({ control })
    try {
      await shareName()
      const { game } = await play('create', { control, color: COLOR[side] })
      navigate(`/play/${game.code}`)
    } catch (error) {
      showToast(error instanceof OnlineError ? error.message : "Can't reach the server. Check your connection.")
      setBusy(false)
    }
  }
  return (
    <div className="stack" data-gap="large">
      <TimePicker value={control} onChange={setControl} />
      <Choices legend="Your side" options={SIDE_LABELS} value={side} onChange={setSide} minWidth={76} />
      <Button kind="primary" size="large" wide onClick={() => void create()} aria-busy={busy}>
        {busy ? 'Creating the link' : 'Create the link'}
      </Button>
    </div>
  )
}

const FaceToFaceButton = () => (
  <Button size="large" wide onClick={() => navigate('/face-to-face')}>
    Play face to face
  </Button>
)

const NoServer = () => {
  const checking = useServer((state) => state.checking)
  return (
    <Way id="down" title="The game server isn't answering" art="pair" note="Check your connection, then try again. Two players at one device don't need the server.">
      <div className="stack">
        <Button kind="primary" size="large" wide onClick={() => void checkServer()} aria-busy={checking}>
          {checking ? 'Asking the server' : 'Try again'}
        </Button>
        <FaceToFaceButton />
      </div>
    </Way>
  )
}

const NotSetUp = () => (
  <Way
    id="online"
    title="Online play isn't set up"
    art="pair"
    note="This copy of Boxwood has no server address. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY as the README explains, then build it again."
  >
    <FaceToFaceButton />
  </Way>
)

const ART = { match: ['level-6', 'level-8'], friends: ['pals'], pair: ['facing-large'] } as const

/** One way to play, with its own start button. */
const Way = ({ id, title, note, art, children }: { id: string; title: string; note: string; art: keyof typeof ART; children?: ReactNode }) => (
  <section className="way box" aria-labelledby={`way-${id}`}>
    <div className="way-art" data-art={art} aria-hidden="true">
      {ART[art].map((name) => (
        <img key={name} src={`/menu/${name}.webp`} alt="" draggable={false} />
      ))}
    </div>
    <div className="way-words">
      <h2 id={`way-${id}`}>{title}</h2>
      <p>{note}</p>
    </div>
    {children}
  </section>
)
