import './picture.css'

/** Where the head of each opponent begins in its picture, as a share of the height. */
export const HEADS = [0.371, 0.305, 0.249, 0.324, 0.267, 0.171, 0.085, 0.085] as const

/** One of the eight opponents in a brass frame, close up. */
export const LevelPicture = ({ level, size = 38 }: { level: number; size?: number }) => (
  <span className="picture" data-level="" style={{ ['--size' as string]: `${size}px`, ['--head' as string]: HEADS[level - 1] ?? 0.2 }} aria-hidden="true">
    <i style={{ backgroundImage: `url('/menu/level-${level}.webp')` }} />
  </span>
)
