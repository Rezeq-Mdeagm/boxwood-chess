import type { ReactNode } from 'react'
import { MARKS } from '../board/marks.ts'
import { CornerBoard } from '../ui/CornerBoard.tsx'
import { StillBoard } from '../ui/StillBoard.tsx'
import { findCategory } from './categories.ts'
import type { Category } from './categories.ts'

// Every kind of puzzle has a small inlaid picture. Most are built from the same six solid pieces.

const PAWN = 'M12 1.8a4.7 4.7 0 0 1 3 8.3h1.2a1.2 1.2 0 0 1 0 2.4h-1c.3 2.5 1.2 4.3 3.1 5.8.4.3.6.7.6 1.2v.9c0 1-.8 1.8-1.8 1.8H6.9c-1 0-1.8-.8-1.8-1.8v-.9c0-.5.2-.9.6-1.2 1.9-1.5 2.8-3.3 3.1-5.8h-1a1.2 1.2 0 0 1 0-2.4H9a4.7 4.7 0 0 1 3-8.3z'
const ROOK = 'M4.8 2.5h3.2v2h2.5v-2h3v2H16v-2h3.2v5.3l-2.3 1.9.7 8.3h1.2c.9 0 1.6.7 1.6 1.6v2H3.6v-2c0-.9.7-1.6 1.6-1.6h1.2l.7-8.3-2.3-1.9z'
const BISHOP = 'M12 1.5a1.7 1.7 0 0 1 1.2 2.9c2.6 1.9 4.3 4.6 4.3 7.2 0 1.9-1 3.5-2.6 4.5h1v2h-1.2c.3.9 1 1.5 2.2 1.9.6.2 1 .7 1 1.3v.8H6.1v-.8c0-.6.4-1.1 1-1.3 1.2-.4 1.9-1 2.2-1.9H8.1v-2h1c-1.6-1-2.6-2.6-2.6-4.5 0-2.6 1.7-5.3 4.3-7.2A1.7 1.7 0 0 1 12 1.5zm1.4 5.3l-2.7 4.6 1.5.9 2.7-4.6z'
const KNIGHT = 'M8.2 2.2l2.1 1.9c5.5.1 9 3.9 9 10.1 0 1.7-.2 3.2-.6 4.5h.4c.9 0 1.6.7 1.6 1.6v1.9H5.3v-1.9c0-.9.7-1.6 1.6-1.6h.6c.2-2.6 1.5-4.3 3.9-5.9-1.6.4-2.9 1.2-3.9 2.3-.7.7-1.8.9-2.6.3l-1.4-1c-.7-.5-.9-1.4-.5-2.2L6.5 6.3z'
const QUEEN = 'M4.2 4.4a1.5 1.5 0 0 1 1 2.6l2.3 3.6L9 5.3a1.6 1.6 0 1 1 1.6-.1L12 9.6l1.4-4.4a1.6 1.6 0 1 1 1.6.1l1.5 5.3L18.8 7a1.5 1.5 0 1 1 1.5.4l-2.1 9.1H5.8L3.7 7.4a1.5 1.5 0 0 1 .5-3zM5.6 18h12.8c.6 0 1.1.5 1.1 1.1v3.1h-15v-3.1c0-.6.5-1.1 1.1-1.1z'
const KING = 'M10.8 1.5h2.4v2h2v2.4h-2v1.5c3.3.3 5.8 1.7 5.8 3.9 0 2.3-1.7 3.5-2.7 5.5h.8V19h-1c.3.8.9 1.3 2 1.7.6.2.9.6.9 1.2v.4H5v-.4c0-.6.3-1 .9-1.2 1.1-.4 1.7-.9 2-1.7h-1v-2.2h.8c-1-2-2.7-3.2-2.7-5.5 0-2.2 2.5-3.6 5.8-3.9V5.9h-2V3.5h2z'
const SHIELD = 'M12 1.7l8.3 2.9v6.2c0 5.3-3.4 9.3-8.3 11.5-4.9-2.2-8.3-6.2-8.3-11.5V4.6z'

