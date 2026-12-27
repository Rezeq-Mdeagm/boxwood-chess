import { ChallengeIcon } from '../menu/icons.tsx'
import { IconButton } from '../ui/controls.tsx'
import type { Card } from './api.ts'
import { PersonRow } from './PersonRow.tsx'
import { hereWords } from './words.ts'

/** Those who are here first, then by when they were last here. */
export const byHere = (a: Card, b: Card): number => Number(b.online ?? false) - Number(a.online ?? false) || (b.seen ?? 0) - (a.seen ?? 0) || a.username.localeCompare(b.username)

const FriendNote = ({ card, now }: { card: Card; now: number }) => {
  const words = hereWords(card, now)
  return card.online ? <b data-here="">{words}</b> : (words ?? "Doesn't show when they are here")
}

/** A friend, and a button to challenge them. */
export const FriendRow = ({ card, now, onChallenge }: { card: Card; now: number; onChallenge: (username: string) => void }) => (
  <PersonRow card={card} note={<FriendNote card={card} now={now} />}>
    <IconButton label={`Challenge ${card.username}`} onClick={() => onChallenge(card.username)}>
      <ChallengeIcon />
    </IconButton>
  </PersonRow>
)
