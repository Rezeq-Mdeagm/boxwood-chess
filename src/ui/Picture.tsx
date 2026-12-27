import { faceOf } from '../social/pictures.ts'
import './picture.css'

/** A player's picture in a brass frame. The dot says whether a friend is here. */
export const Picture = ({ avatar, photo, size = 48, online, name }: { avatar: string | null | undefined; photo?: string | null | undefined; size?: number; online?: boolean | null | undefined; name?: string }) => {
  const face = faceOf(avatar)
  return (
    <span className="picture" style={{ ['--size' as string]: `${size}px`, ['--back' as string]: face.color }} {...(name ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true })}>
      <img src={photo ?? `/faces/${face.id}.webp`} alt="" width={size} height={size} loading="lazy" draggable={false} />
      {online && <i className="picture-dot" />}
    </span>
  )
}
