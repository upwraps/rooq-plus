/**
 * The Learn path, units 0 to 4, and the endgame school: written once, checked by scripts/learn/build.ts.
 * Steps:
 *   idea     board + at most two short lines
 *   tap      click the named square(s)
 *   dests    click every square the piece on "of" can move to (worked out by the rules)
 *   rule     a rule task (goal): every legal move that meets it counts; Stockfish checks none of them throws the game
 *   find     a move or a line (SAN from fen); Stockfish checks every move of yours
 *   line     an opening move: "after" is the line so far (SAN from the start or from fen); every move within
 *            0.03 expected points of the best counts, the line move is named
 *   choose   options; each is checked by a rule (light:d5, mate, stalemate, none, legal:e1g1, illegal:e1g1,
 *            same:c1e4, differ:c1e4, tb:win, tb:draw) or by Stockfish (uci)
 *   pick     n lichess puzzles from a bucket of content/learn/mined.json that pass Stockfish
 *   blunder  n "which move is safe?" questions built from lichess puzzles (the move that set the puzzle up is the
 *            unsafe one)
 *   play     play it out against the tablebase (goal mate / promote / win / draw)
 * claims (checked by scripts/learn/qa.ts): fork:uci skewer:uci pin:uci disc:uci (the idea detectors on the move and
 * the engine line after it), pinned:sq, nomove:sq, forkat:sq (a piece already forking), mate:n (mate in exactly n),
 * checkmate, count:sq:a:d (attackers and defenders), guards:sq:roles, allows:uci:reply (a move that loses to reply),
 * best:uci, threatmate:uci (the other side threatens mate with uci), knightjump:a:b, square:pawnSq (the zone),
 * tb:win|draw. Arrows are moves (legal, and none may lose material unless a claim says so) or attack lines; knight
 * moves are rings, never arrows (an arrow is drawn straight).
 */
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const KINGS = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';

export type Src =
  | { t: 'idea'; fen?: string; after?: string; text: string[]; shapes?: string[]; flip?: boolean; claims?: string[]; seq?: boolean; zone?: string[]; coords?: boolean }
  | { t: 'tap'; fen?: string; prompt: string; squares: string[]; flip?: boolean; coords?: boolean }
  | { t: 'dests'; fen: string; of: string; prompt: string; why?: string[] }
  | { t: 'rule'; fen?: string; after?: string; goal: string; prompt: string; why?: string[]; flip?: boolean; claims?: string[] }
  | { t: 'find'; fen?: string; after?: string; moves: string; prompt: string; why?: string[]; flip?: boolean }
  | { t: 'line'; fen?: string; after: string; move: string; prompt: string; why?: string[]; flip?: boolean; need?: string }
  | { t: 'choose'; fen?: string; after?: string; prompt: string; options: { text: string; ok: boolean; why: string; rule?: string; san?: string }[]; shapes?: string[]; flip?: boolean; coords?: boolean; claims?: string[] }
  | { t: 'pick'; bucket: string; n: number; prompt?: string; mover?: string[]; themes?: string[]; label?: string }
  | { t: 'blunder'; bucket: string; n: number }
  | { t: 'play'; fen: string; prompt: string; goal: 'mate' | 'promote' | 'win' | 'draw'; limit?: number; slack?: number; why?: string[]; flip?: boolean };

export interface LessonSrc { id: string; title: string; about: string; check?: boolean; steps: Src[] }
export interface UnitSrc { id: string; n: number; title: string; about: string; lessons: LessonSrc[] }

