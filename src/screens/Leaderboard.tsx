import { useCallback, useEffect, useState } from 'react'
import { useAccount } from '../online/account-state.ts'
import { hasServer } from '../online/client.ts'
import { Link, navigate, useQuery } from '../router.tsx'
import { fetchRanking, wordsFor } from '../social/api.ts'
import type { Board, Card, Ranking } from '../social/api.ts'
import { Name } from '../social/Name.tsx'
import { PlayerPicture } from '../social/PlayerPicture.tsx'
import { useSocial } from '../social/social-store.ts'
import { Box, Button, Choices, PageHead } from '../ui/controls.tsx'
import { AccountInvite } from './AccountInvite.tsx'
import '../social/social.css'
import './leaderboard.css'

interface BoardInfo {
  id: Board
  name: string
  note: string
  /** The number as it stands in the list. */
  say: (value: number) => string
  friendsOnly?: boolean
}

const BOARDS: readonly BoardInfo[] = [
  { id: 'rating', name: 'Rating', note: 'From rated games: quick matches, and rated challenges between friends.', say: String },
  { id: 'climbers', name: 'Rising', note: 'Who has gained the most rating in the last 7 days.', say: (value) => `+${value}` },
  { id: 'wins', name: 'Wins', note: 'Rated games won in the last 30 days.', say: (value) => `${value} won` },
  { id: 'puzzles', name: 'Puzzles', note: 'The puzzle rating of you and your friends.', say: String, friendsOnly: true },
  { id: 'rush', name: 'Rush', note: 'The best puzzle rush so far.', say: (value) => `${value} solved`, friendsOnly: true },
  { id: 'brilliant', name: 'Brilliant', note: 'Brilliant moves in reviewed games.', say: (value) => `${value} played`, friendsOnly: true },
  { id: 'trophies', name: 'Trophies', note: 'Every step of a trophy counts, from bronze to crystal.', say: (value) => `${value} ${value === 1 ? 'step' : 'steps'}`, friendsOnly: true },
]

export const Leaderboard = () => {
  const query = useQuery()
  return (
    <main className="page">
      <PageHead title="Leaderboard" />
      <Boards start={new URLSearchParams(query).get('with') === 'friends' ? 'friends' : 'everyone'} />
    </main>
  )
}

const Boards = ({ start }: { start: 'everyone' | 'friends' }) => {
  const signedIn = useAccount((state) => state.username !== null && !state.ended) && hasServer
  const [among, setAmong] = useState(start)
  const [picked, setPicked] = useState<Board>('rating')
  const friends = among === 'friends'
  const boards = BOARDS.filter((board) => friends || !board.friendsOnly)
  const board = boards.find((entry) => entry.id === picked) ?? (boards[0] as BoardInfo)
  return (
    <div className="leaders">
      <Box className="stack">
        <Choices
          legend="Compare with"
          hideLegend
          options={[
            { value: 'everyone', label: 'Everyone' },
            { value: 'friends', label: 'Friends' },
          ]}
          value={among}
          onChange={setAmong}
          minWidth={110}
        />
        {(!friends || signedIn) && <Choices legend="Compare by" hideLegend options={boards.map(({ id, name }) => ({ value: id, label: name }))} value={board.id} onChange={setPicked} minWidth={76} />}
        <p className="muted small">{friends && !signedIn ? 'You and your friends, side by side.' : board.note}</p>
      </Box>
      {friends && !signedIn ? (
        <AccountInvite title="Compare yourself with friends" text="With an account you can add friends. Then you see here who is ahead: in rating, puzzles, brilliant moves and trophies." />
      ) : (
        <Standings key={`${among}/${board.id}`} board={board} friends={friends} signedIn={signedIn} />
      )}
    </div>
  )
}

