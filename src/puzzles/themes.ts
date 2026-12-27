/** What each puzzle theme means, in plain words. Tags come from the Lichess puzzle database. */
export const THEMES: Record<string, { name: string; text: string }> = {
  fork: { name: 'Fork', text: 'One piece attacked two targets at once. Only one of them could get away.' },
  pin: { name: 'Pin', text: "A piece couldn't move, or didn't dare to, because something more valuable stood right behind it." },
  skewer: { name: 'Skewer', text: 'A valuable piece was attacked and had to step aside, which left the piece behind it for the taking.' },
  discoveredAttack: { name: 'Discovered attack', text: 'One piece moved out of the way and opened up an attack from the piece behind it.' },
  discoveredCheck: { name: 'Discovered check', text: 'A piece moved away and uncovered a check from the piece behind it. The moving piece was free to go anywhere.' },
  doubleCheck: { name: 'Double check', text: "Two pieces gave check at once. Blocking or capturing can't stop both, so the king had to move." },
  sacrifice: { name: 'Sacrifice', text: 'Giving up material first won more back, or led to checkmate.' },
  mateIn1: { name: 'Mate in 1', text: 'One move ended the game. Always look at every check first.' },
  mateIn2: { name: 'Mate in 2', text: 'The first move left no good defense, and the second gave checkmate.' },
  mateIn3: { name: 'Mate in 3', text: 'Three moves of steady pressure, with every reply forced, ended in checkmate.' },
  mateIn4: { name: 'Mate in 4', text: 'A chain of four forcing moves ended in checkmate.' },
  mateIn5: { name: 'Mate in 5 or more', text: 'A long chain of forcing moves ended in checkmate.' },
  endgame: { name: 'Endgame', text: 'With few pieces left, small details decide the game: an active king, a passed pawn or the right tempo.' },
  pawnEndgame: { name: 'Pawn endgame', text: 'Only kings and pawns were left, so the race to promote decided everything.' },
  rookEndgame: { name: 'Rook endgame', text: 'With rooks and pawns left, activity matters more than a pawn.' },
  bishopEndgame: { name: 'Bishop endgame', text: 'With bishops and pawns left, the color of the squares decided who made progress.' },
  knightEndgame: { name: 'Knight endgame', text: 'With knights and pawns left, one jump at the right moment made the difference.' },
  queenEndgame: { name: 'Queen endgame', text: 'With queens left, checks and a safe king decided the game.' },
  queenRookEndgame: { name: 'Queen and rook endgame', text: 'With only heavy pieces left, king safety came first.' },
  backRankMate: { name: 'Back-rank mate', text: 'The king was shut in behind its own pawns, so a check along the back row was checkmate.' },
  smotheredMate: { name: 'Smothered mate', text: 'A knight gave checkmate to a king boxed in by its own pieces.' },
  hangingPiece: { name: 'Hanging piece', text: 'A piece was left without enough protection, so it could simply be taken.' },
  trappedPiece: { name: 'Trapped piece', text: 'A piece had no safe square left, so it was lost.' },
  capturingDefender: { name: 'Removing the defender', text: 'Taking the piece that guarded something left it unprotected.' },
  deflection: { name: 'Deflection', text: 'A defender was dragged away from the job it was doing.' },
  attraction: { name: 'Attraction', text: 'A piece was lured onto a bad square, where the next move could punish it.' },
  interference: { name: 'Interference', text: 'A piece landed between two enemy pieces and cut the link between them.' },
  intermezzo: { name: 'In-between move', text: 'Instead of the expected reply, a stronger threat came first.' },
  clearance: { name: 'Clearance', text: 'A piece left its square or line so that another could use it.' },
  xRayAttack: { name: 'X-ray', text: 'A piece attacked or defended through an enemy piece standing in the way.' },
  zugzwang: { name: 'Zugzwang', text: 'Every legal move made things worse, and passing is not allowed.' },
  quietMove: { name: 'Quiet move', text: 'A calm move, with no check or capture, set up a threat that could not be stopped.' },
  defensiveMove: { name: 'Defensive move', text: 'One precise move held everything together.' },
  promotion: { name: 'Promotion', text: 'A pawn reached the last row and became a stronger piece.' },
  underPromotion: { name: 'Underpromotion', text: "Promoting to a rook, bishop or knight worked where a queen wouldn't have." },
  advancedPawn: { name: 'Advanced pawn', text: 'A pawn deep in enemy territory was the real threat.' },
  enPassant: { name: 'En passant', text: 'The key move took a pawn en passant, right after it moved two squares.' },
  castling: { name: 'Castling', text: 'Castling was the strongest move: it tucked the king away and brought the rook out with a threat.' },
  exposedKing: { name: 'Exposed king', text: 'The king had little cover, so checks came easily.' },
  kingsideAttack: { name: 'Kingside attack', text: 'The attack was aimed at the king after it castled short.' },
  queensideAttack: { name: 'Queenside attack', text: 'The attack was aimed at the king after it castled long.' },
  attackingF2F7: { name: 'Attack on f2 or f7', text: 'The weakest pawn at the start is the one that only the king defends.' },
  crushing: { name: 'Winning a lot', text: 'The other side slipped, and the best move led to a winning position.' },
  advantage: { name: 'Gaining the upper hand', text: 'The best move turned a level game into a clear advantage.' },
  equality: { name: 'Saving the game', text: 'The position was bad, and one move brought it back to even.' },
  anastasiaMate: { name: "Anastasia's mate", text: 'A knight took away the escape squares while a rook gave mate along the edge.' },
  arabianMate: { name: 'Arabian mate', text: 'A knight protected the rook that gave mate to a king in the corner.' },
  bodenMate: { name: "Boden's mate", text: 'Two bishops gave mate on crossing diagonals.' },
  doubleBishopMate: { name: 'Two-bishop mate', text: 'Two bishops on neighboring diagonals gave mate.' },
  dovetailMate: { name: 'Dovetail mate', text: "A queen gave mate up close, with the king's own pieces blocking its two free squares." },
  hookMate: { name: 'Hook mate', text: 'A rook, a knight and a pawn worked together to give mate.' },
  operaMate: { name: 'Opera mate', text: 'A rook gave mate on the back row, protected by a bishop.' },
  epauletteMate: { name: 'Epaulette mate', text: "The king's own rooks stood on both sides of it and blocked its escape." },
  morphysMate: { name: "Morphy's mate", text: 'A bishop gave mate while a rook closed off the file next to the king.' },
  pillsburysMate: { name: "Pillsbury's mate", text: 'A rook gave mate along the open file while a bishop covered the corner.' },
  blindSwineMate: { name: 'Two rooks on the seventh', text: 'A pair of rooks on the seventh row hunted down the king.' },
  cornerMate: { name: 'Corner mate', text: 'A knight gave mate to a king stuck in the corner.' },
  killBoxMate: { name: 'Box mate', text: 'A queen and rook closed a box around the king.' },
  balestraMate: { name: 'Balestra mate', text: 'A bishop gave mate while the queen covered the way out.' },
  swallowstailMate: { name: "Swallow's tail mate", text: "A queen gave mate up close, with the king's own pieces behind it on both sides." },
  triangleMate: { name: 'Triangle mate', text: 'The queen and rook formed a triangle with the king and left it no way out.' },
  vukovicMate: { name: 'Vukovic mate', text: 'A rook and knight worked together, with the rook protected, to give mate at the edge.' },
  opening: { name: 'Early in the game', text: 'It happened in the first moves, while most pieces were still at home.' },
  collinearMove: { name: 'Sliding along the line', text: 'The attacked piece stayed on the same line and kept its threat alive.' },
}

