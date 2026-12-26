import { Clapperboard, Copy, Download, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Color, Game } from '../core/index.ts'
import { showToast } from '../state/announce.ts'
import { Button, Sheet } from '../ui/controls.tsx'
import { copyText } from '../ui/share.ts'
import { drawPicture } from './picture.ts'
import type { PictureOptions } from './picture.ts'
import './share-sheet.css'

const save = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const canShare = (file: File): boolean => typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [file] }))

/** Hands a file to the apps on this device, or saves it where that isn't possible. */
const pass = async (blob: Blob, name: string): Promise<void> => {
  const file = new File([blob], name, { type: blob.type })
  if (!canShare(file)) {
    save(blob, name)
    return
  }
  try {
    await navigator.share({ files: [file] })
  } catch (error) {
    // Closing the list of apps isn't a problem.
    if ((error as Error).name !== 'AbortError') save(blob, name)
  }
}

/** A picture of the position to share or save, and the whole game as an animation. */
export const ShareSheet = ({ open, onClose, picture, game, name }: { open: boolean; onClose: () => void; picture: PictureOptions; game?: { game: Game; orientation: Color } | null; name: string }) => {
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null)
  const [problem, setProblem] = useState(false)
  const [share, setShare] = useState<number | null>(null)
  const [film, setFilm] = useState<Blob | null>(null)
  const wanted = useRef(picture)
  wanted.current = picture
  const key = JSON.stringify(picture)
  useEffect(() => {
    if (!open) return
    let current = true
    let url = ''
    setProblem(false)
    setFilm(null)
    drawPicture(wanted.current).then(
      (blob) => {
        if (!current) return
        url = URL.createObjectURL(blob)
        setShot({ blob, url })
      },
      () => current && setProblem(true),
    )
    return () => {
      current = false
      setShot(null)
      if (url) URL.revokeObjectURL(url)
    }
  }, [open, key])
  const sharing = shot && canShare(new File([shot.blob], `${name}.png`, { type: 'image/png' }))
  const animate = async () => {
    if (!game) return
    if (film) {
      await pass(film, `${name}.gif`)
      return
    }
    setShare(0)
    try {
      const { drawAnimation } = await import('./gif.ts')
      const blob = await drawAnimation(game.game, game.orientation, setShare)
      // Phones only open their list of apps right after a tap, so the finished animation waits for one.
      if (canShare(new File([blob], `${name}.gif`, { type: 'image/gif' }))) setFilm(blob)
      else save(blob, `${name}.gif`)
    } catch {
      showToast("The animation couldn't be made")
    } finally {
      setShare(null)
    }
  }
  return (
    <Sheet title="Share" open={open} onClose={onClose}>
      <div className="share">
        <div className="share-shot">
          {shot ? <img src={shot.url} width={1080} height={1350} alt="The position as a picture" /> : problem ? <p>The picture couldn't be made on this device.</p> : <div className="loading" role="status" aria-label="Drawing the picture" />}
        </div>
        <div className="menu">
          {sharing && (
            <Button kind="primary" onClick={() => void pass(shot.blob, `${name}.png`)}>
              <Share2 aria-hidden="true" />
              Share the picture
            </Button>
          )}
          <Button kind={sharing ? 'quiet' : 'primary'} disabled={!shot} onClick={() => shot && save(shot.blob, `${name}.png`)}>
            <Download aria-hidden="true" />
            Save the picture
          </Button>
          {game && game.game.ply > 0 && (
            <Button kind="quiet" disabled={share !== null} onClick={() => void animate()}>
              <Clapperboard aria-hidden="true" />
              {share !== null ? `Making the animation, ${Math.round(share * 100)}%` : film ? 'Ready. Tap to share the animation' : 'Whole game as an animation'}
            </Button>
          )}
          <Button kind="quiet" onClick={async () => showToast((await copyText(picture.fen)) ? 'Position copied' : "Couldn't copy the position")}>
            <Copy aria-hidden="true" />
            Copy the position (FEN)
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
