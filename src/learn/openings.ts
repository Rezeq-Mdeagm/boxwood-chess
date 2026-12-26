import type { Color } from '../core/index.ts'

// The moves and names come from the Lichess list of openings. A test plays every line through and checks
// that it ends in a named position of that list. The short descriptions are our own.

export interface OpeningLine {
  id: string
  moves: string
}

export interface OpeningStudy {
  id: string
  name: string
  /** The side you learn it for. */
  side: Color
  /** What both sides are after. */
  idea: string
  /** Half-moves to show on the small board. */
  show: number
  /** How the names in the list begin. */
  family: readonly string[]
  lines: readonly OpeningLine[]
}

const lines = (list: Record<string, string>): OpeningLine[] => Object.entries(list).map(([id, moves]) => ({ id, moves }))

export const OPENINGS: readonly OpeningStudy[] = [
  {
    id: 'italian',
    name: 'Italian Game',
    side: 'w',
    idea: 'The bishop goes to c4 and looks at f7, the weakest square next to the black king. You get your pieces out fast and castle early.',
    show: 5,
    family: ['Italian Game'],
    lines: lines({
      pianissimo: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 Nbd2 O-O O-O',
      greco: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3',
      'two-knights': 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 h6 O-O d6',
      'fried-liver': 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7',
      polerio: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Qf3',
      evans: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O Nge7',
    }),
  },
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez',
    side: 'w',
    idea: 'The bishop attacks the knight that protects the pawn on e5. White keeps up slow pressure on the center for a long time.',
    show: 5,
    family: ['Ruy Lopez'],
    lines: lines({
      closed: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3',
      exchange: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6',
      berlin: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8',
      open: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6',
      marshall: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5',
    }),
  },
  {
    id: 'scotch',
    name: 'Scotch Game',
    side: 'w',
    idea: 'White opens the center at once with d4. The game gets lively early, and there is less to remember than in most openings with e4.',
    show: 5,
    family: ['Scotch Game'],
    lines: lines({
      classical: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Nc2',
      mieses: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5',
      gambit: 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 e5',
    }),
  },
  {
    id: 'vienna',
    name: 'Vienna Game',
    side: 'w',
    idea: 'The knight comes to c3 first, so the f-pawn is still free to attack the center.',
    show: 3,
    family: ['Vienna Game', "Bishop's Opening: Vienna"],
    lines: lines({
      gambit: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7',
      quiet: 'e4 e5 Nc3 Nc6 Bc4 Nf6 d3',
      stanley: 'e4 e5 Nc3 Nf6 Bc4 Nxe4 Qh5 Nd6 Bb3 Be7',
    }),
  },
  {
    id: 'kings-gambit',
    name: "King's Gambit",
    side: 'w',
    idea: 'White offers a pawn on the second move to open the f-file and take over the center. Exciting, and risky for both kings.',
    show: 3,
    family: ["King's Gambit"],
    lines: lines({
      kieseritzky: 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6',
      abbazia: 'e4 e5 f4 exf4 Nf3 d5 exd5 Nf6',
      bishop: 'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 Ne7 Nc3 g5 d4 Bg7',
      declined: 'e4 e5 f4 Bc5 Nf3 d6 c3 Bg4 fxe5 dxe5 Qa4+',
    }),
  },
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    side: 'w',
    idea: "White offers the c-pawn to pull Black's pawn away from the center. It isn't a real gift: White can win it back.",
    show: 3,
    family: ["Queen's Gambit", 'Slav Defense', 'Tarrasch Defense'],
    lines: lines({
      orthodox: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6',
      exchange: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6',
      accepted: 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6',
      slav: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O Qe2',
      tarrasch: 'd4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3',
    }),
  },
  {
    id: 'london',
    name: 'London System',
    side: 'w',
    idea: 'White sets up the same way against almost everything: pawns on d4, e3 and c3, and the bishop on f4. Easy to learn and hard to crack.',
    show: 5,
    family: ['London System', "Queen's Pawn Game: London", 'Indian Defense: London'],
    lines: lines({
      classical: 'd4 d5 Nf3 Nf6 Bf4 c5 e3 Nc6 Nbd2 e6 c3',
      early: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3',
      fianchetto: 'd4 Nf6 Nf3 g6 Bf4 Bg7 e3 d6 h3 c5 Be2',
      'poisoned-pawn': 'd4 Nf6 Nf3 d5 Bf4 c5 e3 Qb6 Nc3',
    }),
  },
  {
    id: 'catalan',
    name: 'Catalan Opening',
    side: 'w',
    idea: "The bishop on g2 looks down the long diagonal at Black's queenside. The pressure lasts well into the endgame.",
    show: 7,
    family: ['Catalan Opening'],
    lines: lines({
      open: 'd4 Nf6 c4 e6 g3 d5 Bg2 dxc4 Nf3 Be7',
      closed: 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O Nbd7 Qc2 c6 b3',
      check: 'd4 Nf6 c4 e6 g3 d5 Bg2 dxc4 Qa4+ Nbd7 Qxc4',
    }),
  },
  {
    id: 'english',
    name: 'English Opening',
    side: 'w',
    idea: 'White starts from the side with the c-pawn and keeps the center flexible. The bishop often goes to g2.',
    show: 1,
    family: ['English Opening'],
    lines: lines({
      'four-knights': 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6',
      bishop: 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 Bb4',
      symmetrical: 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6',
      open: 'c4 c5 Nf3 Nf6 d4 cxd4 Nxd4 e6 Nc3 Nc6',
    }),
  },
  {
    id: 'sicilian',
    name: 'Sicilian Defense',
    side: 'b',
    idea: "Black fights for d4 from the side. The position is out of balance from the start, so both sides play to win. It is Black's most popular answer to e4.",
    show: 2,
    family: ['Sicilian Defense'],
    lines: lines({
      najdorf: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7',
      'english-attack': 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3',
      dragon: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4',
      sveshnikov: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5',
      maroczy: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3',
      alapin: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4',
      closed: 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6',
    }),
  },
  {
    id: 'french',
    name: 'French Defense',
    side: 'b',
    idea: "Black builds a solid chain of pawns and attacks White's center with c5. The bishop on c8 needs patience.",
    show: 4,
    family: ['French Defense'],
    lines: lines({
      winawer: 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7',
      classical: 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7',
      advance: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3',
      tarrasch: 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4',
      exchange: 'e4 e6 d4 d5 exd5 exd5 Nc3 Nf6 Bg5 Nc6',
    }),
  },
  {
    id: 'caro-kann',
    name: 'Caro-Kann Defense',
    side: 'b',
    idea: 'As solid as the French, but the bishop gets out before the door closes. Black gives White little to attack.',
    show: 4,
    family: ['Caro-Kann Defense'],
    lines: lines({
      classical: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7',
      advance: 'e4 c6 d4 d5 e5 Bf5 c3 e6 Be2',
      panov: 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Bb4',
      exchange: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4',
      karpov: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7',
    }),
  },
  {
    id: 'scandinavian',
    name: 'Scandinavian Defense',
    side: 'b',
    idea: 'Black attacks the pawn on e4 at once. The queen comes out early, but there is little to learn and White has few surprises.',
    show: 2,
    family: ['Scandinavian Defense'],
    lines: lines({
      classical: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5',
      lasker: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bg4 h3',
      bronstein: 'e4 d5 exd5 Qxd5 Nc3 Qd6 d4 Nf6 Nf3 a6',
      marshall: 'e4 d5 exd5 Nf6 d4 Nxd5',
    }),
  },
  {
    id: 'petrov',
    name: "Petrov's Defense",
    side: 'b',
    idea: "Black doesn't protect the e-pawn, but attacks White's. The pawns often disappear quickly, and the game stays calm.",
    show: 4,
    family: ["Petrov's Defense"],
    lines: lines({
      classical: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Be7 O-O Nc6 Re1',
      modern: 'e4 e5 Nf3 Nf6 d4 Nxe4 Bd3 d5 Nxe5 Bd6 O-O O-O c4 Bxe5',
      nimzowitsch: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 Nc3',
    }),
  },
  {
    id: 'pirc',
    name: 'Pirc Defense',
    side: 'b',
    idea: 'Black lets White build a big center, and then attacks it with pieces from a distance.',
    show: 6,
    family: ['Pirc Defense'],
    lines: lines({
      austrian: 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O',
      classical: 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6',
    }),
  },
  {
    id: 'declined',
    name: "Queen's Gambit Declined",
    side: 'b',
    idea: 'Black keeps a firm pawn in the center and brings out the pieces behind it. It has been trusted for more than a hundred years.',
    show: 4,
    family: ["Queen's Gambit Declined"],
    lines: lines({
      tartakower: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6',
      lasker: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 Ne4',
      'cambridge-springs': 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 e3 c6 Nf3 Qa5',
    }),
  },
  {
    id: 'slav',
    name: 'Slav Defense',
    side: 'b',
    idea: 'Black protects d5 with the c-pawn, so the bishop on c8 can still get out. Taking on c4 is always in the air.',
    show: 4,
    family: ['Slav Defense', 'Semi-Slav Defense'],
    lines: lines({
      czech: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 Ne5',
      exchange: 'd4 d5 c4 c6 cxd5 cxd5 Nc3 Nf6 Nf3 Nc6 Bf4 Bf5',
      meran: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5',
    }),
  },
  {
    id: 'kings-indian',
    name: "King's Indian Defense",
    side: 'b',
    idea: 'White takes the center and the queenside. Black answers with e5 and an attack on the king.',
    show: 8,
    family: ["King's Indian Defense"],
    lines: lines({
      classical: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1',
      samisch: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5',
      fianchetto: 'd4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6 O-O Nbd7 Nc3 e5 e4',
      'four-pawns': 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4 O-O Nf3 c5 d5 e6 Be2',
    }),
  },
  {
    id: 'nimzo-indian',
    name: 'Nimzo-Indian Defense',
    side: 'b',
    idea: 'The bishop pins the knight on c3 and stops White from playing e4. Black often gives up the bishop to damage the pawns.',
    show: 6,
    family: ['Nimzo-Indian Defense'],
    lines: lines({
      gligoric: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O dxc4 Bxc4',
      classical: 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6',
      samisch: 'd4 Nf6 c4 e6 Nc3 Bb4 a3 Bxc3+ bxc3 c5 e3',
      petersburg: 'd4 Nf6 c4 e6 Nc3 Bb4 Nf3 b6 e3 Ne4 Qc2',
    }),
  },
  {
    id: 'grunfeld',
    name: 'Grünfeld Defense',
    side: 'b',
    idea: 'Black lets White have a big center and then takes it apart with c5, the bishop on g7 and the knight.',
    show: 6,
    family: ['Grünfeld Defense'],
    lines: lines({
      exchange: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Bc4 c5 Ne2 O-O',
      russian: 'd4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3 dxc4 Qxc4 O-O e4',
      brinckmann: 'd4 Nf6 c4 g6 Nc3 d5 Bf4 Bg7 e3 O-O Rc1',
    }),
  },
  {
    id: 'queens-indian',
    name: "Queen's Indian Defense",
    side: 'b',
    idea: 'The bishop goes to b7 or a6 and controls e4 from far away. Solid, with chances for both sides.',
    show: 6,
    family: ["Queen's Indian Defense"],
    lines: lines({
      classical: 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O Nc3 Ne4 Qc2 Nxc3 Qxc3',
      nimzowitsch: 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3',
      petrosian: 'd4 Nf6 c4 e6 Nf3 b6 a3 Bb7 Nc3 d5',
    }),
  },
  {
    id: 'dutch',
    name: 'Dutch Defense',
    side: 'b',
    idea: 'Black takes e4 under control with the f-pawn and often attacks on the kingside. Your own king needs care.',
    show: 2,
    family: ['Dutch Defense'],
    lines: lines({
      leningrad: 'd4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6 Nc3 c6',
      stonewall: 'd4 f5 c4 e6 Nf3 Nf6 g3 c6 Bg2 d5 O-O Bd6',
      classical: 'd4 f5 c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O d6',
    }),
  },
  {
    id: 'benko',
    name: 'Benko Gambit',
    side: 'b',
    idea: 'Black gives a pawn for open lines on the queenside. The pressure there lasts, even after the queens are gone.',
    show: 6,
    family: ['Benko Gambit'],
    lines: lines({
      accepted: 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6',
      yugoslav: 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6 e4',
      fianchetto: 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6 Nf3 g6 g3',
    }),
  },
]

export const findStudy = (id: string): OpeningStudy | null => OPENINGS.find((study) => study.id === id) ?? null
