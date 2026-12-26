/** How good a move was, or what kind of move it is. Shown as a small enamel pin on the square and beside the move. */
export type MarkKind =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'best'
  | 'good'
  | 'book'
  | 'mate'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'
  | 'right'
  | 'wrong'

export interface Mark {
  name: string
  /** What it means, for the legend. */
  meaning: string
  color: string
  /** A few characters, or the outline of a picture on a 24 by 24 grid. */
  text?: string
  path?: string
}

const STAR = 'M12 2.6l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.2l-5.8 3.2 1.3-6.5L2.7 9.4l6.5-.8z'
const TICK = 'M9.7 19.6a2 2 0 0 1-1.5-.6l-4.7-4.9a2 2 0 0 1 2.9-2.8l3.2 3.3 7.9-9.3a2 2 0 0 1 3 2.6L11.2 18.9a2 2 0 0 1-1.5.7z'
const CROSS = 'M7 4.5a1.8 1.8 0 0 0-2.5 2.5l5 5-5 5A1.8 1.8 0 0 0 7 19.5l5-5 5 5a1.8 1.8 0 0 0 2.5-2.5l-5-5 5-5A1.8 1.8 0 0 0 17 4.5l-5 5z'
const CROWN = 'M3.2 6.3c.9-.5 2 .2 2.7.9l2.7 2.6 2.3-5.3a1.2 1.2 0 0 1 2.2 0l2.3 5.3 2.7-2.6c.7-.7 1.8-1.4 2.7-.9.9.5.8 1.7.6 2.6l-1.9 7.2H4.5L2.6 8.9c-.2-.9-.3-2.1.6-2.6zM4.7 17.7h14.6v2.1c0 .6-.5 1.1-1.1 1.1H5.8c-.6 0-1.1-.5-1.1-1.1z'
const BOOK = 'M3 5.2c2.9-1 5.7-.8 8 .8v13.4c-2.3-1.5-5.1-1.7-8-.8zM21 5.2c-2.9-1-5.7-.8-8 .8v13.4c2.3-1.5 5.1-1.7 8-.8z'
const RING = 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 3.2a5.8 5.8 0 1 0 0 11.6 5.8 5.8 0 0 0 0-11.6zM12 9.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z'

export const MARKS: Record<MarkKind, Mark> = {
  brilliant: { name: 'Brilliant', meaning: 'Gives something up, and wins because of it', color: '#1562b8', text: '!!' },
  great: { name: 'Great', meaning: 'The only move that keeps the advantage', color: '#0c746b', text: '!' },
  tricky: { name: 'Tricky', meaning: 'Easy to overlook: no check and no capture, or a rare rule', color: '#7a3cc0', text: '!?' },
  best: { name: 'Best', meaning: "The engine's first choice", color: '#1b7341', path: STAR },
  mate: { name: 'Checkmate', meaning: 'Ends the game', color: '#93650a', path: CROWN },
  good: { name: 'Good', meaning: 'Keeps your chances as they were', color: '#46762f', path: TICK },
  book: { name: 'Book', meaning: 'A known opening move', color: '#7b4b22', path: BOOK },
  inaccuracy: { name: 'Inaccuracy', meaning: 'A little weaker than the best move', color: '#8d6200', text: '?!' },
  mistake: { name: 'Mistake', meaning: 'Gives away part of your chances', color: '#b84f16', text: '?' },
  miss: { name: 'Missed chance', meaning: "Lets the other side's mistake go unpunished", color: '#9a2f5b', path: RING },
  blunder: { name: 'Blunder', meaning: 'Gives away a lot', color: '#b3261a', text: '??' },
  right: { name: 'Right', meaning: 'The move the puzzle asks for', color: '#1b7341', path: TICK },
  wrong: { name: 'Wrong', meaning: 'Not the move the puzzle asks for', color: '#b3261a', path: CROSS },
}