/** Openings that puzzles are sorted by. The tag tells which opening the game began with. */
export const PLAYED_FROM: Record<string, string> = {
  italian: 'Italian Game',
  ruyLopez: 'Ruy Lopez',
  scotch: 'Scotch Game',
  vienna: 'Vienna Game',
  kingsGambit: "King's Gambit",
  fourKnights: 'Four Knights Game',
  petrov: "Petrov's Defense",
  philidor: 'Philidor Defense',
  sicilian: 'Sicilian Defense',
  french: 'French Defense',
  caroKann: 'Caro-Kann Defense',
  scandinavian: 'Scandinavian Defense',
  pirc: 'Pirc Defense',
  queensGambit: "Queen's Gambit",
  london: 'London System',
  slav: 'Slav Defense',
  kingsIndian: "King's Indian Defense",
  nimzoIndian: 'Nimzo-Indian Defense',
  benoni: 'Benoni Defense',
  dutch: 'Dutch Defense',
  english: 'English Opening',
}

/** Tags from the most telling to the least, so the explanation starts with the idea and not the setting. */
const ORDER = [
  'smotheredMate', 'backRankMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate', 'hookMate', 'operaMate',
  'epauletteMate', 'morphysMate', 'pillsburysMate', 'blindSwineMate', 'cornerMate', 'killBoxMate', 'balestraMate', 'swallowstailMate',
  'triangleMate', 'vukovicMate', 'underPromotion', 'zugzwang', 'enPassant', 'castling', 'doubleCheck', 'discoveredCheck', 'discoveredAttack',
  'interference', 'intermezzo', 'xRayAttack', 'skewer', 'fork', 'pin', 'deflection', 'attraction', 'clearance', 'sacrifice', 'quietMove',
  'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'capturingDefender', 'trappedPiece', 'defensiveMove', 'hangingPiece', 'promotion',
  'advancedPawn', 'attackingF2F7', 'exposedKing', 'kingsideAttack', 'queensideAttack', 'collinearMove', 'pawnEndgame', 'rookEndgame',
  'bishopEndgame', 'knightEndgame', 'queenEndgame', 'queenRookEndgame', 'endgame', 'opening', 'crushing', 'advantage', 'equality',
]

const rank = (theme: string) => {
  const index = ORDER.indexOf(theme)
  return index < 0 ? ORDER.length : index
}

/** The ideas behind a puzzle, most important first. */
export const explain = (themes: readonly string[]): { name: string; text: string }[] =>
  [...themes]
    .filter((theme) => THEMES[theme])
    .sort((a, b) => rank(a) - rank(b))
    .map((theme) => THEMES[theme] as { name: string; text: string })

export const themeName = (theme: string): string => THEMES[theme]?.name ?? theme

/** The opening of the game a puzzle comes from, if it is one of those in the list. */
export const openingOf = (themes: readonly string[]): string | null => {
  const tag = themes.find((theme) => PLAYED_FROM[theme])
  return tag ? (PLAYED_FROM[tag] as string) : null
}
