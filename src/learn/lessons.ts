import type { PieceType, Square } from '../core/index.ts'
import type { Goal } from './goals.ts'

export interface Task {
  fen: string
  /** What to do, said to someone who has never played. */
  text: string
  goal: Goal
  done: string
  /** Only this kind of piece moves. The others are there to be in the way. */
  only?: PieceType
  /** The move that led here, when it matters. */
  last?: readonly [Square, Square]
}

export interface Lesson {
  id: string
  title: string
  /** One line for the list. */
  note: string
  /** The figure that stands for it. */
  piece: PieceType
  tasks: readonly Task[]
  /** What to remember. */
  tip: string
}

export interface Chapter {
  id: string
  title: string
  lessons: readonly Lesson[]
}

const coins = (par: number, ...squares: Square[]): Goal => ({ kind: 'coins', coins: squares, par })
const clear = (par: number): Goal => ({ kind: 'clear', par })

const PIECES: readonly Lesson[] = [
  {
    id: 'rook',
    title: 'The rook',
    note: 'Straight lines',
    piece: 'r',
    tip: 'Rooks are strongest on lines with no pawns on them.',
    tasks: [
      { fen: '8/8/8/8/8/8/8/R7 w - - 0 1', only: 'r', goal: coins(1, 'a7'), text: 'The rook moves in a straight line, as far as it likes. Tap the rook, then the coin.', done: 'That is how a rook moves.' },
      { fen: '8/8/8/8/8/8/2R5/8 w - - 0 1', only: 'r', goal: coins(2, 'c7', 'g7'), text: 'Up, down, left or right, but never diagonally. Collect both coins.', done: 'Two moves, two coins.' },
      { fen: '8/8/8/8/8/P7/8/R7 w - - 0 1', only: 'r', goal: coins(3, 'a5'), text: "Your own pawn is in the way, and a rook can't jump over it. Go around.", done: 'A rook always needs a clear path.' },
      { fen: '8/3p2p1/8/8/8/3R4/6p1/8 w - - 0 1', only: 'r', goal: clear(3), text: 'To take a piece, move onto its square. Take all three pawns.', done: 'All gone. Every piece except the pawn takes the same way it moves.' },
    ],
  },
  {
    id: 'bishop',
    title: 'The bishop',
    note: 'Diagonals',
    piece: 'b',
    tip: 'Each bishop stays on one color for the whole game. Together they cover the board.',
    tasks: [
      { fen: '8/8/8/8/8/8/8/2B5 w - - 0 1', only: 'b', goal: coins(1, 'h6'), text: 'The bishop moves diagonally, as far as it likes. Collect the coin.', done: 'Straight across the board in one move.' },
      { fen: '8/8/8/8/8/8/8/5B2 w - - 0 1', only: 'b', goal: coins(2, 'b5', 'e8'), text: 'Collect both coins.', done: 'A bishop can change direction with every move.' },
      { fen: '8/8/8/8/8/8/8/2B2B2 w - - 0 1', only: 'b', goal: coins(2, 'g5', 'b5'), text: 'A bishop never leaves the color it starts on. That is why you have two. Collect both coins.', done: 'One bishop for the dark squares, one for the light.' },
      { fen: '3n4/8/1n6/6n1/8/4B3/8/8 w - - 0 1', only: 'b', goal: clear(3), text: 'Take all three knights.', done: 'Well taken.' },
    ],
  },
  {
    id: 'queen',
    title: 'The queen',
    note: 'The strongest piece',
    piece: 'q',
    tip: 'The queen is worth the most, so keep her away from smaller pieces that could take her.',
    tasks: [
      { fen: '8/8/8/8/8/8/8/3Q4 w - - 0 1', only: 'q', goal: coins(2, 'd7', 'h3'), text: 'The queen moves like a rook and like a bishop. Collect both coins.', done: 'Straight and diagonal, all in one piece.' },
      { fen: '8/8/8/8/8/8/8/Q7 w - - 0 1', only: 'q', goal: coins(3, 'e5', 'h8', 'h2'), text: 'Three coins, three moves.', done: 'She gets everywhere.' },
      { fen: '3r3n/8/8/8/3Q4/2n4b/8/8 w - - 0 1', only: 'q', goal: clear(4), text: 'Take all four pieces.', done: 'The board is yours.' },
    ],
  },
  {
    id: 'king',
    title: 'The king',
    note: 'One step at a time',
    piece: 'k',
    tip: 'Lose the king and you lose the game, so keep him behind his pawns while queens are around.',
    tasks: [
      { fen: '8/8/8/8/4K3/8/8/8 w - - 0 1', only: 'k', goal: coins(3, 'd5', 'e6', 'f7'), text: 'The king moves one step in any direction. Collect the three coins.', done: 'Slow, but he goes wherever he wants.' },
      { fen: '8/8/8/3p4/8/8/4K3/8 w - - 0 1', only: 'k', goal: coins(3, 'e5'), text: 'The king may never step onto an attacked square. The pawn guards the two squares diagonally in front of it. Go around them.', done: 'The king found a safe way.' },
      { fen: '8/8/8/8/8/2n5/1K6/8 w - - 0 1', only: 'k', goal: clear(1), text: 'He can take pieces too, if nothing protects them. Take the knight.', done: 'The king can fight.' },
    ],
  },
  {
    id: 'knight',
    title: 'The knight',
    note: 'It jumps',
    piece: 'n',
    tip: 'A knight reaches eight squares from the center, but only two from a corner.',
    tasks: [
      { fen: '8/8/8/8/8/8/8/6N1 w - - 0 1', only: 'n', goal: coins(1, 'f3'), text: 'The knight moves like the letter L: two squares in one direction, then one to the side. Collect the coin.', done: 'That is the jump.' },
      { fen: '8/8/8/8/8/8/8/1N6 w - - 0 1', only: 'n', goal: coins(3, 'c3', 'd5', 'f6'), text: 'Every jump changes the color it stands on. Collect the three coins.', done: 'Hop, hop, hop.' },
      { fen: '8/8/8/3PPP2/3PNP2/3PPP2/8/8 w - - 0 1', only: 'n', goal: coins(2, 'f6', 'd7'), text: 'The knight is the only piece that can jump over others. Get out of here.', done: 'Nothing can shut it in.' },
      { fen: '8/8/5p2/3p4/8/2p5/8/1N6 w - - 0 1', only: 'n', goal: clear(3), text: 'Take all three pawns.', done: 'Three jumps, three pawns.' },
    ],
  },
  {
    id: 'pawn',
    title: 'The pawn',
    note: 'Small, with big plans',
    piece: 'p',
    tip: 'Pawns are the only pieces that never go back, so think twice before you push one.',
    tasks: [
      { fen: '8/8/8/8/8/8/4P3/8 w - - 0 1', only: 'p', goal: coins(1, 'e4'), text: 'A pawn moves straight ahead. From where it starts, it may take two steps at once.', done: 'Only the first move can be that long.' },
      { fen: '8/8/8/8/2P5/8/8/8 w - - 0 1', only: 'p', goal: coins(2, 'c5', 'c6'), text: 'After that, it goes one step at a time.', done: 'Step by step.' },
      { fen: '8/6p1/5p2/4p3/3P4/8/8/8 w - - 0 1', only: 'p', goal: clear(3), text: 'A pawn takes differently from how it moves: one step diagonally. Take all three.', done: 'It takes diagonally, and never straight ahead.' },
      { fen: '8/1P6/8/8/8/8/8/8 w - - 0 1', only: 'p', goal: { kind: 'move', want: 'promote' }, text: 'A pawn that reaches the last row becomes another piece. Make it a queen.', done: 'From the smallest piece to the strongest.' },
    ],
  },
]

