import type { ReactNode, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

/** Solid pictures, cut like inlays. Everything on wood or brass uses these. */
const icon = (shape: ReactNode) =>
  function Icon({ size = 24, ...rest }: IconProps) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" {...rest}>
        {shape}
      </svg>
    )
  }

export const BackIcon = icon(<path d="M11.6 3.6a1.4 1.4 0 0 1 2.3 1.1v3.1h5.3c.9 0 1.6.7 1.6 1.6v5.2c0 .9-.7 1.6-1.6 1.6h-5.3v3.1a1.4 1.4 0 0 1-2.3 1.1L3 13.2a1.6 1.6 0 0 1 0-2.4z" />)
export const NextIcon = icon(<path d="M7.4 3.5a1.5 1.5 0 0 1 1.6.3l8 7a1.6 1.6 0 0 1 0 2.4l-8 7a1.5 1.5 0 0 1-2.5-1.1V4.9c0-.6.4-1.2.9-1.4z" />)
export const PreviousIcon = icon(<path d="M16.6 3.5a1.5 1.5 0 0 0-1.6.3l-8 7a1.6 1.6 0 0 0 0 2.4l8 7a1.5 1.5 0 0 0 2.5-1.1V4.9c0-.6-.4-1.2-.9-1.4z" />)
export const CloseIcon = icon(
  <path d="M6.2 3.9a1.6 1.6 0 0 0-2.3 2.3L9.7 12l-5.8 5.8a1.6 1.6 0 0 0 2.3 2.3L12 14.3l5.8 5.8a1.6 1.6 0 0 0 2.3-2.3L14.3 12l5.8-5.8a1.6 1.6 0 0 0-2.3-2.3L12 9.7z" />,
)

/** A corner of a chessboard. */
export const BoardIcon = icon(
  <>
    <path fillRule="evenodd" d="M5 2.5h14A2.5 2.5 0 0 1 21.5 5v14a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 19V5A2.5 2.5 0 0 1 5 2.5zm0 2v15h14v-15z" />
    <path d="M5 4.5h4.7v5H5zM14.3 4.5H19v5h-4.7zM9.7 9.5h4.6v5H9.7zM5 14.5h4.7v5H5zM14.3 14.5H19v5h-4.7z" />
  </>,
)

/** You, as a pawn. */
export const PlayerIcon = icon(
  <path d="M12 1.8a4.7 4.7 0 0 1 3 8.3h1.2a1.2 1.2 0 0 1 0 2.4h-1c.3 2.5 1.2 4.3 3.1 5.8.4.3.6.7.6 1.2v.9c0 1-.8 1.8-1.8 1.8H6.9c-1 0-1.8-.8-1.8-1.8v-.9c0-.5.2-.9.6-1.2 1.9-1.5 2.8-3.3 3.1-5.8h-1a1.2 1.2 0 0 1 0-2.4H9a4.7 4.7 0 0 1 3-8.3z" />,
)

export const SettingsIcon = icon(
  <path
    fillRule="evenodd"
    d="M10.3 1.9h3.4l.6 2.6c.6.2 1.2.4 1.7.7l2.3-1.4 2.4 2.4-1.4 2.3c.3.5.5 1.1.7 1.7l2.6.6v3.4l-2.6.6c-.2.6-.4 1.2-.7 1.7l1.4 2.3-2.4 2.4-2.3-1.4c-.5.3-1.1.5-1.7.7l-.6 2.6h-3.4l-.6-2.6c-.6-.2-1.2-.4-1.7-.7l-2.3 1.4-2.4-2.4 1.4-2.3c-.3-.5-.5-1.1-.7-1.7l-2.6-.6v-3.4l2.6-.6c.2-.6.4-1.2.7-1.7L3.3 6.2l2.4-2.4L8 5.2c.5-.3 1.1-.5 1.7-.7zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z"
  />,
)

