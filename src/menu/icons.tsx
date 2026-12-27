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

export const CrownIcon = icon(<path d="M3.2 6.3c.9-.5 2 .2 2.7.9l2.7 2.6 2.3-5.3a1.2 1.2 0 0 1 2.2 0l2.3 5.3 2.7-2.6c.7-.7 1.8-1.4 2.7-.9.9.5.8 1.7.6 2.6l-1.9 7.2H4.5L2.6 8.9c-.2-.9-.3-2.1.6-2.6zM4.7 17.7h14.6v2.1c0 .6-.5 1.1-1.1 1.1H5.8c-.6 0-1.1-.5-1.1-1.1z" />)
/** A flame, for solving without a break. */
export const StreakIcon = icon(
  <path d="M13.6 1.6c.7 3.2-.4 5-1.9 6.9-.5-1.1-1.2-1.9-2.2-2.6.1 3-4.9 5.6-4.9 10.2 0 3.9 3.3 6.4 7.4 6.400s7.4-2.7 7.4-6.9c0-5.9-4.6-7.7-5.8-14zM12.1 20.100c-1.8 0-3.1-1.1-3.1-2.8 0-2 2-2.9 2.3-4.7 2 .9 3.9 2.5 3.9 4.7 0 1.7-1.3 2.8-3.1 2.800z" fillRule="evenodd" />,
)

/** Columns, for statistics. */
export const ChartIcon = icon(<path d="M3 11.5h4.6V21H3zM9.7 3h4.6v18H9.7zM16.4 7.5H21V21h-4.6z" />)
/** A cup, for trophies. */
export const CupIcon = icon(
  <path
    fillRule="evenodd"
    d="M6.5 2.5h11v2H22v3.2a4.9 4.9 0 0 1-4.9 4.9h-.3a5.7 5.7 0 0 1-3.3 2.9v2.5h3.200v3.5H7.3v-3.5h3.200v-2.5a5.7 5.7 0 0 1-3.3-2.9h-.3A4.9 4.9 0 0 1 2 7.7V4.5h4.5zM4.4 6.9v.8c0 1.3.9 2.3 2.1 2.5V6.9zm15.2 0h-2.100v3.3a2.5 2.5 0 0 0 2.1-2.5z"
  />,
)
/** Two pawns, for friends. */
export const FriendsIcon = icon(
  <>
    <path d="M8.3 3.4a4 4 0 0 1 2.6 7h.9a1 1 0 0 1 0 2h-.7c.3 2.2 1.1 3.7 2.7 5 .4.3.6.7.6 1.1v.9c0 .9-.7 1.6-1.6 1.6H3.8c-.9 0-1.6-.7-1.6-1.6v-.9c0-.4.2-.8.6-1.1 1.6-1.3 2.4-2.8 2.7-5h-.7a1 1 0 0 1 0-2h.9a4 4 0 0 1 2.6-7z" />
    <path d="M16.7 5.1a3.5 3.5 0 0 1 2.3 6.1h.6a1 1 0 0 1 0 2h-.4c.3 1.7 1 2.9 2.3 3.9.4.3.6.7.6 1.1v1.3c0 .9-.7 1.5-1.5 1.5h-4.3c.1-.3.2-.7.2-1.1v-1.3c0-1.1-.5-2.1-1.3-2.8-.8-.7-1.4-1.4-1.7-2.3a2.9 2.9 0 0 0 .5-4.9A3.5 3.5 0 0 1 16.7 5.1z" />
  </>,
)
/** A magnifying glass. */
export const FindIcon = icon(
  <path fillRule="evenodd" d="M10.3 2.3a8 8 0 0 1 6.5 12.6l4.3 4.3a1.7 1.7 0 0 1-2.4 2.4l-4.3-4.3A8 8 0 1 1 10.3 2.3zm0 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10z" />,
)
/** Three steps with a star over the highest, for the leaderboard. */
export const PodiumIcon = icon(
  <path d="M12 1.5l1.3 2.6 2.9.4-2.1 2 .5 2.9L12 8l-2.6 1.4.5-2.9-2.1-2 2.9-.4zM8.9 10.8h6.2c.5 0 .8.3.8.8v9.9H8.1v-9.9c0-.5.3-.8.8-.8zM2.9 14.3h4v7.2H2.1v-6.4c0-.5.3-.8.8-.8zM17.1 16.7h4c.5 0 .8.3.8.8v4h-4.8z" />,
)
/** Two crossed swords, for a challenge. */
export const ChallengeIcon = icon(
  <path d="M2.8 2.5h3.6l12 12 1.2-1.2 1.7 1.7-2.3 2.3 2.5 2.5-1.9 1.9-2.5-2.5-2.3 2.3-1.7-1.7 1.2-1.2-11.5-11.5zM21.2 2.5v3.6l-5.6 5.6-2.5-2.5 4.5-6.7zM8.4 12.4l2.5 2.5-3.2 3.2 1.2 1.2-1.7 1.7-2.3-2.3-2.5 2.5-1.9-1.9 2.5-2.5-2.3-2.3 1.7-1.7 1.2 1.2z" />,
)

/** A board seen from above. The players around it are drawn by the icons below. */
const Table = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <path
    fillRule="evenodd"
    transform={`translate(${x} ${y}) scale(${size / 10})`}
    d="M1.2 0h7.6A1.2 1.2 0 0 1 10 1.2v7.6A1.2 1.2 0 0 1 8.8 10H1.2A1.2 1.2 0 0 1 0 8.8V1.2A1.2 1.2 0 0 1 1.2 0zM1.7 1.7V5H5V1.7zM5 5v3.3h3.3V5z"
  />
)
/** Both players on one side of the board. */
export const SideBySideIcon = icon(
  <>
    <Table x={5.5} y={1.5} size={13} />
    <circle cx="8.2" cy="19.6" r="2.9" />
    <circle cx="15.8" cy="19.6" r="2.9" />
  </>,
)
/** One player on each side of the board. */
export const AcrossIcon = icon(
  <>
    <Table x={6.4} y={6.4} size={11.2} />
    <circle cx="12" cy="2.9" r="2.7" />
    <circle cx="12" cy="21.1" r="2.7" />
  </>,
)
/** The board goes round. */
export const PassIcon = icon(
  <>
    <Table x={7.5} y={7.5} size={9} />
    <path d="M12 .9a11.1 11.1 0 0 1 10.3 7l1.3-.5-1.2 4.9-4.4-2.5 1.5-.6A8.3 8.3 0 0 0 12 3.7c-2 0-3.8.7-5.2 1.8L5 3.3A11 11 0 0 1 12 .9zM12 23.1a11.1 11.1 0 0 1-10.3-7l-1.3.5 1.2-4.9 4.4 2.5-1.5.6a8.3 8.3 0 0 0 7.5 5.5c2 0 3.8-.7 5.2-1.8l1.8 2.2a11 11 0 0 1-7 2.4z" />
  </>,
)
