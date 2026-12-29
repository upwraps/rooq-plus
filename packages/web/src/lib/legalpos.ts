/**
 * What is wrong with a position before anything plays from it or the engine searches it (Stockfish cannot take a
 * side with 24 pawns or two kings). '' when it is fine. One short line, shown where the position is set up.
 */
import { Position } from '@rooq/rules';

export function positionProblem(fen: string, chess960 = false): string {
  const [place = '', turn = 'w'] = fen.trim().split(/\s+/);
  const rows = place.split('/');
  if (rows.length !== 8) return 'The board needs eight ranks.';
  const count = { w: { K: 0, P: 0, all: 0 }, b: { K: 0, P: 0, all: 0 } };
  for (let k = 0; k < 8; k++) {
    let files = 0;
    for (const ch of rows[k]) {
      if (/\d/.test(ch)) { files += +ch; continue; }
      files++;
      const side = ch === ch.toUpperCase() ? 'w' : 'b';
      const role = ch.toUpperCase();
      count[side].all++;
      if (role === 'K') count[side].K++;
      if (role === 'P') { count[side].P++; if (k === 0 || k === 7) return 'Pawns cannot stand on the first or last rank.'; }
    }
    if (files !== 8) return 'Each rank needs eight squares.';
  }
  for (const [s, name] of [['w', 'White'], ['b', 'Black']] as const) {
    const c = count[s];
    if (c.K !== 1) return name + (c.K ? ' has ' + c.K + ' kings' : ' has no king') + ' (exactly one).';
    if (c.P > 8) return name + ' has ' + c.P + ' pawns (max 8).';
    if (c.all > 16) return name + ' has ' + c.all + ' pieces (max 16).';
  }
  try {
    const other = place + ' ' + (turn === 'w' ? 'b' : 'w') + ' - - 0 1';
    if (Position.fromFen(other, chess960).inCheck()) return (turn === 'w' ? 'Black' : 'White') + ' is in check, but it is not their move.';
    Position.fromFen(fen, chess960);
  } catch (e) { return (e as Error).message || 'That is not a legal position.'; }
  return '';
}
