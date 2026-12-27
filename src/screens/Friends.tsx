import { useState } from 'react'
import { FindIcon, FriendsIcon, ChallengeIcon, NextIcon, PodiumIcon } from '../menu/icons.tsx'
import { useAccount } from '../online/account-state.ts'
import { hasServer } from '../online/client.ts'
import { Link, navigate, usePath } from '../router.tsx'
import { answerFriend, cancelChallenge, removeFriend } from '../social/api.ts'
import type { Card, Challenge, OpenGame, Social } from '../social/api.ts'
import { ChallengeSheet } from '../social/ChallengeSheet.tsx'
import { PersonRow } from '../social/PersonRow.tsx'
import { answer, doSocial, isTimed, refreshSocial, useSocial } from '../social/social-store.ts'
import { ago, challengeWords, clockWords, hereWords } from '../social/words.ts'
import { Box, Button, IconButton, PageHead } from '../ui/controls.tsx'
import { Tabs } from '../ui/Tabs.tsx'
import { AccountInvite } from './AccountInvite.tsx'
import { FindFriends } from './FindFriends.tsx'
import { Leaderboard } from './Leaderboard.tsx'
import '../social/social.css'

const TABS = [
  { id: 'friends', name: 'Friends', icon: <FriendsIcon /> },
  { id: 'find', name: 'Find', icon: <FindIcon /> },
  { id: 'leaders', name: 'Leaders', icon: <PodiumIcon /> },
] as const

export const Friends = () => {
  const path = usePath().split('/')[2]
  const open = TABS.find((tab) => tab.id === path)?.id ?? 'friends'
  const signedIn = useAccount((state) => state.username !== null && !state.ended) && hasServer
  return (
    <main className="page">
      <PageHead title={open === 'leaders' ? 'Leaderboard' : 'Friends'} />
      <Tabs label="Friends and others" tabs={TABS} open={open} onPick={(id) => navigate(id === 'friends' ? '/friends' : `/friends/${id}`, { replace: true })}>
        {open === 'leaders' ? (
          <Leaderboard />
        ) : !signedIn ? (
          <AccountInvite
            title="Friends need an account"
            text="With an account you have a name that others can find. All it takes is a user name and a password. Then you can challenge friends, see how you do against each other, and compare your progress."
          />
        ) : open === 'find' ? (
          <FindFriends />
        ) : (
          <YourFriends />
        )}
      </Tabs>
    </main>
  )
}

/** Shown while the server hasn't answered yet, or can't be reached. */
export const NoAnswerYet = ({ what }: { what: string }) => {
  const offline = useSocial((state) => state.offline)
  return (
    <Box>
      {offline ? (
        <div className="stack">
          <p>Can't reach the server. Your friends are back as soon as it answers.</p>
          <Button onClick={() => void refreshSocial()}>Try again</Button>
        </div>
      ) : (
        <p role="status" className="muted">
          Loading {what}
        </p>
      )}
    </Box>
  )
}

