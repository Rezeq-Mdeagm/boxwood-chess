import { create } from 'zustand'
import { readJson, removeKey, writeJson } from '../state/storage.ts'

// Your own photo. It stays on this device, and with an account your friends see it too. Nobody else does.

const KEY = 'boxwood.photo'
const SIDE = 256
/** The server takes up to 60,000 letters. */
const MOST = 58_000

export interface Photo {
  image: string
  /** When the server saved it. Zero while it is only on this device. */
  at: number
}

export const isPhoto = (value: unknown): value is string => typeof value === 'string' && value.length < 60_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value)

const read = (): Photo | null => {
  const saved = readJson<Partial<Photo>>(KEY)
  return isPhoto(saved?.image) ? { image: saved.image, at: typeof saved.at === 'number' ? saved.at : 0 } : null
}

export const usePhoto = create<{ photo: Photo | null }>(() => ({ photo: read() }))

export const keepPhoto = (photo: Photo | null): void => {
  usePhoto.setState({ photo })
  if (photo) writeJson(KEY, photo)
  else removeKey(KEY)
}

/** Where the middle of the picture is, from 0 to 1 each way, and how much of it to show. */
export interface Crop {
  x: number
  y: number
  zoom: number
}

/** Draws the chosen square of a picture. */
export const drawCrop = (canvas: HTMLCanvasElement, picture: ImageBitmap, { x, y, zoom }: Crop): void => {
  const side = Math.min(picture.width, picture.height) / zoom
  const within = (middle: number, whole: number) => Math.max(0, Math.min(whole - side, middle * whole - side / 2))
  const pen = canvas.getContext('2d')
  if (!pen) return
  // Pictures with see-through parts get a plain background.
  pen.fillStyle = '#e6d8ba'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(picture, within(x, picture.width), within(y, picture.height), side, side, 0, 0, canvas.width, canvas.height)
}

/** Makes a small photo. Drawing it again also leaves out what cameras hide in a file, such as the place. */
export const makePhoto = (picture: ImageBitmap, crop: Crop): string | null => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  drawCrop(canvas, picture, crop)
  for (const quality of [0.84, 0.7, 0.5, 0.3]) {
    const image = canvas.toDataURL('image/jpeg', quality)
    if (image.length <= MOST && isPhoto(image)) return image
  }
  return null
}
