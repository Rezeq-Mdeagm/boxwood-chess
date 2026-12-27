import { Check, Copy, Search, Share2 } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { OnlineError, supabase } from '../online/client.ts'
import { useIdentity } from '../online/identity.ts'
import { Link } from '../router.tsx'
import { blockPlayer, findPlayers, wordsFor } from '../social/api.ts'
import type { Card, Found, Relation, Visibility } from '../social/api.ts'
import { PersonRow, RelationButton } from '../social/PersonRow.tsx'
import { doSocial, relationIn, useSocial } from '../social/social-store.ts'
import { ago } from '../social/words.ts'
import { showToast } from '../state/announce.ts'
import { Box, Button, Choices, Switch } from '../ui/controls.tsx'
import { QrCode } from '../ui/QrCode.tsx'
import { copyText } from '../ui/share.ts'
import { NoAnswerYet } from './Friends.tsx'

export const FindFriends = () => {
  const data = useSocial((state) => state.data)
  return (
    <div className="friends" data-two="">
      <div>
        <SearchPlayers />
        {data && data.rivals.length > 0 && (
          <Box>
            <h2>People you have played</h2>
            <ul className="people-list">
              {data.rivals.map((who) => (
                <PersonRow key={who.username} card={who} note={`You played ${ago(who.at, data.now)}`}>
                  <RelationButton username={who.username} relation={who.relation} />
                </PersonRow>
              ))}
            </ul>
          </Box>
        )}
      </div>
      <div>
        {data ? (
          <>
            <YourLink username={data.me.username} />
            <WhatOthersSee />
            {data.blocked.length > 0 && (
              <Box>
                <h2>Blocked</h2>
                <ul className="people-list">
                  {data.blocked.map((username) => (
                    <li className="person" key={username}>
                      <span className="person-text">
                        <strong>{username}</strong>
                      </span>
                      <span className="person-do" style={{ marginLeft: 'auto' }}>
                        <Button aria-label={`Unblock ${username}`} onClick={() => void doSocial(() => blockPlayer(username, false))}>
                          Unblock
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </Box>
            )}
          </>
        ) : (
          <NoAnswerYet what="your link" />
        )}
      </div>
    </div>
  )
}

const noteOn = (card: Card) => (card.rating === null ? 'Shows statistics to friends only' : card.rated_games ? `${card.rated_games} rated ${card.rated_games === 1 ? 'game' : 'games'}` : 'No rated games yet')

const SearchPlayers = () => {
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState<{ wanted: string; list: Found[] } | null>(null)
  const [problem, setProblem] = useState('')
  const id = useId()
  const wanted = text.toLowerCase().replace(/[^a-z0-9_]/g, '')
  const ready = wanted.length >= 2

  useEffect(() => {
    if (!ready) return
    let current = true
    const timer = setTimeout(() => {
      findPlayers(wanted).then(
        (list) => {
          if (!current) return
          setAnswer({ wanted, list })
          setProblem('')
        },
        (error: unknown) => {
          if (current) setProblem(wordsFor(error))
        },
      )
    }, 250)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted, ready])

  // Someone in the list may accept while it is on the screen.
  const data = useSocial((state) => state.data)
  const [news, setNews] = useState(data)
  if (data !== news) {
    setNews(data)
    if (answer) setAnswer({ ...answer, list: answer.list.map((who) => ({ ...who, relation: relationIn(data, who.username) ?? who.relation })) })
  }

  const change = (username: string) => (relation: Relation) =>
    setAnswer((before) => before && { ...before, list: before.list.map((who) => (who.username === username ? { ...who, relation } : who)) })

  return (
    <Box className="stack" data-gap="large">
      <h2>Find a player</h2>
      <div className="name-field">
        <label htmlFor={id}>User name</label>
        <div className="find-field">
          <Search aria-hidden="true" />
          <input
            id={id}
            className="text-input"
            type="search"
            value={text}
            placeholder="The first letters are enough"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={40}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
      </div>
      <div className="find-found" aria-live="polite">
        {problem ? (
          <p className="form-problem">{problem}</p>
        ) : !ready ? (
          <p className="muted">Ask your friend for their user name, the one they sign in with.</p>
        ) : !answer ? (
          <p className="muted">Looking</p>
        ) : answer.list.length ? (
          <ul className="people-list">
            {answer.list.map((who) => (
              <PersonRow key={who.username} card={who} note={noteOn(who)}>
                <RelationButton username={who.username} relation={who.relation} onChange={change(who.username)} />
              </PersonRow>
            ))}
          </ul>
        ) : (
          <p>
            Nobody's name starts with <strong>{answer.wanted}</strong>. Someone who keeps to themselves is only found by the whole name.
          </p>
        )}
      </div>
    </Box>
  )
}

/** A link to your own page, where anyone with an account can add you. */
const YourLink = ({ username }: { username: string }) => {
  const link = `${location.origin}/player/${username}`
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    const done = await copyText(link)
    setCopied(done)
    showToast(done ? 'Link copied' : 'Select the link and copy it')
  }
  const share = async () => {
    try {
      await navigator.share({ title: 'Boxwood chess', text: `Play chess with me on Boxwood. I'm ${username}.`, url: link })
    } catch {
      // Closed without choosing an app.
    }
  }
  return (
    <Box className="your-link">
      <h2>Your link</h2>
      <p>It opens your page, where a friend can add you.</p>
      <input className="text-input meet-link" readOnly value={link} aria-label="Link to your page" onFocus={(event) => event.target.select()} />
      <div className="meet-actions">
        <Button kind="primary" onClick={() => void copy()}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        {typeof navigator.share === 'function' && (
          <Button onClick={() => void share()}>
            <Share2 aria-hidden="true" />
            Share
          </Button>
        )}
      </div>
      <QrCode text={link} label="QR code of the link to your page" />
    </Box>
  )
}

const WHO: readonly { value: Visibility; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'friends', label: 'Friends' },
  { value: 'nobody', label: 'Nobody' },
]
const WHO_NOTE: Record<Visibility, string> = {
  everyone: 'Your page shows your statistics to anyone, and you can be on the leaderboard.',
  friends: 'Only friends see your statistics. Others find you only by your whole name.',
  nobody: 'Your statistics stay with you. Others find you only by your whole name.',
}

/** The player's own choice of what others get to see. */
const WhatOthersSee = () => {
  const me = useSocial((state) => state.data?.me)
  if (!me) return null
  const save = (changes: { visibility?: Visibility; show_online?: boolean }) => {
    const { data } = useSocial.getState()
    if (data) useSocial.setState({ data: { ...data, me: { ...data.me, ...changes } } })
    void doSocial(async () => {
      const id = me.id ?? useIdentity.getState().me?.id
      const { error } = await (await supabase()).from('players').update(changes).eq('id', id)
      if (error) throw new OnlineError(error.code ? 'server' : 'offline')
    })
  }
  return (
    <Box className="stack" data-gap="large">
      <h2>What others see</h2>
      <div className="stack">
        <Choices legend="Who sees your statistics" options={WHO} value={me.visibility} onChange={(visibility) => save({ visibility })} minWidth={82} />
        <p className="muted small">{WHO_NOTE[me.visibility]} Your user name and picture are always there for those who know your name.</p>
      </div>
      <Switch label="Show friends when I'm here" note="They see a green dot, and when you were last here." checked={me.show_online} onChange={(show_online) => save({ show_online })} />
      <Link className="btn" to={`/player/${me.username}`}>
        Look at my page
      </Link>
    </Box>
  )
}
