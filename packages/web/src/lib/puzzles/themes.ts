/** Lichess puzzle themes (the keys in the CC0 puzzle database), with Rooq's own names, one-line notes and groups. */
export interface ThemeInfo { key: string; name: string; note: string }

const T = (key: string, name: string, note: string): ThemeInfo => ({ key, name, note });

export const THEME_GROUPS: { name: string; themes: ThemeInfo[] }[] = [
  { name: 'Motifs', themes: [
    T('fork', 'Fork', 'One piece attacks two at once.'),
    T('pin', 'Pin', 'A piece cannot move without exposing a bigger one behind it.'),
    T('skewer', 'Skewer', 'A big piece is attacked and moves, and the one behind it falls.'),
    T('discoveredAttack', 'Discovered attack', 'One piece moves and uncovers an attack by another.'),
    T('doubleCheck', 'Double check', 'Two pieces give check at once, so the king must move.'),
    T('discoveredCheck', 'Discovered check', 'A piece moves and uncovers check from another.'),
    T('hangingPiece', 'Hanging piece', 'A piece is left undefended. Take it.'),
    T('trappedPiece', 'Trapped piece', 'A piece has nowhere safe to go.'),
    T('sacrifice', 'Sacrifice', 'Give material now to win more later.'),
    T('capturingDefender', 'Remove the defender', 'Take the piece that guards something else.'),
    T('exposedKing', 'Exposed king', 'The king has lost its cover.'),
    T('kingsideAttack', 'Kingside attack', 'Attack the king after it castled short.'),
    T('queensideAttack', 'Queenside attack', 'Attack the king after it castled long.'),
    T('attackingF2F7', 'Attack on f2 or f7', 'The weak pawn next to the king at the start.'),
    T('advancedPawn', 'Advanced pawn', 'A pawn deep in the other half, close to promoting.'),
  ] },
  { name: 'Ideas', themes: [
    T('attraction', 'Attraction', 'Lure a piece onto a bad square.'),
    T('deflection', 'Deflection', 'Pull a defender away from its job.'),
    T('clearance', 'Clearance', 'Move a piece out of the way of another.'),
    T('interference', 'Interference', 'Put a piece between a defender and what it defends.'),
    T('intermezzo', 'In-between move', 'Answer a threat with a stronger move first.'),
    T('quietMove', 'Quiet move', 'No check, no capture, and it still wins.'),
    T('defensiveMove', 'Defensive move', 'The only move that holds.'),
    T('xRayAttack', 'X-ray', 'A piece works through another piece.'),
    T('zugzwang', 'Zugzwang', 'Every move the other side has makes things worse.'),
    T('collinearMove', 'Collinear move', 'A piece moves along the line it already controls.'),
  ] },
  { name: 'Mates', themes: [
    T('mate', 'Checkmate', 'Finish the game.'),
    T('mateIn1', 'Mate in 1', 'One move ends it.'),
    T('mateIn2', 'Mate in 2', 'Two moves to mate.'),
    T('mateIn3', 'Mate in 3', 'Three moves to mate.'),
    T('mateIn4', 'Mate in 4', 'Four moves to mate.'),
    T('mateIn5', 'Mate in 5 or more', 'A long forced mate.'),
    T('backRankMate', 'Back rank mate', 'The king is shut in by its own pawns.'),
    T('smotheredMate', 'Smothered mate', 'A knight mates a king boxed in by its own pieces.'),
    T('anastasiaMate', 'Anastasia mate', 'Knight and rook or queen trap the king on the edge.'),
    T('arabianMate', 'Arabian mate', 'Knight and rook mate in the corner.'),
    T('bodenMate', 'Boden mate', 'Two bishops on crossing diagonals.'),
    T('doubleBishopMate', 'Two bishop mate', 'Two bishops side by side mate the king.'),
    T('dovetailMate', 'Dovetail mate', 'The queen mates a king whose escape squares are blocked.'),
    T('epauletteMate', 'Epaulette mate', 'Pieces on both sides of the king block its escape.'),
    T('hookMate', 'Hook mate', 'Rook, knight and pawn mate together.'),
    T('cornerMate', 'Corner mate', 'The king is caught in the corner.'),
    T('killBoxMate', 'Kill box mate', 'Rook and queen box the king in.'),
    T('morphysMate', 'Morphy mate', 'Bishop and rook mate in the corner.'),
    T('operaMate', 'Opera mate', 'Rook and bishop mate on the back rank.'),
    T('pillsburysMate', 'Pillsbury mate', 'Rook and bishop mate a castled king.'),
    T('swallowstailMate', 'Swallow tail mate', 'The queen mates a king blocked by its own pieces behind it.'),
    T('triangleMate', 'Triangle mate', 'Queen and rook form a triangle around the king.'),
    T('vukovicMate', 'Vukovic mate', 'Rook and knight mate with the rook next to the king.'),
    T('balestraMate', 'Balestra mate', 'Bishop and queen mate from a distance.'),
    T('blindSwineMate', 'Blind swine mate', 'Two rooks on the seventh rank.'),
  ] },
  { name: 'Phases', themes: [
    T('opening', 'Opening', 'From the first moves of the game.'),
    T('middlegame', 'Middlegame', 'From the middle of the game.'),
    T('endgame', 'Endgame', 'Few pieces left.'),
    T('rookEndgame', 'Rook endgame', 'Rooks and pawns only.'),
    T('bishopEndgame', 'Bishop endgame', 'Bishops and pawns only.'),
    T('pawnEndgame', 'Pawn endgame', 'Kings and pawns only.'),
    T('knightEndgame', 'Knight endgame', 'Knights and pawns only.'),
    T('queenEndgame', 'Queen endgame', 'Queens and pawns only.'),
    T('queenRookEndgame', 'Queen and rook endgame', 'Queens, rooks and pawns only.'),
  ] },
  { name: 'Special moves', themes: [
    T('promotion', 'Promotion', 'A pawn becomes a queen, or something else.'),
    T('underPromotion', 'Underpromotion', 'Promote to a knight, rook or bishop.'),
    T('castling', 'Castling', 'Castle to win.'),
    T('enPassant', 'En passant', 'Take the pawn that just went past.'),
  ] },
  { name: 'Goals', themes: [
    T('equality', 'Save the game', 'Come back from a worse position to level.'),
    T('advantage', 'Get an edge', 'Win enough to be clearly better.'),
    T('crushing', 'Crush', 'Win a lot of material, or more.'),
  ] },
  { name: 'Length', themes: [
    T('oneMove', 'One move', 'A puzzle of a single move.'),
    T('short', 'Short', 'Two moves.'),
    T('long', 'Long', 'Three moves.'),
    T('veryLong', 'Very long', 'Four moves or more.'),
  ] },
  { name: 'Source', themes: [
    T('master', 'Master games', 'From games of titled players.'),
    T('masterVsMaster', 'Master against master', 'Both players titled.'),
    T('superGM', 'Top players', 'From games of the best players in the world.'),
  ] },
];

