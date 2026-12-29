/**
 * Library: tactics themes. Keys are the lichess puzzle themes (puzzles/themes.ts names them); each has a few plain
 * lines here and an example puzzle from the lichess puzzle database (CC0) in theme-examples.json, checked by
 * scripts/library/qa.ts (legal, tagged with the theme, a mate theme ends in mate; the fork wins material, with no mate).
 * Puzzle tags that name an attack or a kind of position rather than a tactic (kingside attack, exposed king, advanced
 * pawn, attack on f2 or f7), and ones that are a kind of move rather than a tactic (hanging piece, quiet move, defensive
 * move, collinear move), stay in Puzzles and are not listed here.
 */
export const THEME_TEXT: Record<string, string[]> = {
  fork: ['One piece attacks two or more at once. Only one can be saved.', 'Any piece can fork. A knight fork is the hardest to meet: the pieces it attacks cannot attack it back, unless one of them is a knight.'],
  pin: ['A piece cannot move without exposing a more valuable piece behind it.', 'Against the king the pin is absolute: the piece is not allowed to move at all.'],
  skewer: ['A pin turned round: the valuable piece is in front. It moves away and the piece behind it is taken.'],
  discoveredAttack: ['One piece moves out of the way and opens an attack by the piece behind it.', 'The piece that moves can make a threat of its own: two threats in one move.'],
  discoveredCheck: ['A piece moves and uncovers a check from the piece behind it.', 'The piece that moved can go almost anywhere, since the check comes first.'],
  doubleCheck: ['Two pieces give check at once. Blocking or taking stops only one, so the king has to move.'],
  hangingPiece: ['A piece that nothing defends, or not enough. Take it.'],
  trappedPiece: ['A piece with no safe square to go to. Attack it and it is lost.'],
  sacrifice: ['Give up material on purpose to get more back: mate, more material or a winning attack.'],
  capturingDefender: ['Take the piece that guards something; then the guarded piece or square falls.'],
  attraction: ['Lure a piece, often the king, onto a square where it can be hit: mated, forked or skewered.'],
  deflection: ['Force a defender away from its job, then take what it was guarding.'],
  clearance: ['Move a piece out of the way, often with a threat, so another piece can use its square or line.'],
  interference: ['Put a piece between a defender and what it defends, cutting the line between them.'],
  intermezzo: ['Instead of the expected move, often a recapture, first play a stronger one: a check or a bigger threat.'],
  quietMove: ['A move with no check and no capture that still wins, often by making a threat that cannot be met.'],
  defensiveMove: ['The move that holds, when everything else loses. Find it before the attack lands.'],
  xRayAttack: ['A piece attacks or defends through another piece on the same line.'],
  zugzwang: ['Every move makes things worse, and passing is not allowed. Common in endgames.'],
  collinearMove: ['A piece moves along a line it already controls, for example a rook sliding down its own file.'],
  promotion: ['A pawn that reaches the last rank becomes a queen, rook, bishop or knight.'],
  underPromotion: ['Promote to a knight, rook or bishop instead of a queen: to give check with a knight, or to avoid stalemate.'],
  castling: ['Castling wins here: it brings the rook into play with a threat, or takes the king out of danger in time.'],
  enPassant: ['A pawn that moves two squares can be taken as if it moved one, but only straight after.'],
};

/** the order the Library shows them in */
export const THEME_GROUPS_LIB: { name: string; keys: string[] }[] = [
  { name: 'Motifs', keys: ['fork', 'pin', 'skewer', 'discoveredAttack', 'discoveredCheck', 'doubleCheck', 'trappedPiece', 'sacrifice', 'capturingDefender'] },
  { name: 'Ideas', keys: ['attraction', 'deflection', 'clearance', 'interference', 'intermezzo', 'xRayAttack', 'zugzwang'] },
  { name: 'Special moves', keys: ['promotion', 'underPromotion', 'castling', 'enPassant'] },
];