export const MoreIcon = icon(<path d="M4.4 4.5h15.2a1.5 1.5 0 0 1 0 3H4.4a1.5 1.5 0 0 1 0-3zm0 6h15.2a1.5 1.5 0 0 1 0 3H4.4a1.5 1.5 0 0 1 0-3zm0 6h15.2a1.5 1.5 0 0 1 0 3H4.4a1.5 1.5 0 0 1 0-3z" />)
export const UndoIcon = icon(
  <path d="M9.3 3.2a1.4 1.4 0 0 1 2.3 1.1v2.4h2.1a6.9 6.9 0 0 1 0 13.8H8.2a1.6 1.6 0 0 1 0-3.2h5.5a3.7 3.7 0 0 0 0-7.4h-2.1v2.4a1.4 1.4 0 0 1-2.3 1.1L4 9.4a1.5 1.5 0 0 1 0-2.2z" />,
)
export const HintIcon = icon(
  <path d="M12 1.8a7.1 7.1 0 0 1 4.3 12.7c-.7.6-1.1 1.3-1.1 2.1v.1H8.8v-.1c0-.8-.4-1.5-1.1-2.1A7.1 7.1 0 0 1 12 1.8zM8.9 18.2h6.2v1c0 .4-.3.8-.7.9l-.4.1a2.1 2.1 0 0 1-4 0l-.4-.1a1 1 0 0 1-.7-.9z" />,
)
export const FlipIcon = icon(
  <>
    <path d="M7.3 2.6c.6-.7 1.7-.7 2.3 0l3 3.7c.7.9.1 2.2-1.1 2.2h-1.4v11.4a1.6 1.6 0 0 1-3.2 0V8.5H5.4c-1.2 0-1.8-1.3-1.1-2.2z" />
    <path d="M16.7 21.4c-.6.7-1.7.7-2.3 0l-3-3.7c-.7-.9-.1-2.2 1.1-2.2h1.4V4.1a1.6 1.6 0 0 1 3.2 0v11.4h1.5c1.2 0 1.8 1.3 1.1 2.2z" />
  </>,
)
/** Four growing bars. */
export const ReviewIcon = icon(<path d="M3.5 13.5h2.6c.5 0 .9.4.9.9v5.7c0 .5-.4.9-.9.9H3.5a.9.9 0 0 1-.9-.9v-5.7c0-.5.4-.9.9-.9zm7.2-4.5h2.6c.5 0 .9.4.9.9v10.2c0 .5-.4.9-.9.9h-2.6a.9.9 0 0 1-.9-.9V9.9c0-.5.4-.9.9-.9zm7.2-6h2.6c.5 0 .9.4.9.9v16.2c0 .5-.4.9-.9.9h-2.6a.9.9 0 0 1-.9-.9V3.9c0-.5.4-.9.9-.9z" />)

export const ClockIcon = icon(
  <path
    fillRule="evenodd"
    d="M9.3 1h5.4a1.3 1.3 0 0 1 0 2.6h-1.3v1.2a9 9 0 0 1 4.4 1.9l.8-.8a1.3 1.3 0 0 1 1.9 1.9l-.9.9A9 9 0 1 1 10.6 4.8V3.6H9.3a1.3 1.3 0 0 1 0-2.6zm2.7 6.2a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zm0 1.9c.7 0 1.3.6 1.3 1.3v2.7l1.8 1.8a1.3 1.3 0 0 1-1.9 1.9l-2.1-2.2a1.3 1.3 0 0 1-.4-.9v-3.3c0-.7.6-1.3 1.3-1.3z"
  />,
)
export const TodayIcon = icon(
  <path
    fillRule="evenodd"
    d="M7.4 1.8c.7 0 1.3.6 1.3 1.3v.8h6.6v-.8a1.3 1.3 0 0 1 2.6 0v.8h1.3c1.3 0 2.3 1 2.3 2.3v13.3c0 1.3-1 2.3-2.3 2.3H4.8a2.3 2.3 0 0 1-2.3-2.3V6.2c0-1.3 1-2.3 2.3-2.3h1.3v-.8c0-.7.6-1.3 1.3-1.3zM5 9.5v9.8h14V9.5zm7 1.2l1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z"
  />,
)