export const THEMES = new Map(THEME_GROUPS.flatMap((g) => g.themes).map((t) => [t.key, t]));
export const themeName = (k: string) => THEMES.get(k)?.name ?? k;
/** themes that say what the puzzle is about (not its phase, length, goal or source), for the line under a solved puzzle */
const QUIET = new Set(['opening', 'middlegame', 'endgame', 'oneMove', 'short', 'long', 'veryLong', 'master', 'masterVsMaster', 'superGM', 'advantage', 'crushing', 'equality']);
export const telling = (ts: string[]) => ts.filter((t) => !QUIET.has(t));
/** the motifs first, then the named mates and mate lengths, then the helpers (attraction, deflection...) */
const FIRST = ['fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'xRayAttack', 'smotheredMate', 'backRankMate', 'anastasiaMate', 'arabianMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate', 'hookMate', 'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'sacrifice', 'trappedPiece', 'hangingPiece', 'promotion', 'underPromotion', 'enPassant', 'castling'];
const rank = (t: string) => { const i = FIRST.indexOf(t); return i < 0 ? FIRST.length : i; };
/** The one theme a puzzle is shown as: the theme you chose to practise, else its main motif. */
export function mainTheme(ts: string[], chosen?: string): string | undefined {
  if (chosen && ts.includes(chosen)) return chosen;
  // a puzzle tagged only with its phase, length and goal has no motif here (motifOf in explain.ts looks at the moves)
  return telling(ts).slice().sort((a, b) => rank(a) - rank(b))[0];
}
