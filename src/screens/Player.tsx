import { UserPlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChallengeIcon, MoreIcon } from '../menu/icons.tsx'
import { useAccount } from '../online/account-state.ts'
import { hasServer } from '../online/client.ts'
import { navigate, usePath } from '../router.tsx'
import { askFriend, blockPlayer, fetchPlayer, removeFriend, wordsFor } from '../social/api.ts'
import type { PlayerPage, Relation, Social } from '../social/api.ts'
import { ChallengeSheet } from '../social/ChallengeSheet.tsx'
import { RelationButton } from '../social/PersonRow.tsx'
import { Name } from '../social/Name.tsx'
import { PlayerPicture } from '../social/PlayerPicture.tsx'
import { openingNames, readPublicStats } from '../social/public-stats.ts'
import { doSocial, relationIn, useSocial } from '../social/social-store.ts'
import { hereWords, longDate } from '../social/words.ts'
import { Box, Button, ConfirmButton, IconButton, PageHead, Sheet } from '../ui/controls.tsx'
import { SubTabs } from '../ui/SubTabs.tsx'
import { useBook } from '../ui/use-opening.ts'
import { AccountForm } from './AccountPanel.tsx'
import { MovesOf, PuzzlesOf, RatingsOf, ResultsOf } from './PlayerStats.tsx'
import { VersusOf } from './PlayerVersus.tsx'
import './player.css'
import './profile.css'
import './people.css'
import '../social/social.css'
import '../stats/stats.css'

const SECTIONS = [
  { id: 'versus', name: 'You two' },
  { id: 'results', name: 'Results' },
  { id: 'moves', name: 'Moves' },
  { id: 'rating', name: 'Rating' },
  { id: 'puzzles', name: 'Puzzles' },
] as const

/** Another player's page, or your own the way others see it. */
export const Player = () => {
  const [, , name = '', section = ''] = usePath().split('/')
  const username = name.toLowerCase()
  return <Opened key={username} username={username} section={section} />
}

const Opened = ({ username, section }: { username: string; section: string }) => {
  const signedIn = useAccount((state) => state.username !== null && !state.ended) && hasServer
  const data = useSocial((state) => state.data)
  const relation = relationIn(data, username)
  const [page, setPage] = useState<PlayerPage | null | undefined>(undefined)
  const [problem, setProblem] = useState(hasServer ? '' : "Online play isn't set up in this copy of Boxwood.")
  const load = useCallback(() => {
    setProblem('')
    fetchPlayer(username).then(setPage, (error: unknown) => setProblem(wordsFor(error)))
  }, [username])
  // Becoming friends can open more of the page.
  const friends = relation === 'friends'
  useEffect(() => {
    if (hasServer) load()
  }, [load, signedIn, friends])

  if (page) return <Shown page={page} relation={relation ?? page.relation} section={section} signedIn={signedIn} data={data} />
  return (
    <main className="page" data-narrow="">
      <PageHead title="Player" back="/friends" />
      <Box className="stack">
        {problem ? (
          <>
            <p role="alert">{problem}</p>
            {hasServer && <Button onClick={load}>Try again</Button>}
          </>
        ) : page === null ? (
          <>
            <p>
              Nobody is called <strong>{username}</strong>.
            </p>
            <Button onClick={() => navigate('/friends/find', { replace: true })}>Find a player</Button>
          </>
        ) : (
          <p role="status" className="muted">
            Loading {username}
          </p>
        )}
      </Box>
    </main>
  )
}

const Shown = ({ page, relation, section, signedIn, data }: { page: PlayerPage; relation: Relation; section: string; signedIn: boolean; data: Social | null }) => {
  const names = useBook(page.open)
  const known = useMemo(() => (names ? openingNames(names) : null), [names])
  const stats = useMemo(() => (page.open ? readPublicStats(page.stats, known) : null), [page, known])
  const versus = signedIn && !page.me
  const sections = SECTIONS.filter(({ id }) => (id === 'versus' ? versus : page.open))
  const open = sections.find((entry) => entry.id === section)?.id ?? sections[0]?.id
  return (
    <main className="page">
      <PageHead title={page.me ? 'Your page' : 'Player'} back="/friends" />
      <Head page={page} relation={relation} signedIn={signedIn} data={data} />
      {sections.length > 1 && open && (
        <SubTabs
          id="player"
          label={page.me ? 'Your statistics' : `Statistics of ${page.username}`}
          tabs={sections}
          open={open}
          onPick={(id) => navigate(id === sections[0]?.id ? `/player/${page.username}` : `/player/${page.username}/${id}`, { replace: true })}
        />
      )}
      {open && (
        <div className="stats" {...(sections.length > 1 ? { id: 'player-panel', role: 'tabpanel', 'aria-labelledby': `player-${open}` } : {})}>
          {open === 'versus' ? (
            <VersusOf page={page} stats={stats} relation={relation} />
          ) : open === 'results' ? (
            <ResultsOf page={page} stats={stats} />
          ) : open === 'moves' ? (
            <MovesOf page={page} stats={stats} />
          ) : open === 'rating' ? (
            <RatingsOf page={page} stats={stats} />
          ) : (
            <PuzzlesOf page={page} stats={stats} />
          )}
        </div>
      )}
      {!page.open && (
        <Box>
          <p>
            <strong>{page.username}</strong> {relation === 'friends' ? 'keeps their statistics to themselves.' : "doesn't show statistics to everyone. Once you are friends, you may see more."}
          </p>
        </Box>
      )}
    </main>
  )
}

