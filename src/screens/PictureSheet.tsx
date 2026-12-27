import { Camera, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { useAccount } from '../online/account-state.ts'
import { FACES } from '../social/pictures.ts'
import { choosePhoto, drawCrop, makePhoto, usePhoto } from '../social/photo.ts'
import type { Crop } from '../social/photo.ts'
import { useSettings } from '../state/settings.ts'
import { Button, Sheet, Slider } from '../ui/controls.tsx'
import { Picture } from '../ui/Picture.tsx'

/** Choosing a picture: one of the characters, or a photo of your own. */
export const PictureSheet = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const settings = useSettings()
  const signedIn = useAccount((state) => state.username !== null && !state.ended)
  const photo = usePhoto((state) => state.photo)
  const file = useRef<HTMLInputElement>(null)
  const [picture, setPicture] = useState<ImageBitmap | null>(null)
  const [problem, setProblem] = useState('')
  const close = () => {
    setPicture(null)
    setProblem('')
    onClose()
  }
  const read = async (chosen: File | undefined) => {
    setProblem('')
    if (!chosen) return
    try {
      setPicture(await createImageBitmap(chosen))
    } catch {
      setProblem("That file isn't a picture this device can open. Try another one.")
    }
  }
  return (
    <Sheet title={picture ? 'Your photo' : 'Your picture'} open={open} onClose={close}>
      {picture ? (
        <CropPhoto
          picture={picture}
          onCancel={() => setPicture(null)}
          onDone={(image) => {
            if (!image) return setProblem("This photo couldn't be made small enough. Try another one.")
            choosePhoto(image)
            close()
          }}
        />
      ) : (
        <div className="stack">
          <fieldset className="faces">
            <legend className="visually-hidden">Pictures</legend>
            {FACES.map((face) => (
              <label className="face" key={face.id}>
                <input type="radio" name="face" checked={settings.avatar === face.id} onChange={() => settings.set({ avatar: face.id })} aria-label={face.name} />
                <Picture avatar={face.id} size={62} />
              </label>
            ))}
          </fieldset>
          <p className="muted small">
            Other players see this picture. A photo of your own {signedIn ? 'is shown to your friends only.' : 'stays on this device. With an account, your friends see it, and nobody else.'}
          </p>
          <input ref={file} type="file" accept="image/*" hidden onChange={(event) => void read(event.target.files?.[0]).finally(() => (event.target.value = ''))} />
          <div className="photo-row">
            {photo && <Picture avatar={settings.avatar} photo={photo.image} size={56} name="Your photo" />}
            <Button onClick={() => file.current?.click()}>
              <Camera aria-hidden="true" />
              {photo ? 'Another photo' : 'Add a photo'}
            </Button>
            {photo && (
              <Button kind="quiet" onClick={() => choosePhoto(null)}>
                <Trash2 aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
          {problem && (
            <p role="alert" className="form-problem">
              {problem}
            </p>
          )}
          <Button kind="primary" size="large" wide onClick={close}>
            Done
          </Button>
        </div>
      )}
    </Sheet>
  )
}

/** Drag the photo and zoom in until the face sits in the circle. */
const CropPhoto = ({ picture, onCancel, onDone }: { picture: ImageBitmap; onCancel: () => void; onDone: (image: string | null) => void }) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [crop, setCrop] = useState<Crop>({ x: 0.5, y: picture.height > picture.width ? 0.42 : 0.5, zoom: 1 })
  const from = useRef<{ x: number; y: number; crop: Crop } | null>(null)
  useEffect(() => {
    if (canvas.current) drawCrop(canvas.current, picture, crop)
  }, [picture, crop])
  const move = (event: PointerEvent) => {
    const start = from.current
    if (!start) return
    // One width of the circle is one side of the square that is shown.
    const side = Math.min(picture.width, picture.height) / start.crop.zoom
    const box = event.currentTarget.getBoundingClientRect()
    const keep = (value: number, whole: number) => Math.max(side / 2 / whole, Math.min(1 - side / 2 / whole, value))
    setCrop({
      ...start.crop,
      x: keep(start.crop.x - (((event.clientX - start.x) / box.width) * side) / picture.width, picture.width),
      y: keep(start.crop.y - (((event.clientY - start.y) / box.height) * side) / picture.height, picture.height),
    })
  }
  return (
    <div className="photo-crop">
      <canvas
        ref={canvas}
        width={440}
        height={440}
        role="img"
        aria-label="Your photo, as it will look"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          from.current = { x: event.clientX, y: event.clientY, crop }
        }}
        onPointerMove={move}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
      />
      <Slider min={100} max={400} value={Math.round(crop.zoom * 100)} aria-label="Zoom" aria-valuetext={`${crop.zoom.toFixed(1)} times`} onChange={(event) => setCrop({ ...crop, zoom: Number(event.target.value) / 100 })} />
      <p className="muted small">Drag the photo to move it.</p>
      <Button kind="primary" size="large" wide onClick={() => onDone(makePhoto(picture, crop))}>
        Use this photo
      </Button>
      <Button kind="quiet" wide onClick={onCancel}>
        Back
      </Button>
    </div>
  )
}
