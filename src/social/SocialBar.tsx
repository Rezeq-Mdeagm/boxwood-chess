import { useEffect } from 'react'
import { CloseIcon } from '../menu/icons.tsx'
import { hasBoard } from '../menu/places.ts'
import { navigate } from '../router.tsx'
import { Button, IconButton } from '../ui/controls.tsx'
import { PlayerPicture } from './PlayerPicture.tsx'
import { answer, closeReady, isTimed, putAside, startSocial, useSocial } from './social-store.ts'
import { clockWords } from './words.ts'
import './social.css'

/** Looks after friends while someone is signed in, and shows the challenges they send. Never comes over a board. */
export const SocialBar = ({ path }: { path: string }) => {
  useEffect(startSocial, [])
  const ready = useSocial((state) => state.ready)
  const challenge = useSocial((state) => state.data?.challenges.find((entry) => !entry.mine && !state.aside.includes(entry.id)) ?? null)
  const there = ready !== null && path === `/play/${ready.code}`
  useEffect(() => {
    if (there) closeReady()
  }, [there])

  if (ready && !there && !path.startsWith('/play/')) {
    const { code, who } = ready
    return (
      <section className="social-bar screws" data-top={hasBoard(path) || undefined} aria-label="Your game is ready">
        <PlayerPicture card={who} size={46} />
        <p>
          <strong>{who.username}</strong>
          <span>accepted. Your game is ready.</span>
        </p>
        <Button kind="primary" onClick={() => navigate(`/play/${code}`)}>
          Play
        </Button>
        <IconButton bare label="Later" onClick={closeReady}>
          <CloseIcon />
        </IconButton>
      </section>
    )
  }
  // The Friends page has the challenge itself.
  if (!challenge || hasBoard(path) || path === '/friends') return null
  return (
    <section className="social-bar screws" aria-label={`Challenge from ${challenge.who.username}`}>
      <PlayerPicture card={challenge.who} size={46} />
      <p>
        <strong>{challenge.who.username}</strong>
        <span>challenges you: {clockWords(challenge).toLowerCase()}, {challenge.rated ? 'rated' : 'friendly'}</span>
      </p>
      <Button kind="primary" onClick={() => void answer(challenge, true)}>
        Play
      </Button>
      <IconButton bare label={isTimed(challenge) ? 'Not now' : 'Later'} onClick={() => (isTimed(challenge) ? void answer(challenge, false) : putAside(challenge.id))}>
        <CloseIcon />
      </IconButton>
    </section>
  )
}
