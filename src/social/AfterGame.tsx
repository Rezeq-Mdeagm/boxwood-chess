import { useEffect, useState } from 'react'
import { Link } from '../router.tsx'
import { fetchPlayer } from './api.ts'
import type { Card, Relation } from './api.ts'
import { RelationButton } from './PersonRow.tsx'
import { pointsOf } from './together.ts'

/** Below the result of an online game: the score against a friend, or the way to become friends. */
export const AfterGame = ({ rival }: { rival: { card: Card; relation: Relation } }) => {
  const { card, relation } = rival
  const { username } = card
  const [score, setScore] = useState<[string, string] | null>(null)
  const friends = relation === 'friends'
  useEffect(() => {
    if (!friends) return
    let current = true
    fetchPlayer(username).then(
      (page) => {
        const { white, black } = page?.versus ?? {}
        const sum = (side: 'win' | 'draw' | 'loss') => (white?.[side] ?? 0) + (black?.[side] ?? 0)
        const [win, draw, loss] = [sum('win'), sum('draw'), sum('loss')]
        if (current && win + draw + loss) setScore([pointsOf({ win, draw, loss }), pointsOf({ win: loss, draw, loss: win })])
      },
      // Without an answer there is simply no score.
      () => {},
    )
    return () => {
      current = false
    }
  }, [friends, username])
  if (friends) {
    return score ? (
      <p className="after-game">
        Your score: {score[0]} to {score[1]}. <Link to={`/player/${username}`}>All your games</Link>
      </p>
    ) : null
  }
  if (relation === 'blocked') return null
  return (
    <p className="after-game" data-button="">
      <RelationButton username={username} relation={relation} />
      {relation === 'none' && <span>Play {username} again some time</span>}
    </p>
  )
}