const YourFriends = () => {
  const data = useSocial((state) => state.data)
  const offline = useSocial((state) => state.offline)
  const [challenging, setChallenging] = useState<string | null>(null)
  if (!data) return <NoAnswerYet what="your friends" />
  const { friends, asks, asked, challenges, games, now } = data
  // What needs an answer from you comes first.
  const open = challenges.filter((challenge) => !challenge.game).sort((a, b) => Number(a.mine) - Number(b.mine))
  const news = open.length + asks.length + games.length > 0
  const nobody = !friends.length && !asked.length
  return (
    <div className="friends" data-two={(news && !nobody) || undefined}>
      {news && (
        <div>
          {open.length > 0 && <Challenges list={open} />}
          {asks.length > 0 && (
            <Box>
              <h2>Friend requests</h2>
              <ul className="people-list">
                {asks.map((who) => (
                  <PersonRow key={who.username} card={who} note={`Asked ${ago(who.at, now)}`} wide>
                    <Button kind="primary" aria-label={`Accept ${who.username}`} onClick={() => void doSocial(() => answerFriend(who.username, true), `${who.username} is your friend now`)}>
                      Accept
                    </Button>
                    <Button aria-label={`No thanks, ${who.username}`} onClick={() => void doSocial(() => answerFriend(who.username, false))}>
                      No thanks
                    </Button>
                  </PersonRow>
                ))}
              </ul>
            </Box>
          )}
          {games.length > 0 && <Games list={games} />}
        </div>
      )}
      <div>
        {nobody ? (
          <Box className="invite">
            <img src="/menu/friends.webp" width={330} height={257} alt="" draggable={false} />
            <div className="stack">
              <h2>Play with people you know</h2>
              <p>Find a friend by user name, or send them your link. Then you can challenge each other with one tap, and see who is ahead.</p>
              <Button kind="primary" size="large" wide onClick={() => navigate('/friends/find', { replace: true })}>
                Find friends
              </Button>
            </div>
          </Box>
        ) : (
          <Box>
            <h2>Your friends</h2>
            {offline && <p className="muted small">Can't reach the server right now. This is how it was a moment ago.</p>}
            <ul className="people-list">
              {[...friends].sort(byHere).map((who) => (
                <PersonRow key={who.username} card={who} note={<FriendNote card={who} now={now} />}>
                  <IconButton label={`Challenge ${who.username}`} onClick={() => setChallenging(who.username)}>
                    <ChallengeIcon />
                  </IconButton>
                </PersonRow>
              ))}
              {asked.map((who) => (
                <PersonRow key={who.username} card={who} note={`You asked ${ago(who.at, now)}`}>
                  <Button aria-label={`Take back your request to ${who.username}`} onClick={() => void doSocial(() => removeFriend(who.username), 'Request taken back')}>
                    Take back
                  </Button>
                </PersonRow>
              ))}
            </ul>
          </Box>
        )}
      </div>
      <ChallengeSheet who={friends.find((who) => who.username === challenging) ?? null} onClose={() => setChallenging(null)} />
    </div>
  )
}

/** Those who are here first, then by when they were last here. */
const byHere = (a: Card, b: Card): number => Number(b.online ?? false) - Number(a.online ?? false) || (b.seen ?? 0) - (a.seen ?? 0) || a.username.localeCompare(b.username)

export const FriendNote = ({ card, now }: { card: Card; now: number }) => {
  const words = hereWords(card, now)
  return card.online ? <b data-here="">{words}</b> : (words ?? "Doesn't show when they are here")
}

const Challenges = ({ list }: { list: readonly Challenge[] }) => (
  <Box>
    <h2>Challenges</h2>
    <ul className="people-list">
      {list.map((challenge) => (
        <PersonRow key={challenge.id} card={challenge.who} note={`${challengeWords(challenge)}${challenge.mine ? ' Waiting for an answer.' : ''}`} wide>
          {challenge.mine ? (
            <Button aria-label={`Take back your challenge to ${challenge.who.username}`} onClick={() => void doSocial(() => cancelChallenge(challenge.id), 'Challenge taken back')}>
              Take back
            </Button>
          ) : (
            <>
              <Button kind="primary" aria-label={`Play ${challenge.who.username}`} onClick={() => void answer(challenge, true)}>
                Play
              </Button>
              <Button aria-label={`No thanks, ${challenge.who.username}`} onClick={() => void answer(challenge, false)}>
                No thanks
              </Button>
            </>
          )}
        </PersonRow>
      ))}
    </ul>
  </Box>
)

/** Games that are still going, yours to move first. */
const Games = ({ list }: { list: Social['games'] }) => (
  <Box>
    <h2>Games going on</h2>
    <ul className="people-list">
      {[...list].sort((a, b) => Number(b.my_turn) - Number(a.my_turn)).map((game) => (
        <li key={game.code}>
          <Link className="game-row" to={`/play/${game.code}`}>
            <span className="player-side" data-color={game.color} aria-hidden="true" />
            <span className="game-row-text">
              <strong>{game.username ?? game.rival ?? 'Guest'}</strong>
              <span>
                <b data-tone={game.my_turn ? 'win' : undefined}>{game.my_turn ? 'Your move' : 'Their move'}</b>, {moveWords(game)}
              </span>
            </span>
            <span className="game-row-facts">{isTimed(game) ? clockWords(game) : 'No clock'}</span>
            <NextIcon size={18} />
          </Link>
        </li>
      ))}
    </ul>
  </Box>
)

const moveWords = ({ ply }: OpenGame) => (ply < 2 ? 'just started' : `move ${Math.floor(ply / 2) + 1}`)