/** What each kind of puzzle is about, in one small picture. */
export const THEME_ICONS: Record<string, ReturnType<typeof icon>> = {
  // One piece aims at two.
  fork: icon(
    <>
      <circle cx="12" cy="19" r="3.4" />
      <circle cx="4.8" cy="5" r="3" />
      <circle cx="19.2" cy="5" r="3" />
      <path d="M10.6 15.4L6.3 9.1l1.9-1.2L12 13.5l3.8-5.6 1.9 1.2-4.3 6.3z" />
    </>,
  ),
  pin: icon(
    <path d="M14.7 2.2a1.4 1.4 0 0 1 2 0l5.1 5.1c.6.6.6 1.5 0 2-.8.8-2 1-3 .6l-3.2 3.2c.5 1.8 0 3.7-1.3 5a1.4 1.4 0 0 1-2 0l-3.4-3.4-5.2 5.9c-.4.4-1 .5-1.5.1-.4-.4-.4-1.1 0-1.5l5.9-5.2-3.4-3.4a1.4 1.4 0 0 1 0-2 5.1 5.1 0 0 1 5-1.3l3.2-3.2c-.4-1-.2-2.2.8-2.9z" />,
  ),
  // One line through two pieces.
  skewer: icon(
    <>
      <circle cx="8.3" cy="15.7" r="3.9" />
      <circle cx="15.7" cy="8.3" r="3.9" />
      <path d="M1.9 20.5l1.9-1.9 1.6 1.6-1.9 1.9a1.1 1.1 0 0 1-1.6-1.6zM20 2.2h1.8v1.8l-1.9 1.9-1.7-1.7zM11.2 11.2l1.6 1.6-.8.8-1.6-1.6z" />
    </>,
  ),
  // A piece steps aside and the line behind it opens.
  discoveredAttack: icon(
    <>
      <circle cx="6.4" cy="6.4" r="4.2" />
      <path d="M11.6 7.8l2.3-2.3 2.1 2.1-2.3 2.3zM3.3 19.2L12.6 9.9l2.1 2.1-9.3 9.3a1.5 1.5 0 0 1-2.1-2.1zM14.9 3.6h4.7c.5 0 .9.4.9.9v4.7c0 .8-1 1.2-1.5.6l-4.7-4.7c-.6-.5-.2-1.5.6-1.5z" />
    </>,
  ),
  // A pawn that has been given up.
  sacrifice: icon(
    <g transform="rotate(-68 12 13)">
      <path d="M12 1.8a4.7 4.7 0 0 1 3 8.3h1.2a1.2 1.2 0 0 1 0 2.4h-1c.3 2.5 1.2 4.3 3.1 5.8.4.3.6.7.6 1.2v.9c0 1-.8 1.8-1.8 1.8H6.9c-1 0-1.8-.8-1.8-1.8v-.9c0-.5.2-.9.6-1.2 1.9-1.5 2.8-3.3 3.1-5.8h-1a1.2 1.2 0 0 1 0-2.4H9a4.7 4.7 0 0 1 3-8.3z" />
    </g>,
  ),
  // A king and one last pawn.
  endgame: icon(
    <>
      <path d="M7.3 1.5h2.2v1.7h1.7v2.2H9.5v1.2c2 .2 3.5 1 3.5 2.2 0 1.6-1.2 2.7-1.9 4.3h.7v2.2h-.9c.2 1.9.8 3.3 2 4.6.2.2.3.5.3.8v1.4H3.6v-1.4c0-.3.1-.6.3-.8 1.2-1.3 1.8-2.7 2-4.6H5v-2.2h.7C5 11.5 3.8 10.4 3.8 8.8c0-1.2 1.5-2 3.5-2.2V5.4H5.6V3.2h1.7z" />
      <path d="M18.2 11.2a2.9 2.9 0 0 1 1.9 5.1h.8v1.7h-.7c.2 1.2.6 2 1.6 2.8.2.2.3.4.3.7v.6h-7.6v-.6c0-.3.1-.5.3-.7 1-.8 1.4-1.6 1.6-2.8h-.8v-1.7h.8a2.9 2.9 0 0 1 1.8-5.1z" />
    </>,
  ),
  // The crown that is about to fall.
  mate: icon(
    <path d="M3.2 6.3c.9-.5 2 .2 2.7.9l2.7 2.6 2.3-5.3a1.2 1.2 0 0 1 2.2 0l2.3 5.3 2.7-2.6c.7-.7 1.8-1.4 2.7-.9.9.5.8 1.7.6 2.6l-1.9 7.2H4.5L2.6 8.9c-.2-.9-.3-2.1.6-2.6zM4.7 17.7h14.6v2.1c0 .6-.5 1.1-1.1 1.1H5.8c-.6 0-1.1-.5-1.1-1.1z" />,
  ),
}
