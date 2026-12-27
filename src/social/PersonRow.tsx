import { Check, UserPlus } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from '../router.tsx'
import { Button } from '../ui/controls.tsx'
import { answerFriend, askFriend, blockPlayer, removeFriend } from './api.ts'
import type { Card, Relation } from './api.ts'
import { Name } from './Name.tsx'
import { PlayerPicture } from './PlayerPicture.tsx'
import { doSocial } from './social-store.ts'
import './social.css'

/** One player in a list: picture, name, a line about them, and what you can do. */
export const PersonRow = ({ card, note, children, wide }: { card: Card; note: ReactNode; children?: ReactNode; wide?: boolean }) => (
  <li className="person" data-wide={wide || undefined}>
    <Link className="person-who" to={`/player/${card.username}`}>
      <PlayerPicture card={card} size={52} />
      <span className="person-text">
        <strong>
          <Name of={card.username} />
          {card.rated_games ? <small title="Online rating"> {card.rating}</small> : null}
        </strong>
        <span>{note}</span>
      </span>
    </Link>
    {children && <span className="person-do">{children}</span>}
  </li>
)

/** The one button that fits how things stand between you and another player. */
export const RelationButton = ({ username, relation, onChange }: { username: string; relation: Relation; onChange?: (relation: Relation) => void }) => {
  const [busy, setBusy] = useState(false)
  const run = (step: () => Promise<{ relation: Relation }>, done?: string) => async () => {
    setBusy(true)
    await doSocial(async () => {
      const answer = await step()
      onChange?.(answer.relation)
    }, done)
    setBusy(false)
  }
  if (relation === 'friends') {
    return (
      <span className="person-friends">
        <Check aria-hidden="true" size={18} />
        Friends
      </span>
    )
  }
  if (relation === 'asked') {
    return (
      <Button disabled={busy} aria-label={`Take back your request to ${username}`} onClick={() => void run(() => removeFriend(username), 'Request taken back')()}>
        Take back
      </Button>
    )
  }
  if (relation === 'asks') {
    return (
      <Button kind="primary" disabled={busy} aria-label={`Accept ${username} as a friend`} onClick={() => void run(() => answerFriend(username, true), `${username} is your friend now`)()}>
        Accept
      </Button>
    )
  }
  if (relation === 'blocked') {
    return (
      <Button disabled={busy} aria-label={`Unblock ${username}`} onClick={() => void run(() => blockPlayer(username, false))()}>
        Unblock
      </Button>
    )
  }
  return (
    <Button kind="primary" disabled={busy} aria-label={`Add ${username} as a friend`} onClick={() => void run(() => askFriend(username), `${username} gets your request`)()}>
      <UserPlus aria-hidden="true" size={19} />
      Add
    </Button>
  )
}
