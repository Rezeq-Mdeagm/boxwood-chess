import { useEffect, useState } from 'react'
import { openMistakes, ownMistakes } from '../review/own-mistakes.ts'
import { navigate } from '../router.tsx'
import { listArchive } from '../state/archive.ts'
import { Box, Button, PageHead } from '../ui/controls.tsx'

/** Finds the next mistake from your own games and opens it on the board. */
export const OwnMistakes = () => {
  const [found, setFound] = useState<{ all: number; games: number } | null>(null)
  useEffect(() => {
    let current = true
    void listArchive().then((games) => {
      if (!current) return
      const [next] = openMistakes(games)
      if (next) navigate(`/review/${next.game}?fix=${next.ply}`, { replace: true })
      else setFound({ all: ownMistakes(games).length, games: games.filter((game) => game.human && game.review).length })
    })
    return () => {
      current = false
    }
  }, [])
  if (!found) return <div className="loading" role="status" aria-label="Looking through your games" />
  return (
    <main className="page" data-narrow="">
      <PageHead title="From your games" back="/puzzles" />
      <Box className="stack">
        <h2>{found.all ? 'All put right' : 'Nothing here yet'}</h2>
        <p>
          {found.all
            ? `You have found a better move for every mistake in your ${found.games === 1 ? 'reviewed game' : `${found.games} reviewed games`}. Review another game to go on.`
            : 'Review a game you played. Every mistake in it comes back here as a puzzle, so you can find the better move yourself.'}
        </p>
        <Button kind="primary" onClick={() => navigate('/profile/games')}>
          Choose a game to review
        </Button>
      </Box>
    </main>
  )
}