const RULES: readonly Lesson[] = [
  {
    id: 'taking',
    title: 'Taking pieces',
    note: 'Free, or protected?',
    piece: 'r',
    tip: 'Before you take something, ask what can take you back.',
    tasks: [
      { fen: '4k3/pp6/8/3n4/8/8/3R4/4K3 w - - 0 1', goal: { kind: 'move', want: 'free' }, text: 'Nothing protects the black knight. Take it.', done: 'A knight for nothing.' },
      { fen: '4k3/pp3ppp/4p3/3n4/6b1/8/PPP2PPP/3QK3 w - - 0 1', goal: { kind: 'move', want: 'free' }, text: 'The queen can take the knight or the bishop. A pawn protects one of them. Take the other.', done: 'Right. Taking the knight would have cost you the queen.' },
      { fen: '3rk3/ppp2ppp/8/3b4/8/2N5/PPP2PPP/3RK3 w - - 0 1', goal: { kind: 'move', want: 'worth' }, text: 'A rook protects the bishop, but you attack it twice. Take it, and take back if you have to.', done: 'Two attackers against one protector win a piece.' },
    ],
  },
  {
    id: 'safety',
    title: 'Safe pieces',
    note: 'Move away or protect',
    piece: 'n',
    tip: "After every move of the other side, ask: what does it attack now?",
    tasks: [
      { fen: '4k3/ppp2ppp/8/8/3p4/2N5/PPP2PPP/4K3 w - - 0 1', goal: { kind: 'move', want: 'safe' }, text: 'The pawn attacks your knight. Move the knight to a square where nothing can take it.', done: 'Safe again.' },
      { fen: '3rk3/ppp2ppp/8/8/3N4/8/PPP1PPPP/4K3 w - - 0 1', goal: { kind: 'move', want: 'guard' }, text: 'The rook attacks your knight. This time leave the knight there, and protect it with a pawn.', done: 'If the rook takes now, your pawn takes the rook.' },
      { fen: '4k3/ppp2p1p/6p1/7Q/8/8/PPP2PPP/4K3 w - - 0 1', goal: { kind: 'move', want: 'safe' }, text: 'The pawn attacks your queen. Take her to safety.', done: 'Never trade a queen for a pawn.' },
    ],
  },
  {
    id: 'check',
    title: 'Check',
    note: 'Attack the king',
    piece: 'b',
    tip: 'Check only helps if it leads somewhere. The other side gets a move too.',
    tasks: [
      { fen: '4k3/ppp2ppp/8/8/8/8/PPP2PPP/R5K1 w - - 0 1', goal: { kind: 'move', want: 'check' }, text: 'Attacking the king is called check. Give check with the rook.', done: 'The king is in check and has to react.' },
      { fen: '4k3/pp4pp/8/8/4N3/8/PP4PP/4K3 w - - 0 1', goal: { kind: 'move', want: 'check' }, text: 'Give check with the knight, from a square where nothing can take it.', done: 'A knight gives check from a distance, and nothing can block it.' },
      { fen: '4k3/ppp3pp/5p2/8/8/8/PPP2PPP/3Q2K1 w - - 0 1', goal: { kind: 'move', want: 'check' }, text: 'Now with the queen. Keep her safe.', done: 'Check.' },
    ],
  },
  {
    id: 'escape',
    title: 'Out of check',
    note: 'Three ways out',
    piece: 'k',
    tip: 'Step away, block or take. If none of the three works, it is checkmate.',
    tasks: [
      { fen: '4r1k1/5ppp/8/8/8/8/3P1P2/4K3 w - - 0 1', goal: { kind: 'move', want: 'step-away' }, text: 'Your king is in check from the rook. Step out of its line.', done: 'The first way: step away.' },
      { fen: '6k1/5ppp/8/8/1B6/8/5PPP/r5K1 w - - 0 1', goal: { kind: 'move', want: 'block' }, text: 'This time the king has nowhere to go. Put a piece between him and the rook.', done: 'The second way: block.' },
      { fen: '6k1/5ppp/8/8/8/2B5/5PPP/r5K1 w - - 0 1', goal: { kind: 'move', want: 'take-attacker' }, text: 'Even better: take the piece that gives check.', done: 'The third way: take the attacker. And you won a rook.' },
    ],
  },
  {
    id: 'mate',
    title: 'Checkmate',
    note: 'How games are won',
    piece: 'q',
    tip: 'Checkmate is check with no way out. It ends the game at once.',
    tasks: [
      { fen: '7k/R7/8/1R6/8/8/8/7K w - - 0 1', goal: { kind: 'move', want: 'mate' }, text: 'One rook already guards the row in front of the king. Give check with the other one.', done: 'Checkmate. Two rooks work like a ladder.' },
      { fen: '4k3/8/4K3/8/8/8/8/Q7 w - - 0 1', goal: { kind: 'move', want: 'mate' }, text: 'Your king guards the squares in front of the black king. Finish with the queen.', done: 'Checkmate. The king helps the queen.' },
      { fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', goal: { kind: 'move', want: 'mate' }, text: "The black king is shut in by his own pawns. Use it.", done: 'Checkmate on the back row. Watch out for this one yourself.' },
      { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', goal: { kind: 'move', want: 'mate' }, text: 'Your bishop and your queen look at the same pawn next to the king.', done: "Checkmate in four moves. It is called the scholar's mate." },
      { fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', goal: { kind: 'move', want: 'mate' }, text: 'The king is boxed in by his own pieces. Which piece can jump in?', done: 'Checkmate with a single knight.' },
    ],
  },
  {
    id: 'stalemate',
    title: 'Stalemate',
    note: 'A draw by accident',
    piece: 'k',
    tip: 'When you are far ahead, always leave the other king a square until you can give checkmate.',
    tasks: [
      { fen: '7k/5K2/8/8/8/8/6Q1/8 w - - 0 1', goal: { kind: 'move', want: 'mate' }, text: "If a side has no legal move but isn't in check, the game is a draw. That is stalemate. Avoid it, and give checkmate.", done: 'Checkmate. One careless queen move would have thrown the win away.' },
      { fen: 'k7/3Q4/1K6/8/8/8/8/8 w - - 0 1', goal: { kind: 'move', want: 'mate' }, text: 'Once more: checkmate, not stalemate.', done: 'You kept the win.' },
    ],
  },
  {
    id: 'castling',
    title: 'Castling',
    note: 'King and rook together',
    piece: 'r',
    tip: "It works once, if neither the king nor that rook has moved, and never while in check.",
    tasks: [
      { fen: '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K2R w K - 0 1', goal: { kind: 'move', want: 'castle' }, text: 'Once in a game, king and rook may move together. Move the king two squares to the right.', done: 'The king is safe in the corner and the rook joins the game.' },
      { fen: '4k3/pppppppp/8/8/8/8/PPPPPPPP/R3K3 w Q - 0 1', goal: { kind: 'move', want: 'castle' }, text: 'It works to the other side too. Move the king two squares to the left.', done: 'That is castling on the long side.' },
      { fen: '4k3/ppp2ppp/8/8/2b5/8/PPPP1PPP/R3K2R w KQ - 0 1', goal: { kind: 'move', want: 'castle' }, text: "The king may not cross an attacked square. The bishop guards one of them. Castle to the side where it's allowed.", done: 'Right. The bishop made the other side forbidden.' },
    ],
  },
  {
    id: 'en-passant',
    title: 'En passant',
    note: 'The strangest rule',
    piece: 'p',
    tip: 'You have to take at once. One move later the chance is gone.',
    tasks: [
      { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', last: ['d7', 'd5'], goal: { kind: 'move', want: 'en-passant' }, text: 'The black pawn just moved two squares and landed next to yours. You may take it as if it had moved only one.', done: 'That is en passant, French for "in passing".' },
      { fen: '4k3/8/8/2pPp3/8/8/8/4K3 w - c6 0 2', last: ['c7', 'c5'], goal: { kind: 'move', want: 'en-passant' }, text: 'Two pawns stand next to yours, but only the one that just moved can be taken.', done: 'Exactly. The other one moved too long ago.' },
    ],
  },
  {
    id: 'promotion',
    title: 'Promotion',
    note: 'A new queen',
    piece: 'q',
    tip: 'You can have two or more queens. Near the end of a game, one pawn often decides it.',
    tasks: [
      { fen: '8/1P4k1/8/8/8/8/8/4K3 w - - 0 1', goal: { kind: 'move', want: 'promote' }, text: 'One more step. Make it a queen.', done: 'A queen for a pawn.' },
      { fen: '2r3k1/1P3ppp/8/8/8/8/5PPP/6K1 w - - 0 1', goal: { kind: 'move', want: 'promote' }, text: 'The rook is waiting on the last row. Find the way to a queen that it can not take.', done: 'You took the rook and got a queen in one move.' },
      { fen: '8/3q1P1k/8/8/8/8/8/6K1 w - - 0 1', goal: { kind: 'move', want: 'knight-promotion' }, text: 'A pawn can also become a rook, a bishop or a knight. Choose the one that attacks king and queen at once.', done: 'Check, and next you take the queen.' },
    ],
  },
]

const WINNING: readonly Lesson[] = [
  {
    id: 'values',
    title: 'Piece values',
    note: 'Good and bad trades',
    piece: 'q',
    tip: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9. The king is worth the whole game.',
    tasks: [
      { fen: '4k3/8/8/2r2n2/3P2P1/8/8/4K3 w - - 0 1', goal: { kind: 'move', want: 'worth' }, text: 'A pawn counts 1, a knight or bishop 3, a rook 5 and a queen 9. Take the piece that is worth more.', done: 'A rook is worth 5, a knight only 3.' },
      { fen: '4k3/pp1b1ppp/2p3r1/4N3/8/8/PPPP1PPP/4K3 w - - 0 1', goal: { kind: 'move', want: 'worth' }, text: 'Everything your knight can take is protected, so you will lose it. Get as much as you can for it.', done: 'A rook for a knight is a good trade.' },
      { fen: '3qk3/ppp2ppp/8/3r4/8/5B2/PPP2PPP/3RK3 w - - 0 1', goal: { kind: 'move', want: 'worth' }, text: 'Two of your pieces can take the rook, and the queen protects it. Which one should take first?', done: 'Take with the cheaper piece first.' },
    ],
  },
  {
    id: 'fork',
    title: 'The fork',
    note: 'Two targets at once',
    piece: 'n',
    tip: 'Knights are the best at this. Look for squares from which one could jump to two pieces.',
    tasks: [
      { fen: 'r3k3/pp3ppp/8/3N4/8/8/PPP2PPP/4K3 w - - 0 1', goal: { kind: 'move', want: 'fork' }, text: 'One piece attacks two at once: that is a fork. Attack the king and the rook together.', done: 'The king has to move, and you take the rook.' },
      { fen: '4k3/ppp2ppp/2n1n3/8/3PP3/8/PPP2PPP/4K3 w - - 0 1', goal: { kind: 'move', want: 'fork' }, text: 'Even a pawn can do it. Attack both knights.', done: 'Only one of them can get away.' },
      { fen: 'r1bqkb1r/pppp1pp1/2n2n1p/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5', goal: { kind: 'move', want: 'fork' }, text: 'This happens in real games. Attack the queen and the rook, with your bishop behind you.', done: "The king can't take the knight, because your bishop protects it." },
    ],
  },
  {
    id: 'pin',
    title: 'The pin',
    note: 'A piece that can not move',
    piece: 'b',
    tip: 'Attack a pinned piece again, with a pawn if you can. It can not run away.',
    tasks: [
      { fen: '4k3/ppp2ppp/4n3/8/8/8/PPP2PPP/R5K1 w - - 0 1', goal: { kind: 'move', want: 'pin' }, text: 'If the knight moved, the king would be in check. That is a pin. Put the rook on the line that does it.', done: 'The knight is stuck.' },
      { fen: '4k3/ppp2ppp/2n5/8/8/8/PPP2PPP/4KB2 w - - 0 1', goal: { kind: 'move', want: 'pin' }, text: 'Bishops pin along diagonals. Pin the knight to the king.', done: 'Pinned. You see this in many openings.' },
    ],
  },
  {
    id: 'opening',
    title: 'First moves',
    note: 'Center, pieces, king',
    piece: 'p',
    tip: 'Center first, then knights and bishops, then castle. After that, look for a plan.',
    tasks: [
      { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', goal: { kind: 'move', want: 'center' }, text: 'First, take space in the middle. Move a center pawn two squares.', done: 'It takes space and lets your bishop and queen out.' },
      { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', goal: { kind: 'move', want: 'develop-knight' }, text: 'Next, bring out your pieces. Knights go toward the center.', done: 'From here the knight reaches the middle of the board.' },
      { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', goal: { kind: 'move', want: 'develop-bishop' }, text: 'Now a bishop. Any safe square is good.', done: 'And the way is clear for castling.' },
      { fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', goal: { kind: 'move', want: 'castle' }, text: 'Last, bring your king to safety.', done: 'Center, pieces, king. You are ready to play.' },
    ],
  },
]

export const CHAPTERS: readonly Chapter[] = [
  { id: 'pieces', title: 'The pieces', lessons: PIECES },
  { id: 'rules', title: 'The rules', lessons: RULES },
  { id: 'winning', title: 'Winning', lessons: WINNING },
]

export const LESSONS: readonly Lesson[] = CHAPTERS.flatMap((chapter) => chapter.lessons)

export const findLesson = (id: string): Lesson | null => LESSONS.find((lesson) => lesson.id === id) ?? null

export const lessonAfter = (id: string): Lesson | null => LESSONS[LESSONS.findIndex((lesson) => lesson.id === id) + 1] ?? null