export const UNITS: UnitSrc[] = [
  {
    id: 'u0', n: 1, title: 'The board and the pieces', about: 'How each piece moves, check, mate and the special moves.',
    lessons: [
      {
        id: 'u0-board', title: 'The board', about: 'Files, ranks and the name of every square.',
        steps: [
          { t: 'idea', fen: START, text: ['The board has 64 squares. Files run from a to h, ranks from 1 to 8.', 'A square is named by its file, then its rank: this is e4.'], shapes: ['e4'] },
          { t: 'tap', fen: KINGS, prompt: 'Click e4.', squares: ['e4'] },
          { t: 'tap', fen: KINGS, prompt: 'Click c6.', squares: ['c6'] },
          { t: 'tap', fen: KINGS, prompt: 'Now without the letters and numbers. Click h1.', squares: ['h1'], coords: false },
          { t: 'idea', fen: START, text: ['When you play Black, the board is turned round: your pieces are at the bottom.', 'Then a1 is top right and h8 bottom left.'], zone: ['a1', 'h8'], flip: true },
          { t: 'tap', fen: KINGS, prompt: 'The board is turned round. Click f3.', squares: ['f3'], flip: true },
          { t: 'idea', fen: START, text: ['White starts on ranks 1 and 2, Black on ranks 7 and 8.', 'The corner square on your right, h1, is always light.'], zone: ['h1'] },
          { t: 'tap', fen: START, prompt: 'Click the square the black king starts on.', squares: ['e8'] },
          { t: 'choose', fen: KINGS, prompt: 'Is a1 light or dark?', options: [{ text: 'Light', ok: false, why: 'h1 is light, and the colours swap on every step along a rank.', rule: 'light:a1' }, { text: 'Dark', ok: true, why: 'h1 is light, and the colours swap on every step: a1, seven steps away, is dark.', rule: 'dark:a1' }] },
        ],
      },
      {
        id: 'u0-rook', title: 'The rook', about: 'Straight lines, as far as it likes.',
        steps: [
          { t: 'idea', fen: '7k/8/8/8/3R4/8/8/K7 w - - 0 1', text: ['The rook moves along its file or its rank, as far as it likes.'], shapes: ['d4d8', 'd4d1', 'd4a4', 'd4h4'] },
          { t: 'idea', fen: '7k/8/3p4/8/1P1R2N1/8/8/K7 w - - 0 1', text: ['It cannot jump. Its own pieces stop it, and it can take the first enemy piece in its way.'], shapes: ['d4d6', 'b4', 'g4'] },
          { t: 'dests', fen: '7k/8/3p4/8/1P1R2N1/8/8/K7 w - - 0 1', of: 'd4', prompt: 'Click every square the rook can move to.' },
          { t: 'rule', fen: '6k1/8/8/1n3R2/8/8/8/K7 w - - 0 1', goal: 'capture:b5', prompt: 'Take the knight.' },
          { t: 'rule', fen: '3k4/8/8/8/1b6/8/8/1R5K w - - 0 1', goal: 'capture:b4', prompt: 'Take the bishop.' },
          { t: 'rule', fen: '8/3p4/7k/8/8/8/8/K2R4 w - - 0 1', goal: 'capture:d7', prompt: 'Take the pawn at the far end of the file.' },
        ],
      },
      {
        id: 'u0-bishop', title: 'The bishop', about: 'Diagonals, and always the same colour.',
        steps: [
          { t: 'idea', fen: '8/8/7k/8/3B4/8/8/7K w - - 0 1', text: ['The bishop moves along diagonals, as far as it likes.'], shapes: ['d4h8', 'd4a7', 'd4g1', 'd4a1'] },
          { t: 'dests', fen: '8/7k/1p6/8/3B4/4P3/8/K7 w - - 0 1', of: 'd4', prompt: 'Click every square the bishop can move to.' },
          { t: 'idea', fen: START, text: ['A bishop never leaves the colour it starts on.', 'Each side has one bishop for the light squares and one for the dark.'], shapes: ['c1', 'f1', 'c8', 'f8'] },
          { t: 'choose', fen: START, prompt: 'Can the bishop on c1 ever reach e4?', options: [{ text: 'Yes', ok: false, why: 'Compare the colours of c1 and e4.', rule: 'same:c1e4' }, { text: 'No', ok: true, why: 'c1 is dark and e4 is light, so it never can.', rule: 'differ:c1e4' }] },
          { t: 'rule', fen: '8/7k/8/5r2/8/8/2B5/K7 w - - 0 1', goal: 'capture:f5', prompt: 'Take the rook.' },
        ],
      },
      {
        id: 'u0-queen', title: 'The queen', about: 'A rook and a bishop in one piece.',
        steps: [
          { t: 'idea', fen: '8/8/7k/8/3Q4/8/8/7K w - - 0 1', text: ['The queen moves like a rook and like a bishop: any straight line, as far as it likes.'], shapes: ['d4d8', 'd4h4', 'd4a4', 'd4d1', 'd4h8', 'd4a7', 'd4g1', 'd4a1'] },
          { t: 'dests', fen: '6k1/8/1p1n1b2/8/2PQ1r2/2PPN3/8/K7 w - - 0 1', of: 'd4', prompt: 'Click every square the queen can move to.' },
          { t: 'rule', fen: '6k1/8/8/8/1r1Q4/8/8/K7 w - - 0 1', goal: 'capture:b4', prompt: 'Take the rook.' },
          { t: 'rule', fen: '6k1/n7/8/8/3Q4/8/8/K7 w - - 0 1', goal: 'capture:a7', prompt: 'Take the knight.' },
        ],
      },
      {
        id: 'u0-knight', title: 'The knight', about: 'An L-shaped jump over anything.',
        steps: [
          { t: 'idea', fen: '7k/8/8/8/3N4/8/8/K7 w - - 0 1', text: ['The knight jumps in an L: two squares one way, then one to the side.', 'Nothing in between stops it.'], shapes: ['e6', 'c6', 'f5', 'b5', 'f3', 'b3', 'e2', 'c2'] },
          { t: 'dests', fen: '7k/8/8/8/3N4/8/8/K7 w - - 0 1', of: 'd4', prompt: 'Click every square the knight can move to.' },
          { t: 'dests', fen: 'k7/8/8/8/8/8/8/K6N w - - 0 1', of: 'h1', prompt: 'In the corner it has fewer squares. Click them.', why: ['From the corner a knight reaches two squares, from the middle eight.'] },
          { t: 'dests', fen: START, of: 'g1', prompt: 'Click every square this knight can move to.', why: ['e2 has a white pawn on it, so f3 and h3 are left.'] },
          { t: 'rule', fen: '6k1/8/2r5/8/3N4/8/8/K7 w - - 0 1', goal: 'capture:c6', prompt: 'Take the rook.' },
          { t: 'rule', fen: '6k1/8/8/2q5/8/1N6/8/K7 w - - 0 1', goal: 'capture:c5', prompt: 'Take the queen.' },
        ],
      },
      {
        id: 'u0-king', title: 'The king', about: 'One square any way, never onto an attacked square.',
        steps: [
          { t: 'idea', fen: '8/8/8/8/3K4/8/8/7k w - - 0 1', text: ['The king moves one square in any direction.'], shapes: ['d4d5', 'd4e5', 'd4e4', 'd4e3', 'd4d3', 'd4c3', 'd4c4', 'd4c5'] },
          { t: 'idea', fen: '8/8/8/2r5/3K4/8/8/7k w - - 0 1', text: ['It may never move to a square the other side attacks.', 'Here the rook covers the c-file and the 5th rank.'], shapes: ['c5c1', 'c5h5'] },
          { t: 'dests', fen: '8/8/8/2r5/3K4/8/8/7k w - - 0 1', of: 'd4', prompt: 'Click every square the king can move to.', why: ['The king may take the rook on c5: nothing defends it.'] },
          { t: 'idea', fen: '8/8/8/3k4/8/3K4/8/8 w - - 0 1', text: ['Two kings can never stand next to each other.', 'The squares between them are closed to both.'], shapes: ['c4', 'd4', 'e4'] },
          { t: 'dests', fen: '8/8/8/3k4/8/3K4/8/8 w - - 0 1', of: 'd3', prompt: 'Click every square the white king can move to.' },
        ],
      },
      {
        id: 'u0-pawn', title: 'The pawn', about: 'Forward one, two on its first move, and it takes on the diagonal.',
        steps: [
          { t: 'idea', fen: '4k3/4p3/8/8/8/8/4P3/4K3 w - - 0 1', text: ['A pawn moves one square straight forward. From its starting square it may move two.'], shapes: ['e2e3', 'e2e4'] },
          { t: 'idea', fen: '4k3/8/8/3ppn2/4P3/8/8/4K3 w - - 0 1', text: ["It takes one square diagonally forward. A piece right in front blocks it: it can't move or take there."], shapes: ['e4d5', 'e4f5'] },
          { t: 'dests', fen: '4k3/8/8/3ppn2/4P3/8/8/4K3 w - - 0 1', of: 'e4', prompt: 'Click every square the pawn can move to.' },
          { t: 'rule', fen: '4k3/8/8/8/2r1b3/3P4/8/4K3 w - - 0 1', goal: 'capture:c4', prompt: 'Take the rook with the pawn.' },
          { t: 'idea', fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', text: ['A pawn that reaches the last rank becomes a queen, rook, bishop or knight.', 'Nearly always a queen.'], shapes: ['e7e8'] },
          { t: 'rule', fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', goal: 'promote:q', prompt: 'Make a queen.' },
        ],
      },
      {
        id: 'u0-values', title: 'What the pieces are worth', about: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9.',
        steps: [
          { t: 'idea', fen: START, text: ['Pawn 1, knight 3, bishop 3, rook 5, queen 9.', 'The king has no number: the whole game is about trapping it.'] },
          { t: 'rule', fen: '6k1/8/8/2r1n3/3P4/8/8/6K1 w - - 0 1', goal: 'capture:c5', prompt: 'Take the piece worth more.' },
          { t: 'rule', fen: '6k1/8/8/1q3r2/3N4/8/8/6K1 w - - 0 1', goal: 'capture:b5', prompt: 'Take the piece worth more.' },
          { t: 'rule', fen: '6k1/2n5/8/3r4/8/5b2/8/K2Q4 w - - 0 1', goal: 'capture:f3', prompt: 'Take the piece that nothing defends.', why: ['Taking the rook would lose the queen (9) to the knight for a rook (5). The bishop on f3 is free.'] },
          { t: 'rule', fen: 'r5k1/8/4p3/3p4/1n6/8/3Q4/6K1 w - - 0 1', goal: 'capture:b4', prompt: 'Win a piece.', why: ['Taking the pawn on d5 loses the queen to the e-pawn. The knight on b4 has no defender.'] },
          { t: 'rule', fen: '6k1/5ppp/8/3p4/8/2N5/5PPP/6K1 w - - 0 1', goal: 'capture:d5', prompt: 'Win a pawn.', why: ['Nothing defends d5.'] },
        ],
      },
      {
        id: 'u0-check', title: 'Check', about: 'Attacking the king, and the three ways out.',
        steps: [
          { t: 'idea', fen: '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1', text: ['A move that attacks the king is check.', 'The side in check must get out of it at once.'], shapes: ['e1e8'] },
          { t: 'rule', fen: '4k3/8/8/8/8/8/8/R5K1 w - - 0 1', goal: 'check', prompt: 'Give check.' },
          { t: 'idea', fen: '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1', text: ['There are three ways out: move the king, put a piece in the way, or take the checking piece.'] },
          { t: 'rule', fen: '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1', goal: 'king', prompt: 'Move the king out of check.' },
          { t: 'rule', fen: '4k3/8/8/8/8/b7/8/4R1K1 b - - 0 1', goal: 'to:e7', prompt: 'Block the check with the bishop.' },
          { t: 'rule', fen: '4k3/8/8/8/8/3n4/8/4R1K1 b - - 0 1', goal: 'capture:e1', prompt: 'Take the piece that gives check.' },
        ],
      },
      {
        id: 'u0-mate', title: 'Checkmate and draws', about: 'How a game is won, and the ways it ends in a draw.',
        steps: [
          { t: 'idea', fen: '3R2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', text: ['Check with no way out is checkmate. The game ends, and the side that gave it wins.'], shapes: ['d8g8'], claims: ['checkmate'] },
          { t: 'idea', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', text: ['No legal move while not in check is stalemate. The game is a draw.'], shapes: ['g8', 'g7', 'h7'] },
          { t: 'choose', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', prompt: 'Black to move. What is this?', options: [{ text: 'Checkmate', ok: false, why: 'Is the king in check?', rule: 'mate' }, { text: 'Stalemate', ok: true, why: 'Black is not in check and has no legal move.', rule: 'stalemate' }, { text: 'Neither', ok: false, why: 'Look for a legal move for Black.', rule: 'none' }] },
          { t: 'choose', fen: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', prompt: 'Black to move. What is this?', options: [{ text: 'Checkmate', ok: true, why: 'The queen gives check and the white king guards it.', rule: 'mate' }, { text: 'Stalemate', ok: false, why: 'Is the king in check?', rule: 'stalemate' }, { text: 'Neither', ok: false, why: 'Can the king take the queen?', rule: 'none' }] },
          { t: 'choose', fen: '7k/8/5K2/8/8/8/8/6Q1 b - - 0 1', prompt: 'Black to move. What is this?', options: [{ text: 'Checkmate', ok: false, why: 'Is the king in check?', rule: 'mate' }, { text: 'Stalemate', ok: false, why: 'Look for a legal king move.', rule: 'stalemate' }, { text: 'Neither', ok: true, why: 'The king can still go to h7, so the game goes on.', rule: 'none' }] },
          { t: 'rule', fen: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', goal: 'mate', prompt: 'Mate in 1.' },
          { t: 'rule', fen: '6k1/8/6K1/8/8/8/8/R7 w - - 0 1', goal: 'mate', prompt: 'Mate in 1.' },
          { t: 'idea', fen: '8/8/8/4k3/8/8/2B5/4K3 w - - 0 1', text: ['A game is also drawn when the same position comes three times, or after 50 moves each with no capture and no pawn move.', 'And when neither side has enough to mate, as with king and bishop against king.'], claims: ['tb:draw'] },
          { t: 'choose', fen: '8/8/8/4k3/8/8/2B5/4K3 w - - 0 1', prompt: 'Can White win here?', options: [{ text: 'Yes', ok: false, why: 'Can a king and a bishop mate on their own?', rule: 'tb:win' }, { text: 'No', ok: true, why: 'A king and a bishop cannot mate a lone king: a draw.', rule: 'tb:draw' }] },
        ],
      },
      {
        id: 'u0-special', title: 'Castling and en passant', about: 'The two moves that break the usual rules.',
        steps: [
          { t: 'idea', after: 'e4 e5 Nf3 Nc6 Bc4 Bc5', text: ['Castling moves the king two squares towards a rook, and the rook jumps over to the other side of it.'], shapes: ['e1g1', 'h1f1'] },
          { t: 'rule', after: 'e4 e5 Nf3 Nc6 Bc4 Bc5', goal: 'castle', prompt: 'Castle.' },
          { t: 'idea', fen: 'r3k2r/ppp2ppp/b7/8/8/B7/PPP2PPP/R3K2R w KQkq - 0 1', text: ['No castling out of check, through or into an attacked square, with pieces in between, or after the king or that rook has moved.'], shapes: ['a6f1'] },
          { t: 'choose', fen: 'r3k2r/ppp2ppp/b7/8/8/B7/PPP2PPP/R3K2R w KQkq - 0 1', prompt: 'Can White castle kingside here?', options: [{ text: 'Yes', ok: false, why: 'Look at what the bishop on a6 attacks.', rule: 'legal:e1g1' }, { text: 'No', ok: true, why: 'The bishop on a6 attacks f1, and the king would pass over it.', rule: 'illegal:e1g1' }] },
          { t: 'rule', fen: 'r3k2r/ppp2ppp/b7/8/8/B7/PPP2PPP/R3K2R w KQkq - 0 1', goal: 'castle', prompt: 'Castle queenside.' },
          { t: 'idea', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', text: ['Black\'s last move was the pawn from d7 to d5, landing beside the white pawn. It can be taken as if it had moved one square.', 'That chance lasts one move: this is en passant.'], shapes: ['e5d6'] },
          { t: 'rule', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', goal: 'ep', prompt: 'Take en passant.' },
        ],
      },
      {
        id: 'u0-notation', title: 'Writing moves down', about: 'A letter for the piece, then the square it goes to.',
        steps: [
          { t: 'idea', fen: START, text: ['Each piece has a letter: K king, Q queen, R rook, B bishop, N knight. Pawns have none.', 'A move is the letter and the square: Nf3 is a knight to f3, e4 a pawn to e4.'], shapes: ['f3', 'e4'] },
          { t: 'rule', fen: START, goal: 'san:e4', prompt: 'Play e4.' },
          { t: 'rule', after: 'e4 e5', goal: 'san:Nf3', prompt: 'Play Nf3.' },
          { t: 'idea', after: 'e4 e5 Nf3 Nc6 Bb5 a6', text: ['x means takes: Bxc6 is the bishop taking on c6.', '+ means check, # means mate, and O-O is castling.'], shapes: ['b5c6'] },
          { t: 'rule', after: 'e4 e5 Nf3 Nc6 Bb5 a6', goal: 'san:Bxc6', prompt: 'Play Bxc6.' },
          { t: 'rule', fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', goal: 'san:Qh5+', prompt: 'Play Qh5+.' },
          { t: 'rule', after: 'e4 e5 Nf3 Nc6 Be2 Nf6', goal: 'castle', prompt: 'Play O-O.' },
          { t: 'idea', fen: '8/1P6/8/8/8/5k2/8/4K3 w - - 0 1', text: ['A promotion adds = and the new piece: b8=Q makes a queen, b8=N a knight.'], shapes: ['b7b8'] },
          { t: 'rule', fen: '8/1P6/8/8/8/5k2/8/4K3 w - - 0 1', goal: 'san:b8=Q', prompt: 'Play b8=Q.' },
          { t: 'idea', after: 'e4 e5', text: ["Moves are numbered in pairs: 1.e4 e5 is White's first move and Black's answer.", "1...e5 on its own means Black's first move, e5."] },
        ],
      },
    ],
  },
  {
    id: 'u1', n: 2, title: 'Checkmate', about: 'Mate in 1, the basic mates, and mate in 2.',
    lessons: [
      {
        id: 'u1-back', title: 'The back rank', about: 'A king behind its own pawns.',
        steps: [
          { t: 'idea', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', text: ['A king shut in behind its own pawns can be mated by a rook or queen on the back rank.'], shapes: ['a1a8'], claims: ['mate:1'] },
          { t: 'rule', fen: '1k6/ppp5/8/8/8/8/5PPP/4R1K1 w - - 0 1', goal: 'mate', prompt: 'Mate in 1.' },
          { t: 'pick', bucket: 'mate1back', n: 6, prompt: 'Mate in 1.' },
        ],
      },
      {
        id: 'u1-queen', title: 'Mate with the queen', about: 'The queen next to the king, with a guard.',
        steps: [
          { t: 'idea', fen: '7k/6Qp/8/8/3B4/8/8/6K1 b - - 0 1', text: ['The queen often mates right next to the king, guarded so it cannot be taken.', 'Here the bishop on d4 guards it.'], shapes: ['d4g7', 'g7'], claims: ['checkmate'] },
          { t: 'pick', bucket: 'mate1', n: 7, prompt: 'Mate in 1.', mover: ['queen'] },
        ],
      },
      {
        id: 'u1-rook', title: 'Mate with the rook', about: 'Checks along the edge.',
        steps: [
          { t: 'idea', fen: '4k3/8/4K3/8/8/8/8/R7 w - - 0 1', text: ['A rook mates on the edge when other pieces cover the squares in front of the king.', 'Here the white king covers d7, e7 and f7, so Ra8 is mate.'], shapes: ['a1a8', 'd7', 'e7', 'f7'], claims: ['mate:1'] },
          { t: 'pick', bucket: 'mate1', n: 6, prompt: 'Mate in 1.', mover: ['rook'] },
        ],
      },
      {
        id: 'u1-minor', title: 'Knights, bishops and pawns', about: 'Small pieces mate too.',
        steps: [
          { t: 'idea', fen: '6nk/6Pp/8/8/3B4/8/8/6K1 b - - 0 1', text: ["Look at every check, not only the queen's and rook's.", "Here the pawn on g7 mates: the bishop on d4 guards it, and Black's own knight and pawn block the king."], shapes: ['g7', 'd4g7'], claims: ['checkmate'] },
          { t: 'pick', bucket: 'mate1', n: 6, prompt: 'Mate in 1.', mover: ['knight', 'bishop', 'pawn'] },
        ],
      },
      {
        id: 'u1-smother', title: 'Smothered mate', about: 'A lone knight against a boxed-in king.',
        steps: [
          { t: 'idea', fen: 'r5rk/5Npp/8/8/8/8/8/6K1 b - - 0 1', text: ['When the king\'s own pieces fill every square around it, one knight check is mate.'], shapes: ['f7', 'g8', 'g7', 'h7'], claims: ['checkmate'] },
          { t: 'pick', bucket: 'mate1smother', n: 5, prompt: 'Mate in 1.' },
        ],
      },
      {
        id: 'u1-mixed', title: 'Mate in 1, mixed', about: 'Any piece, any pattern.',
        steps: [
          { t: 'pick', bucket: 'mate1', n: 8, prompt: 'Mate in 1.' },
        ],
      },
      {
        id: 'u1-mate2', title: 'Mate in 2', about: 'A check, a forced reply, then mate.',
        steps: [
          { t: 'idea', fen: 'r5k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1', text: ['Start with checks. Re8+ forces Rxe8, and then Rxe8 is mate.', 'When the reply is forced, the next move can mate.'], shapes: ['e2e8@green', 'a8e8@red', 'e1e8@green'], seq: true, claims: ['mate:2'] },
          { t: 'pick', bucket: 'mate2', n: 7, prompt: 'Mate in 2.' },
        ],
      },
      {
        id: 'u1-ladder', title: 'The ladder mate', about: 'Two rooks walk the king to the edge.',
        steps: [
          { t: 'idea', fen: '8/8/8/4k3/R7/8/8/1R4K1 w - - 0 1', text: ['One rook holds a rank, the other checks on the next rank up. They take turns, and the king goes back rank by rank.', 'If the king walks up to a rook, move that rook to the far side of the board and carry on.'], shapes: ['a4h4', 'b1b5'] },
          { t: 'rule', fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1', goal: 'mate', prompt: 'Mate in 1.' },
          { t: 'play', fen: '8/8/8/4k3/8/8/8/R5RK w - - 0 1', goal: 'mate', prompt: 'Mate with the two rooks.', slack: 8 },
        ],
      },
      {
        id: 'u1-kq', title: 'King and queen against king', about: 'The queen boxes the king in, your king comes to help.',
        steps: [
          { t: 'idea', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', text: ['Use the queen to shrink the king\'s box, a knight\'s jump away from it.', 'Then walk your king up and mate on the edge. Watch for stalemate.'], shapes: ['d1d7'], claims: ['knightjump:d7:e5'] },
          { t: 'play', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'mate', prompt: 'Mate the king.', slack: 10 },
        ],
      },
      {
        id: 'u1-kr', title: 'King and rook against king', about: 'The rook cuts the king off, your king pushes it back.',
        steps: [
          { t: 'idea', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', text: ['The rook cuts the king off along a rank or file. Your king walks up to face it.', 'When the kings stand opposite each other, a rook check pushes the king back.'], shapes: ['a1a4'], claims: ['cuts:a1a4'] },
          { t: 'play', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', prompt: 'Mate the king.', slack: 12 },
        ],
      },
      {
        id: 'u1-check', title: 'Unit 2 test', about: '10 steps: mate in 1 and mate in 2.', check: true,
        steps: [
          { t: 'pick', bucket: 'mate1', n: 6, prompt: 'Mate in 1.' },
          { t: 'pick', bucket: 'mate1back', n: 2, prompt: 'Mate in 1.' },
          { t: 'pick', bucket: 'mate2', n: 2, prompt: 'Mate in 2.' },
        ],
      },
    ],
  },
  {
    id: 'u2', n: 3, title: 'Safety', about: 'Take what is free, and keep your own pieces.',
    lessons: [
      {
        id: 'u2-free', title: 'Free pieces', about: 'Take what nothing defends.',
        steps: [
          { t: 'idea', fen: 'r1bq1rk1/ppp2ppp/5n2/4p3/1n2P3/3B1N2/PPPQ1PPP/R4RK1 w - - 0 9', text: ['Before every move, look at what defends each enemy piece.', 'Nothing defends the knight on b4, so the queen takes it for free.'], shapes: ['d2b4'], claims: ['best:d2b4', 'count:b4:1:0'] },
          { t: 'pick', bucket: 'hang1', n: 7, prompt: 'Win material.' },
        ],
      },
      {
        id: 'u2-count', title: 'Attackers and defenders', about: 'Count both sides before you take.',
        steps: [
          { t: 'idea', fen: '4k3/ppp2ppp/5n2/3p4/4P3/2N5/PPPP1PPP/4K3 w - - 0 1', text: ['Count who attacks d5 and who defends it: the e4 pawn and the knight against one black knight.', 'With more attackers you can win it. Take with your cheapest piece first: exd5. If Nxd5, then Nxd5 and you are a knight up.'], shapes: ['e4d5@green', 'c3d5@green', 'f6d5@red'], claims: ['count:d5:2:1'] },
          { t: 'rule', fen: '4k3/ppp2ppp/5n2/3p4/8/1BN5/PPP2PPP/4K3 w - - 0 1', goal: 'capture:d5', prompt: 'Win the pawn on d5.' },
          { t: 'pick', bucket: 'hang2', n: 6, prompt: 'Win material.' },
        ],
      },
      {
        id: 'u2-look', title: 'Look before you move', about: 'Check what your move leaves undefended.',
        steps: [
          { t: 'idea', fen: '2r3k1/p4ppp/1b6/8/3N4/8/PP3PPP/3R2K1 w - - 0 1', text: ['Before you move, ask what the move leaves without a guard.', 'Re1 looks harmless, but it takes the guard off the knight on d4, and Bxd4 wins it.'], shapes: ['d1e1', 'b6d4@red', 'd1'], claims: ['allows:d1e1:b6d4', 'count:d4:1:1'] },
          { t: 'blunder', bucket: 'hang1', n: 6 },
        ],
      },
      {
        id: 'u2-defend', title: 'Saving a piece', about: 'Take the attacker, move, guard or block.',
        steps: [
          { t: 'idea', fen: '6k1/ppp2ppp/8/4n3/8/3B1N2/PPP2PPP/6K1 w - - 0 1', text: ['When a piece is attacked, there are four answers: take the attacker, move the piece, defend it, or block the attack.', 'Look at taking first: here the knight on f3 takes the attacker for free.'], shapes: ['e5@red', 'f3@green'], claims: ['best:f3e5', 'count:e5:1:0'] },
          { t: 'rule', fen: '6k1/ppp2ppp/8/4n3/8/3B1N2/PPP2PPP/6K1 w - - 0 1', goal: 'capture:e5', prompt: 'Take the piece that attacks your bishop.' },
          { t: 'pick', bucket: 'defend', n: 6, prompt: 'Save your piece.' },
        ],
      },
      {
        id: 'u2-check', title: 'Unit 3 test', about: '10 steps: win material, and keep your own.', check: true,
        steps: [
          { t: 'pick', bucket: 'hang1', n: 4, prompt: 'Win material.' },
          { t: 'pick', bucket: 'hang2', n: 2, prompt: 'Win material.' },
          { t: 'blunder', bucket: 'hang1', n: 2 },
          { t: 'pick', bucket: 'defend', n: 2, prompt: 'Save your piece.' },
        ],
      },
    ],
  },
  {
    id: 'u3', n: 4, title: 'Forks, pins, skewers and discoveries', about: 'The first tactics: one move, two threats.',
    lessons: [
      {
        id: 'u3-knight', title: 'Knight forks', about: 'One knight, two targets.',
        steps: [
          { t: 'idea', fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', text: ['A fork attacks two pieces at once. The knight on c7 checks the king and hits the rook.', 'A knight can hit a queen, rook or king, and none of them can hit it back.'], shapes: ['c7e8', 'c7a8'], claims: ['forkat:c7'] },
          { t: 'rule', fen: '4r1k1/5p1p/6p1/8/4N3/8/5PPP/6K1 w - - 0 1', goal: 'to:f6', prompt: 'Fork the king and the rook.', claims: ['fork:e4f6'] },
          { t: 'pick', bucket: 'fork', n: 6, prompt: 'Find the fork.', mover: ['knight'] },
        ],
      },
      {
        id: 'u3-forks', title: 'Forks with other pieces', about: 'Every piece can fork.',
        steps: [
          { t: 'idea', fen: '4k3/pp3ppp/8/2r1n3/8/3P4/PP3PPP/3R2K1 w - - 0 1', text: ['A pawn is the cheapest piece to fork with: d4 hits the rook and the knight, and nothing can take the pawn.'], shapes: ['d3d4', 'c5', 'e5'], claims: ['fork:d3d4'] },
          { t: 'pick', bucket: 'fork', n: 6, prompt: 'Find the fork.', mover: ['queen', 'pawn', 'king', 'bishop', 'rook'] },
        ],
      },
      {
        id: 'u3-pin', title: 'Pins', about: 'A piece that cannot move without exposing a bigger one.',
        steps: [
          { t: 'idea', fen: '4k3/8/2n5/8/B7/8/8/4K3 b - - 0 1', text: ['A pin holds a piece in front of a bigger one.', 'Pinned to the king, a piece can move along the pin line and nowhere else. This knight cannot move at all.'], shapes: ['a4c6', 'e8'], claims: ['pinned:c6', 'nomove:c6'] },
          { t: 'idea', fen: '4k3/1p3ppp/2n5/1B6/3P4/8/5PPP/6K1 w - - 0 1', text: ['Attack the pinned piece again. It cannot run, so d5 wins it.'], shapes: ['d4d5', 'c6'], claims: ['pinned:c6', 'best:d4d5'] },
          { t: 'pick', bucket: 'pin', n: 7, prompt: 'Use the pin.' },
        ],
      },
      {
        id: 'u3-skewer', title: 'Skewers', about: 'A pin turned round: the big piece is in front.',
        steps: [
          { t: 'idea', fen: '8/8/8/3k3r/8/8/8/R5K1 w - - 0 1', text: ['A skewer attacks a big piece with a smaller one behind it on the same line.', 'Ra5+ checks the king. When it steps away, the rook on h5 falls.'], shapes: ['a1a5', 'd5', 'h5'], claims: ['skewer:a1a5'] },
          { t: 'rule', fen: '2r5/8/8/5k2/8/8/3P4/5BK1 w - - 0 1', goal: 'to:h3', prompt: 'Skewer the king and the rook.', claims: ['skewer:f1h3'] },
          { t: 'pick', bucket: 'skewer', n: 6, prompt: 'Find the skewer.' },
        ],
      },
      {
        id: 'u3-disc', title: 'Discovered attacks', about: 'Move one piece, and the one behind it attacks.',
        steps: [
          { t: 'idea', fen: '3q2k1/8/8/8/8/3B4/8/3RK3 w - - 0 1', text: ['When a piece moves off a line, the rook, bishop or queen behind it attacks down that line.', 'The piece that moves can make a threat of its own: here Bc4+ checks, and the rook hits the queen.'], shapes: ['d3c4', 'd1d8'], seq: true, claims: ['disc:d3c4'] },
          { t: 'pick', bucket: 'disc', n: 6, prompt: 'Win material.' },
        ],
      },
      {
        id: 'u3-mixed', title: 'Mixed tactics', about: 'Forks, pins, skewers and discoveries, mixed up.',
        steps: [
          { t: 'pick', bucket: 'fork', n: 3, prompt: 'Win material.' },
          { t: 'pick', bucket: 'pin', n: 2, prompt: 'Win material.' },
          { t: 'pick', bucket: 'skewer', n: 2, prompt: 'Win material.' },
          { t: 'pick', bucket: 'disc', n: 1, prompt: 'Win material.' },
        ],
      },
      {
        id: 'u3-check', title: 'Unit 4 test', about: '10 steps: forks, pins, skewers, discoveries.', check: true,
        steps: [
          { t: 'pick', bucket: 'fork', n: 4, prompt: 'Win material.' },
          { t: 'pick', bucket: 'pin', n: 2, prompt: 'Win material.' },
          { t: 'pick', bucket: 'skewer', n: 2, prompt: 'Win material.' },
          { t: 'pick', bucket: 'disc', n: 2, prompt: 'Win material.' },
        ],
      },
    ],
  },
  {
    id: 'u4', n: 5, title: 'Opening principles', about: 'Centre, development, a safe king, and a first repertoire.',
    lessons: [
      {
        id: 'u4-centre', title: 'The centre', about: 'Pawns on e4 and d4.',
        steps: [
          { t: 'idea', fen: START, text: ['The four middle squares matter most. Pawns on e4 and d4 claim them and open lines for the bishops and queen.'], shapes: ['e2e4', 'd2d4', 'd4', 'e4', 'd5', 'e5'] },
          { t: 'rule', fen: START, goal: 'centre', prompt: 'Put a pawn in the centre.' },
          { t: 'idea', after: 'e4', text: ['Black answers the same way: a pawn to the centre.', 'When you play Black, the board turns round.'], shapes: ['e7e5', 'd7d5'], flip: true },
          { t: 'line', after: 'e4', move: 'e5', prompt: 'As Black: answer with a pawn in the centre.', why: ['e5 blocks the e-pawn and claims d4 and f4.'] },
          { t: 'line', after: 'e4 e5', move: 'Nf3', prompt: 'As White: bring out a piece that attacks e5.', why: ['Nf3 develops and attacks the pawn on e5.'] },
        ],
      },
      {
        id: 'u4-develop', title: 'Develop your pieces', about: 'Knights and bishops out, one move each.',
        steps: [
          { t: 'idea', after: 'e4 e5 Nf3', text: ['Bring the knights and bishops out before anything else.', 'Move each piece once, towards the centre.'], shapes: ['c6', 'f6'], flip: true },
          { t: 'line', after: 'e4 e5 Nf3', move: 'Nc6', prompt: 'As Black: develop a piece and guard e5.', need: 'guard:e5', why: ['Nc6 brings a piece out and defends the pawn on e5.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6', move: 'Bc4', prompt: 'As White: develop a piece.', why: ['Bc4 aims at f7, a square the black king alone defends.'] },
          { t: 'choose', after: 'e4 e5 Nf3 Nc6 Bc4 Nf6', prompt: 'Which move keeps everything safe?', options: [{ text: 'd3', ok: true, why: 'd3 guards e4 and opens the bishop on c1.', san: 'd3' }, { text: 'Nxe5', ok: false, why: 'Nxe5 Nxe5 gives a knight for a pawn: c6 guards e5.', san: 'Nxe5' }, { text: 'Bxf7+', ok: false, why: 'Bxf7+ Kxf7 gives a bishop for a pawn.', san: 'Bxf7+' }] },
        ],
      },
      {
        id: 'u4-castle', title: 'Castle early', about: 'Get the king out of the middle.',
        steps: [
          { t: 'idea', after: 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6', text: ['In the middle the king stands on lines that can open.', 'Castling moves it to the side and brings a rook towards the centre.'], shapes: ['e1g1'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6', move: 'O-O', prompt: 'As White: make your king safe.', why: ['O-O puts the king on g1 and the rook on f1.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 O-O', move: 'O-O', prompt: 'As Black: castle too.', why: ['O-O puts the black king on g8 and the rook on f8.'] },
        ],
      },
      {
        id: 'u4-traps', title: 'Early attacks on f7', about: 'Spot the four-move mate and stop it.',
        steps: [
          { t: 'idea', after: 'e4 e5 Bc4 Nc6 Qh5', text: ['The queen and the bishop both hit f7, which the black king alone defends.', 'Qxf7 would be mate, so Black has to stop it now.'], shapes: ['h5f7', 'c4f7'], flip: true, claims: ['guards:f7:k', 'threatmate:h5f7'] },
          { t: 'line', after: 'e4 e5 Bc4 Nc6 Qh5', move: 'g6', prompt: 'As Black: stop the mate on f7.', why: ['g6 blocks the line to f7 and attacks the queen.'] },
          { t: 'idea', after: 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6', text: ['An early queen can be chased. Each time it moves, the other side brings out a piece.'], shapes: ['f6', 'c6'] },
          { t: 'choose', after: 'e4 e5 Bc4 Bc5 Qf3', prompt: 'As Black: which move stops Qxf7 mate?', flip: true, claims: ['threatmate:f3f7'], options: [{ text: 'Nf6', ok: true, why: 'Nf6 blocks the queen\'s line to f7 and brings out a piece.', san: 'Nf6' }, { text: 'Nc6', ok: false, why: 'After Nc6, Qxf7 is mate.', san: 'Nc6' }, { text: 'd6', ok: false, why: 'After d6, Qxf7 is mate.', san: 'd6' }] },
        ],
      },
      {
        id: 'u4-tactics', title: 'Opening tricks', about: 'Material won in the first moves.',
        steps: [
          { t: 'pick', bucket: 'opening', n: 7, prompt: 'Win material.' },
        ],
      },
      {
        id: 'u4-white', title: 'Your first repertoire as White', about: 'The Italian, and an answer to each common reply.',
        steps: [
          { t: 'idea', fen: START, text: ['An opening is the first few moves of a game. The ones played again and again have names.', 'The Italian goes 1.e4 e5 2.Nf3 Nc6 3.Bc4: the bishop aims at f7.'], shapes: ['e2e4'] },
          { t: 'line', after: '', move: 'e4', prompt: 'Play the first move of the Italian.', why: ['e4 takes the centre and opens the bishop and queen.'] },
          { t: 'line', after: 'e4 e5', move: 'Nf3', prompt: 'Next move of the Italian.', why: ['Nf3 develops and attacks e5.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6', move: 'Bc4', prompt: 'Next move of the Italian.', why: ['Bc4 aims at f7.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6 Bc4 Bc5', move: 'c3', prompt: 'Prepare d4.', why: ['c3 makes d4 possible next, to take the whole centre.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6 Bc4 Nf6', move: 'd3', prompt: 'Black attacks e4. Guard it.', need: 'guard:e4', why: ['d3 guards e4 and opens the bishop on c1.'] },
          { t: 'line', after: 'e4 d5', move: 'exd5', prompt: 'Black plays d5. Take the pawn.', why: ['exd5 wins the pawn for now. If the queen takes back, it can be chased.'] },
          { t: 'line', after: 'e4 d5 exd5 Qxd5', move: 'Nc3', prompt: 'Develop a piece that attacks the queen.', why: ['Nc3 develops and hits the queen, so it has to move again.'] },
          { t: 'line', after: 'e4 c5', move: 'Nf3', prompt: 'Black plays c5. Develop a piece.', why: ['Nf3 develops, and d4 comes next.'] },
          { t: 'line', after: 'e4 e6', move: 'd4', prompt: 'Black plays e6. Take more of the centre.', why: ['d4 gives you two pawns in the centre.'] },
          { t: 'line', after: 'e4 c6', move: 'd4', prompt: 'Black plays c6. Take more of the centre.', why: ['d4 gives you two pawns in the centre.'] },
          { t: 'line', after: 'e4 e5 Nf3 d6', move: 'd4', prompt: 'Black guards e5 with d6. Take more of the centre.', why: ['d4 hits e5 a second time and opens your bishop.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nf6', move: 'Nc3', prompt: 'Black attacks e4. Guard it with a piece.', need: 'guard:e4', why: ['Nc3 develops and guards e4.'] },
        ],
      },
      {
        id: 'u4-black', title: 'Your first repertoire as Black', about: 'Meet 1.e4 with e5, and 1.d4 with d5, also against the London.',
        steps: [
          { t: 'line', after: 'e4', move: 'e5', prompt: 'Answer 1.e4 with a pawn in the centre.', why: ['e5 takes your share of the centre.'] },
          { t: 'line', after: 'e4 e5 Nf3', move: 'Nc6', prompt: 'Guard e5.', need: 'guard:e5', why: ['Nc6 develops and guards e5.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6 Bc4', move: 'Bc5', prompt: 'Develop the bishop.', why: ['Bc5 mirrors White\'s bishop and aims at f2.'] },
          { t: 'line', after: 'e4 e5 Nf3 Nc6 Bb5', move: 'a6', prompt: 'Attack the bishop with a pawn.', why: ['a6 makes the bishop take on c6 or step back.'] },
          { t: 'line', after: 'd4', move: 'd5', prompt: 'Answer 1.d4 with a pawn in the centre.', why: ['d5 covers e4 and claims the centre.'] },
          { t: 'line', after: 'd4 d5 c4', move: 'e6', prompt: 'Keep the pawn on d5.', need: 'guard:d5', why: ['e6 guards d5 and opens the bishop on f8.'] },
          { t: 'line', after: 'd4 d5 Bf4', move: 'Nf6', prompt: 'White plays the London with Bf4. Develop a piece.', why: ['Nf6 develops, guards d5 and covers e4.'] },
          { t: 'line', after: 'd4 d5 Bf4 Nf6 e3', move: 'c5', prompt: 'Attack the pawn on d4 with a pawn.', why: ['c5 hits d4 and fights for the centre.'] },
        ],
      },
      {
        id: 'u4-check', title: 'Unit 5 test', about: '8 steps: new opening moves and tricks.', check: true,
        steps: [
          { t: 'line', after: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7', move: 'O-O', prompt: 'As White: make your king safe.' },
          { t: 'line', after: 'd4 d5 c4 e6 Nc3', move: 'Nf6', prompt: 'As Black: develop a piece.' },
          { t: 'line', after: 'e4 e5 Qh5', move: 'Nc6', prompt: 'As Black: guard e5 and develop.', need: 'guard:e5' },
          { t: 'pick', bucket: 'opening', n: 5, prompt: 'Win material.' },
        ],
      },
    ],
  },
];

export const ENDGAMES: LessonSrc[] = [
  {
    id: 'e-kq', title: 'King and queen against king', about: 'A harder start: your king begins in the far corner.',
    steps: [
      { t: 'idea', fen: '8/8/8/3k4/8/8/8/K5Q1 w - - 0 1', text: ['The same mate as in unit 2, from further away: your king starts in the corner.', 'Box the black king in with the queen first, then march your king over. Mate it on the edge.'] },
      { t: 'play', fen: '8/8/8/3k4/8/8/8/K5Q1 w - - 0 1', goal: 'mate', prompt: 'Mate the king.', slack: 8 },
    ],
  },
  {
    id: 'e-kr', title: 'King and rook against king', about: 'A harder start: the king in the middle, yours in the corner.',
    steps: [
      { t: 'idea', fen: '8/8/8/3k4/8/8/8/K6R w - - 0 1', text: ['The same mate as in unit 2, from further away. Re1 cuts the black king off on the e-file.', 'Bring your king up, then push the king back with checks when the kings face each other.'], shapes: ['h1e1'], claims: ['cuts:h1e1'] },
      { t: 'play', fen: '8/8/8/3k4/8/8/8/K6R w - - 0 1', goal: 'mate', prompt: 'Mate the king.', slack: 10 },
    ],
  },
  {
    id: 'e-square', title: 'The rule of the square', about: 'Can the king catch the pawn?',
    steps: [
      { t: 'idea', fen: '8/8/8/8/P7/5k2/8/7K b - - 0 1', text: ['Draw a square from the pawn to its queening rank. If the king can step into it, the king catches the pawn.'], zone: ['a4', 'b4', 'c4', 'd4', 'e4', 'a5', 'b5', 'c5', 'd5', 'e5', 'a6', 'b6', 'c6', 'd6', 'e6', 'a7', 'b7', 'c7', 'd7', 'e7', 'a8', 'b8', 'c8', 'd8', 'e8'], claims: ['square:a4'], flip: true },
      { t: 'choose', fen: '8/8/8/8/P7/5k2/8/7K b - - 0 1', prompt: 'Black to move. Does the king catch the pawn?', flip: true, claims: ['square:a4'], options: [{ text: 'Yes', ok: true, why: 'Ke4 steps into the square a4-e4-e8-a8, so the king gets there in time.', rule: 'tb:draw' }, { text: 'No', ok: false, why: 'Can the king step into the square in one move?', rule: 'tb:win' }] },
      { t: 'choose', fen: '8/8/8/8/P7/5k2/8/7K w - - 0 1', prompt: 'White to move. Does the king catch the pawn?', claims: ['square:a4'], options: [{ text: 'Yes', ok: false, why: 'Draw the square again after a5.', rule: 'tb:draw' }, { text: 'No', ok: true, why: 'After a5 the square is a5-d5-d8-a8, and the king on f3 cannot step into it.', rule: 'tb:win' }] },
      { t: 'idea', fen: '8/8/8/8/7k/8/1P6/7K w - - 0 1', text: ['A pawn on its start square can move two at once. Draw its square from one rank further up: from b3, not b2.'], zone: ['b3', 'c3', 'd3', 'e3', 'f3', 'g3', 'b4', 'c4', 'd4', 'e4', 'f4', 'g4', 'b5', 'c5', 'd5', 'e5', 'f5', 'g5', 'b6', 'c6', 'd6', 'e6', 'f6', 'g6', 'b7', 'c7', 'd7', 'e7', 'f7', 'g7', 'b8', 'c8', 'd8', 'e8', 'f8', 'g8'], claims: ['square:b2'] },
      { t: 'choose', fen: '8/8/8/8/7k/8/1P6/7K w - - 0 1', prompt: 'White to move. Does the king catch the pawn?', claims: ['square:b2'], options: [{ text: 'Yes', ok: false, why: 'Draw the square from b3, then push the pawn two squares.', rule: 'tb:draw' }, { text: 'No', ok: true, why: 'b4 jumps two squares. The new square is b4-f8, and the king on h4 cannot step into it.', rule: 'tb:win' }] },
      { t: 'play', fen: '8/8/8/8/P7/5k2/8/7K w - - 0 1', goal: 'promote', prompt: 'Make a queen.', slack: 2 },
    ],
  },
  {
    id: 'e-opposition', title: 'King and pawn: the opposition', about: 'Kings face to face, and who has to give way.',
    steps: [
      { t: 'idea', fen: '4k3/8/4K3/4P3/8/8/8/8 b - - 0 1', text: ['Kings facing each other with one square between them are in opposition. The side that must move gives way.', 'A king on the sixth rank in front of its pawn wins, whoever is to move, except with an a- or h-pawn.'], shapes: ['e7'], claims: ['tb:loss'] },
      { t: 'play', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', goal: 'promote', prompt: 'Make a queen and keep it.', slack: 6 },
      { t: 'idea', fen: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1', text: ['From further back, step up so the kings face each other and the other side has to move.', 'Keep the pawn behind your king. A spare pawn move (e2-e3 instead of e2-e4) can hand the move over.'], shapes: ['e3e4'], claims: ['best:e3e4'] },
      { t: 'play', fen: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1', goal: 'promote', prompt: 'Make a queen and keep it.', slack: 8 },
    ],
  },
  {
    id: 'e-hold', title: 'King against king and pawn', about: 'Keep the opposition and it is a draw.',
    steps: [
      { t: 'idea', fen: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', text: ['Stay in front of the pawn. When the white king steps forward, step to face it.', 'Go straight back, not to the side.'], shapes: ['e8e7'], flip: true },
      { t: 'play', fen: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', goal: 'draw', prompt: 'Hold the draw for 12 moves.', limit: 12 },
    ],
  },
  {
    id: 'e-lucena', title: 'The Lucena position', about: 'Rook and pawn against rook: build a bridge.',
    steps: [
      { t: 'idea', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', text: ['The rook on c1 already cuts the black king off. Rd1+ pushes it one more file over, so your king can get out.', 'Then bring the rook to the fourth rank. It blocks the checks once your king walks out: the bridge.'], shapes: ['c1d1', 'd1d4'], seq: true, claims: ['cuts:c1', 'best:c1d1'] },
      { t: 'play', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', goal: 'promote', prompt: 'Make a queen and keep it.', slack: 8 },
    ],
  },
  {
    id: 'e-philidor', title: 'The Philidor position', about: 'Rook on the sixth rank, then check from behind.',
    steps: [
      { t: 'idea', fen: '4k3/R7/7r/3KP3/8/8/8/8 b - - 0 1', text: ['Keep your rook on the sixth rank so the white king cannot come forward.', 'When the pawn goes to e6, drop the rook back and check from behind.'], shapes: ['h6', 'a6'], flip: true },
      { t: 'play', fen: '4k3/R7/7r/3KP3/8/8/8/8 b - - 0 1', goal: 'draw', prompt: 'Hold the draw for 15 moves.', limit: 15 },
    ],
  },
  {
    id: 'e-vancura', title: 'The Vancura position', about: 'Against a rook pawn: attack it from the side.',
    steps: [
      { t: 'idea', fen: 'R7/6k1/P4r2/8/8/4K3/8/8 b - - 0 1', text: ['Your rook attacks the pawn from the side, so the white rook must stay in front of it. Keep your king on g7 and h7.', 'If the white king comes up, check it from behind.'], shapes: ['f6', 'a6', 'g7'], flip: true },
      { t: 'play', fen: 'R7/6k1/P4r2/8/8/4K3/8/8 b - - 0 1', goal: 'draw', prompt: 'Hold the draw for 15 moves.', limit: 15 },
    ],
  },
  {
    id: 'e-qp', title: 'Queen against a centre or knight pawn', about: 'Check until the king blocks its own pawn. Not with a c, f, a or h pawn.',
    steps: [
      { t: 'idea', fen: 'K7/8/8/8/8/8/3pk3/7Q w - - 0 1', text: ['Give checks until the king has to stand in front of its pawn, on d1.', 'Each time it blocks its pawn, your king takes a step closer.'], shapes: ['h1e4'], claims: ['best:h1e4'] },
      { t: 'play', fen: 'K7/8/8/8/8/8/3pk3/7Q w - - 0 1', goal: 'win', prompt: 'Win the pawn and keep the win.', slack: 14 },
      { t: 'idea', fen: 'K7/8/8/8/8/8/2pk4/7Q w - - 0 1', text: ['This works against a b-, d-, e- or g-pawn. Against a c- or f-pawn the king hides in the corner, where taking the pawn is stalemate.', 'An a- or h-pawn draws too. With your king this far away, both are draws.'], claims: ['tb:draw'] },
      { t: 'choose', fen: 'K7/8/8/8/8/8/pk6/7Q w - - 0 1', prompt: 'White to move. Can White win here?', options: [{ text: 'Yes', ok: false, why: 'Which pawn is it, and how far away is the white king?', rule: 'tb:win' }, { text: 'No', ok: true, why: 'An a-pawn with its king beside it draws when the white king is this far away.', rule: 'tb:draw' }] },
    ],
  },
];