/** Picture, name, what is known, and what you can do. */
const Head = ({ page, relation, signedIn, data }: { page: PlayerPage; relation: Relation; signedIn: boolean; data: Social | null }) => {
  const { username } = page
  const friend = data?.friends.find((entry) => entry.username === username)
  const card = friend ?? page
  const here = data ? hereWords(card, data.now) : null
  const [challenging, setChallenging] = useState(false)
  const [more, setMore] = useState(false)
  const [adding, setAdding] = useState(false)
  const facts = [page.joined && `Joined ${longDate(page.joined)}`, friend && `friends since ${longDate(friend.since)}`].filter(Boolean).join(', ')

  // Someone came by a link, made an account, and wanted to add this player.
  const ready = adding && signedIn && data !== null
  useEffect(() => {
    if (!ready) return
    setAdding(false)
    if (relation === 'none' && !page.me) void doSocial(() => askFriend(username), `${username} gets your request`)
  }, [ready, relation, page.me, username])

  return (
    <Box className="player-head">
      <PlayerPicture card={card} size={104} />
      <div className="player-who">
        <h2>
          <Name of={username} />
        </h2>
        {here && (
          <p>
            <b data-here={card.online || undefined}>{here}</b>
          </p>
        )}
        {facts && <p className="muted">{facts}</p>}
        {page.me && <p className="muted">This is what others see of you, if you let them.</p>}
      </div>
      <div className="player-do">
        {page.me ? (
          <>
            <Button onClick={() => navigate('/profile')}>Your profile</Button>
            <Button onClick={() => navigate('/friends/find')}>Who sees this</Button>
          </>
        ) : !signedIn ? (
          <Button kind="primary" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden="true" size={19} />
            Add as a friend
          </Button>
        ) : (
          <>
            {relation === 'friends' ? (
              <Button kind="primary" onClick={() => setChallenging(true)}>
                <ChallengeIcon size={20} />
                Challenge
              </Button>
            ) : (
              <RelationButton username={username} relation={relation} />
            )}
            <IconButton label={`More about ${username}`} onClick={() => setMore(true)}>
              <MoreIcon />
            </IconButton>
          </>
        )}
      </div>
      <ChallengeSheet who={challenging && relation === 'friends' ? card : null} onClose={() => setChallenging(false)} />
      <Sheet title={username} open={more} onClose={() => setMore(false)}>
        <div className="stack">
          {relation === 'friends' && (
            <>
              <p>If you remove {username}, you can't challenge each other any more. Your games together stay.</p>
              <ConfirmButton confirm="Remove? Tap again" onConfirm={() => void doSocial(() => removeFriend(username), `${username} isn't your friend any more`).then(() => setMore(false))}>
                Remove from friends
              </ConfirmButton>
            </>
          )}
          {relation === 'blocked' ? (
            <>
              <p>You have blocked {username}.</p>
              <Button onClick={() => void doSocial(() => blockPlayer(username, false)).then(() => setMore(false))}>Unblock</Button>
            </>
          ) : (
            <>
              <p>Someone you block can't find, ask or challenge you. They aren't told.</p>
              <ConfirmButton confirm="Block? Tap again" onConfirm={() => void doSocial(() => blockPlayer(username, true), `${username} is blocked`).then(() => setMore(false))}>
                Block {username}
              </ConfirmButton>
            </>
          )}
        </div>
      </Sheet>
      <AddWithAccount username={username} open={adding && !signedIn} onClose={() => setAdding(false)} />
    </Box>
  )
}

/** Friends need an account. Once there is one, the request goes out by itself. */
const AddWithAccount = ({ username, open, onClose }: { username: string; open: boolean; onClose: () => void }) => {
  const account = useAccount((state) => state.username)
  const [mode, setMode] = useState<'register' | 'sign-in'>(account ? 'sign-in' : 'register')
  return (
    <Sheet title={mode === 'register' ? 'Create an account' : 'Sign in'} open={open} onClose={onClose}>
      <div className="stack">
        <p>Friends need an account. {username} gets your request right after.</p>
        <AccountForm key={mode} mode={mode} name={account ?? ''} onSwitch={() => setMode(mode === 'register' ? 'sign-in' : 'register')} onDone={() => {}} />
      </div>
    </Sheet>
  )
}