/** A board whose right half is filled, with an arrow cut into it. */
const HALF = 'M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm.4 2.4v15.2h7.6V4.4zM17 6l3.8 4.6h-2.3v7.6h-3v-7.6h-2.3z'

const Piece = ({ d, x = 0, y = 0, size = 1 }: { d: string; x?: number; y?: number; size?: number }) => (
  <path d={d} fillRule="evenodd" transform={`translate(${x} ${y}) scale(${size})`} />
)

const PICTURES: Record<string, ReactNode> = {
  // ---- Mates ----
  mate: <path d="M3.2 6.3c.9-.5 2 .2 2.7.9l2.7 2.6 2.3-5.3a1.2 1.2 0 0 1 2.2 0l2.3 5.3 2.7-2.6c.7-.7 1.8-1.4 2.7-.9.9.5.8 1.7.6 2.6l-1.9 7.2H4.5L2.6 8.9c-.2-.9-.3-2.1.6-2.6zM4.7 17.7h14.6v2.1c0 .6-.5 1.1-1.1 1.1H5.8c-.6 0-1.1-.5-1.1-1.1z" />,
  // The king stands behind its own pawns.
  backRankMate: (
    <>
      <Piece d={KING} x={5.6} y={-0.8} size={0.53} />
      <Piece d={PAWN} x={-0.9} y={13} size={0.45} />
      <Piece d={PAWN} x={6.6} y={13} size={0.45} />
      <Piece d={PAWN} x={14.1} y={13} size={0.45} />
    </>
  ),
  // Boxed in on every side.
  smotheredMate: (
    <>
      <path d="M2 2h6v6H2zM9 2h6v4.5H9zM16 2h6v6h-6zM2 9h4.5v6H2zM17.5 9H22v6h-4.5zM2 16h6v6H2zM9 18.5h6V22H9zM16 16h6v6h-6z" />
      <Piece d={KING} x={6.6} y={6.5} size={0.45} />
    </>
  ),
  operaMate: <path d="M9 3.8c0-.7.5-1.2 1.1-1.4l8.6-2c.9-.2 1.7.5 1.7 1.4v13.7a3.7 3.3 0 1 1-2.7-3.2V7.6l-6 1.4v9.7A3.7 3.3 0 1 1 9 15.5z" transform="translate(0 1.200)" />,
  pillsburysMate: (
    <>
      <Piece d={ROOK} x={-1.2} y={6.8} size={0.66} />
      <Piece d={BISHOP} x={11} y={0.4} size={0.56} />
    </>
  ),
  // A rook on each shoulder.
  epauletteMate: (
    <>
      <Piece d={KING} x={5.6} y={1.2} size={0.53} />
      <Piece d={ROOK} x={-2} y={11} size={0.44} />
      <Piece d={ROOK} x={15.4} y={11} size={0.44} />
    </>
  ),
  // ---- Tactics ----
  fork: (
    <>
      <circle cx="12" cy="19" r="3.4" />
      <circle cx="4.8" cy="5" r="3" />
      <circle cx="19.2" cy="5" r="3" />
      <path d="M10.6 15.4L6.3 9.1l1.9-1.2L12 13.5l3.8-5.6 1.9 1.2-4.3 6.3z" />
    </>
  ),
  pin: <path d="M14.7 2.2a1.4 1.4 0 0 1 2 0l5.1 5.1c.6.6.6 1.5 0 2-.8.8-2 1-3 .6l-3.2 3.2c.5 1.8 0 3.7-1.3 5a1.4 1.4 0 0 1-2 0l-3.4-3.4-5.2 5.9c-.4.4-1 .5-1.5.1-.4-.4-.4-1.1 0-1.5l5.9-5.2-3.4-3.4a1.4 1.4 0 0 1 0-2 5.1 5.1 0 0 1 5-1.3l3.2-3.2c-.4-1-.2-2.2.8-2.9z" />,
  skewer: (
    <>
      <circle cx="8.3" cy="15.7" r="3.9" />
      <circle cx="15.7" cy="8.3" r="3.9" />
      <path d="M1.9 20.5l1.9-1.9 1.6 1.6-1.9 1.9a1.1 1.1 0 0 1-1.6-1.6zM20 2.2h1.8v1.8l-1.9 1.9-1.7-1.7zM11.2 11.2l1.6 1.6-.8.8-1.6-1.6z" />
    </>
  ),
  discoveredAttack: (
    <>
      <circle cx="6.4" cy="6.4" r="4.2" />
      <path d="M11.6 7.8l2.3-2.3 2.1 2.1-2.3 2.3zM3.3 19.2L12.6 9.9l2.1 2.1-9.3 9.3a1.5 1.5 0 0 1-2.1-2.1zM14.9 3.6h4.7c.5 0 .9.4.9.9v4.7c0 .8-1 1.2-1.5.6l-4.7-4.7c-.6-.5-.2-1.5.6-1.5z" />
    </>
  ),
  // Two attackers at once.
  doubleCheck: (
    <>
      <Piece d={KING} x={5.3} y={-0.7} size={0.56} />
      <path d="M1.7 20.3l4-4-1.4-1.4c-.5-.5-.1-1.3.6-1.3h4.6c.4 0 .8.4.8.8V19c0 .7-.8 1-1.3.6l-1.4-1.4-4 4a1.4 1.4 0 0 1-1.9-1.9zM22.3 20.3l-4-4 1.4-1.4c.5-.5.1-1.3-.6-1.3h-4.6a.8.8 0 0 0-.8.8V19c0 .7.8 1 1.3.6l1.4-1.4 4 4a1.4 1.4 0 0 0 1.9-1.9z" />
    </>
  ),
  // Nothing around it but air.
  hangingPiece: (
    <>
      <Piece d={KNIGHT} x={5.2} y={5} size={0.58} />
      <circle cx="12" cy="12" r="10.3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="4.2 3.9" />
    </>
  ),
  trappedPiece: (
    <>
      <path d="M2.5 1.8h19v2.7h-19zM2.5 19.5h19v2.7h-19zM3.2 4h2.3v16H3.2zM18.5 4h2.3v16h-2.3zM8.2 4h1.7v3.2H8.2zM14.1 4h1.7v3.2h-1.7z" />
      <Piece d={PAWN} x={5.3} y={6.8} size={0.56} />
    </>
  ),
  capturingDefender: <path fillRule="evenodd" d={`${SHIELD}M8.900 6.900L7 8.800l3.100 3.100L7 15l1.900 1.900 3.100-3.100 3.100 3.100L17 15l-3.100-3.100L17 8.800l-1.900-1.900-3.100 3.100z`} />,
  xRayAttack: (
    <path
      fillRule="evenodd"
      d="M12 4.8c5 0 9 3.2 10.7 6.5.2.4.2 1 0 1.4C21 16 17 19.2 12 19.2S3 16 1.3 12.7a1.5 1.5 0 0 1 0-1.4C3 8 7 4.8 12 4.8zm0 2.7a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 2.3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z"
    />
  ),
  // ---- Attack ----
  // The half of the board where it happens.
  kingsideAttack: <path fillRule="evenodd" d={HALF} />,
  queensideAttack: <path fillRule="evenodd" d={HALF} transform="translate(24 0) scale(-1 1)" />,
  attackingF2F7: (
    <>
      <circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M10.9 0h2.2v4.5h-2.2zM10.9 19.5h2.2V24h-2.2zM0 10.9h4.5v2.2H0zM19.5 10.9H24v2.2h-4.5z" />
      <Piece d={PAWN} x={6} y={6} size={0.5} />
    </>
  ),
  // One piece steps aside, and the line to the king is open.
  discoveredCheck: (
    <>
      <Piece d={KING} x={10.8} y={-0.8} size={0.56} />
      <path d="M2.3 19.3l8-8 2.4 2.4-8 8a1.7 1.7 0 0 1-2.4-2.4z" />
      <circle cx="17.6" cy="18.6" r="3.7" />
    </>
  ),
  castling: (
    <>
      <path d="M2.4 2.7h14V.4l5.2 4-5.2 4V6h-14z" />
      <Piece d={KING} x={-1.6} y={8.6} size={0.62} />
      <Piece d={ROOK} x={10.8} y={9.6} size={0.56} />
    </>
  ),
  opening: <path d={MARKS.book.path} />,
  // ---- Brilliant ----
  sacrifice: (
    <g transform="rotate(-68 12 13)">
      <path d={PAWN} />
    </g>
  ),
  // A magnet.
  attraction: <path d="M3.5 2.5H9v9a3 3 0 0 0 6 0v-9h5.5v9a8.5 8.5 0 0 1-17 0zM3.5 6.3H9v2H3.5zM15 6.3h5.5v2H15z" fillRule="evenodd" />,
  // An arrow thrown off its path.
  deflection: (
    <path d="M2.2 19.3l8-8a1.6 1.6 0 0 1 2.2 0l2.8 2.8 2.6-2.6-1.6-1.6c-.6-.6-.2-1.6.6-1.6h5.1c.5 0 .9.4.9.9v5.1c0 .8-1 1.2-1.6.6l-1.2-1.2-3.7 3.7a1.6 1.6 0 0 1-2.2 0l-2.8-2.8-6.9 6.9a1.6 1.6 0 0 1-2.2-2.2zM5 3h14a1.3 1.3 0 0 1 0 2.6H5A1.3 1.3 0 0 1 5 3z" />
  ),
  // A way through.
  clearance: (
    <path d="M2.5 2.5h5v7.2h-5zM16.5 2.5h5v7.2h-5zM2.5 14.3h5v7.2h-5zM16.5 14.3h5v7.2h-5zM12.9 2.7l3 3.6c.5.6.1 1.5-.7 1.5h-1.6v12.5a1.6 1.6 0 0 1-3.2 0V7.8H8.8c-.8 0-1.2-.9-.7-1.5l3-3.6a1.2 1.2 0 0 1 1.8 0z" />
  ),
  // Something in the way of two friends.
  interference: (
    <>
      <circle cx="4.4" cy="12" r="3.4" />
      <circle cx="19.6" cy="12" r="3.4" />
      <path d="M10 2.5h4v19h-4z" />
    </>
  ),
  exposedKing: (
    <>
      <circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M10.9 0h2.2v4.5h-2.2zM10.9 19.5h2.2V24h-2.2zM0 10.9h4.5v2.2H0zM19.5 10.9H24v2.2h-4.5z" />
      <Piece d={KING} x={6.2} y={6} size={0.48} />
    </>
  ),
  // ---- Tricky ----
  quietMove: <path d="M14.8 2.3A10 10 0 1 0 21.9 15a8.3 8.3 0 0 1-7.1-12.7z" />,
  intermezzo: (
    <>
      <circle cx="12" cy="12" r="3.3" />
      <path d="M6.6 4.3a1.5 1.5 0 0 1 .2 2.1L2.5 12l4.3 5.6a1.5 1.5 0 1 1-2.4 1.9L-.4 12.9a1.5 1.5 0 0 1 0-1.8l4.8-6.6a1.5 1.5 0 0 1 2.2-.2zM17.4 4.3a1.5 1.5 0 0 0-.2 2.1l4.3 5.6-4.3 5.6a1.5 1.5 0 1 0 2.4 1.9l4.8-6.6a1.5 1.5 0 0 0 0-1.8l-4.8-6.6a1.5 1.5 0 0 0-2.2-.2z" />
    </>
  ),
  defensiveMove: <path d={SHIELD} />,
  // One pawn slips past another.
  enPassant: (
    <>
      <Piece d={PAWN} x={-1.3} y={9} size={0.62} />
      <path d="M12.2 11.9l5.3-5.3-1.7-1.7c-.6-.6-.2-1.6.6-1.6h5.2c.5 0 .9.4.9.9v5.2c0 .8-1 1.2-1.6.6l-1.7-1.7-5.3 5.3a1.2 1.2 0 0 1-1.7-1.7z" />
    </>
  ),
  underPromotion: (
    <>
      <Piece d={KNIGHT} x={0.5} y={6.3} size={0.73} />
      <path d="M17.9 1.5l4.6 4.6c.6.6.2 1.6-.6 1.6h-2.6v4.6h-2.8V7.7h-2.6c-.8 0-1.2-1-.6-1.6z" />
    </>
  ),
  zugzwang: <path d="M5 1.8h14a1.4 1.4 0 0 1 0 2.8h-.6c0 3.3-1.6 5.7-4.3 7.4 2.7 1.7 4.3 4.1 4.3 7.4h.6a1.4 1.4 0 0 1 0 2.8H5a1.4 1.4 0 0 1 0-2.8h.6c0-3.3 1.6-5.7 4.3-7.4-2.7-1.7-4.3-4.1-4.3-7.4H5a1.4 1.4 0 0 1 0-2.8zM12 13.9c-2 1.2-3.3 2.9-3.6 5.5h7.2c-.3-2.6-1.6-4.3-3.6-5.5z" fillRule="evenodd" />,
  // ---- Endings ----
  endgame: (
    <>
      <Piece d={KING} x={-1.3} y={2.6} size={0.83} />
      <Piece d={PAWN} x={13.4} y={12} size={0.46} />
    </>
  ),
  rookEndgame: <path d={ROOK} />,
  queenEndgame: <path d={QUEEN} />,
  bishopEndgame: <path d={BISHOP} fillRule="evenodd" />,
  knightEndgame: <path d={KNIGHT} />,
  pawnEndgame: <path d={PAWN} />,
  queenRookEndgame: (
    <>
      <Piece d={QUEEN} x={-1} y={0.5} size={0.64} />
      <Piece d={ROOK} x={10.5} y={9} size={0.6} />
    </>
  ),
  advancedPawn: (
    <>
      <Piece d={PAWN} x={5.3} y={11} size={0.56} />
      <path d="M12 0l6.2 5.8-1.9 2L12 3.8 7.7 7.8l-1.9-2zM12 5.2l5 4.7-1.7 1.8L12 8.6l-3.3 3.1L7 9.9z" />
    </>
  ),
  promotion: (
    <>
      <Piece d={PAWN} x={3.8} y={7.6} size={0.68} />
      <path d="M12 0l1.7 3.5 3.8.5-2.8 2.6.7 3.8L12 8.6l-3.4 1.8.7-3.8L6.5 4l3.8-.5z" transform="translate(6.900 -.4) scale(.78)" />
    </>
  ),
}

export const CategoryIcon = ({ id, size = 24 }: { id: string; size?: number }) => {
  const number = /^mateIn(\d)$/.exec(id)?.[1]
  return (
    <span className="category-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" overflow="visible">
        {PICTURES[number ? 'mate' : id] ?? PICTURES[findCategory(id)?.opening ? 'opening' : 'mate']}
      </svg>
      {number && <b>{number}</b>}
    </span>
  )
}

/** What stands on a category's tile: a small board where there is something to recognize, or a picture on a coin. The rim shows the medal. */
export const CategoryPicture = ({ category: { id, mate, opening } }: { category: Category }) =>
  mate || opening ? (
    <span className="category-board">{mate ? <CornerBoard pieces={mate} /> : opening && <StillBoard fen={opening.fen} orientation={opening.side} />}</span>
  ) : (
    <span className="category-coin">
      <CategoryIcon id={id} />
    </span>
  )