const Standings = ({ board, friends, signedIn }: { board: BoardInfo; friends: boolean; signedIn: boolean }) => {
  const [ranking, setRanking] = useState<Ranking | null>(null)
  const [problem, setProblem] = useState(hasServer ? '' : "Online play isn't set up in this copy of Boxwood.")
  const me = useSocial((state) => state.data?.me ?? null)
  const load = useCallback(() => {
    setProblem('')
    return fetchRanking(board.id, friends).then(setRanking, (error: unknown) => setProblem(wordsFor(error)))
  }, [board.id, friends])
  useEffect(() => {
    if (hasServer) void load()
  }, [load])
  if (problem) {
    return (
      <Box className="stack">
        <p role="alert">{problem}</p>
        {hasServer && <Button onClick={() => void load()}>Try again</Button>}
      </Box>
    )
  }
  const rows = ranking?.rows ?? []
  const [first, second, third] = rows
  const listed = rows.some((row) => row.who.username === me?.username)
  return (
    <Box className="stack standings" aria-busy={!ranking}>
      <div className="podium">
        <img src="/menu/podium.webp" width={460} height={341} alt="" draggable={false} />
        {/* Read in order of place, shown in the order of the steps. */}
        <ol>
          {[first, second, third].map((row, index) => (
            <li key={index} data-step={index + 1}>
              {row ? (
                <Link to={`/player/${row.who.username}`}>
                  <PlayerPicture card={row.who} size={52} dot={false} />
                  <span className="visually-hidden">Place {row.place}: </span>
                  <strong>
                    <Name of={row.who.username} />
                  </strong>
                  <b>{board.say(row.value)}</b>
                </Link>
              ) : (
                <span className="podium-free">{ranking ? 'Still free' : ''}</span>
              )}
            </li>
          ))}
        </ol>
      </div>
      {!ranking && (
        <p role="status" className="muted">
          Loading the leaderboard
        </p>
      )}
      {ranking && !rows.length && <Nobody friends={friends} board={board.id} />}
      {rows.length > 3 && (
        <ol className="places" start={4}>
          {rows.slice(3).map((row) => (
            <Place key={row.who.username} place={row.place} card={row.who} value={board.say(row.value)} mine={row.who.username === me?.username} />
          ))}
        </ol>
      )}
      {ranking?.mine && me && !listed && (
        <ol className="places" start={ranking.mine.place}>
          <Place place={ranking.mine.place} card={me} value={board.say(ranking.mine.value)} mine />
        </ol>
      )}
      {ranking && rows.length > 0 && <Footnote ranking={ranking} friends={friends} signedIn={signedIn} board={board} />}
    </Box>
  )
}

const Place = ({ place, card, value, mine }: { place: number; card: Card; value: string; mine: boolean }) => (
  <li data-mine={mine || undefined}>
    <Link to={`/player/${card.username}`}>
      <span className="place-number">{place}</span>
      <PlayerPicture card={card} size={40} dot={false} />
      <strong>
        <Name of={card.username} />
        {mine && <small> (you)</small>}
      </strong>
      <b>{value}</b>
    </Link>
  </li>
)

const Nobody = ({ friends, board }: { friends: boolean; board: Board }) =>
  friends ? (
    <div className="stack">
      <p>{board === 'rating' || board === 'climbers' || board === 'wins' ? 'None of you has played a rated game lately. A rated challenge starts it off.' : 'Nothing to compare here yet.'}</p>
      <Button kind="primary" onClick={() => navigate('/friends')}>
        Go to your friends
      </Button>
    </div>
  ) : (
    <div className="stack">
      <p>Nobody has played a rated game yet. The first step of the podium is waiting for you.</p>
      <Button kind="primary" onClick={() => navigate('/people')}>
        Play a rated game
      </Button>
    </div>
  )

const Footnote = ({ ranking, friends, signedIn, board }: { ranking: Ranking; friends: boolean; signedIn: boolean; board: BoardInfo }) => {
  if (friends) return ranking.rows.length < 2 ? <p className="muted small">Only you so far. Friends show up here as soon as they have a number to compare.</p> : null
  if (!signedIn) return <p className="muted small">You can be on this list too. It takes an account and one rated game.</p>
  if (ranking.hidden) {
    return (
      <p className="muted small">
        You aren't on this list, because you don't show your statistics to everyone. <Link to="/friends/find">Change that</Link>
      </p>
    )
  }
  if (!ranking.mine) return <p className="muted small">{board.id === 'rating' ? 'Play one rated game, and you are on this list.' : 'Win a rated game, and you are on this list.'}</p>
  return <p className="muted small">{ranking.players === 1 ? 'One player' : `${ranking.players} players`} on this list.</p>
}
