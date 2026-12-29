/** Hanging material checks for slips and the trappy temperament (static exchange on the board). */
import { Position } from '@rooq/rules';
import { boardOf, colorOf, other, seeSquare, valueOf, type Bd } from '@rooq/review/board';

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Most material `by` can win with one capture sequence somewhere on the board. */
export function bestGrab(b: Bd, by: 'white' | 'black'): number {
  let best = 0;
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || colorOf(p) === by || p.toLowerCase() === 'k') continue;
    const g = seeSquare(b, s, by);
    if (g > best) best = g;
  }
  return best;
}

export interface MoveFacts {
  uci: string;
  capture: number;
  check: boolean;
  /** material the opponent can grab right after, minus what this move captured */
  loses: number;
  /** material this move threatens to win next turn that was not already on offer */
  threat: number;
}

/** Facts for every legal move of a position (cost: one static exchange scan per move). */
export function moveFacts(fen: string): MoveFacts[] {
  const pos = Position.fromFen(fen);
  const me = pos.toMove;
  const opp = other(me);
  const b0 = boardOf(fen);
  const before = bestGrab(b0, me);
  const out: MoveFacts[] = [];
  for (const code of pos.legalCodes()) {
    const uci = pos.uci(code);
    const to = (uci.charCodeAt(2) - 97) + (uci.charCodeAt(3) - 49) * 8;
    const victim = b0[to];
    const capture = victim && colorOf(victim) !== me ? VAL[victim.toLowerCase()] ?? 0 : uci[0] !== uci[2] && b0[(uci.charCodeAt(0) - 97) + (uci.charCodeAt(1) - 49) * 8]?.toLowerCase() === 'p' ? 1 : 0;
    const p2 = pos.clone();
    p2.make(code);
    const fen2 = p2.fen();
    const check = p2.inCheck();
    const b1 = boardOf(fen2);
    const lost = check ? 0 : bestGrab(b1, opp);
    const mine = bestGrab(b1, me);
    out.push({ uci, capture, check, loses: Math.max(0, lost - capture), threat: Math.max(0, mine - before) });
  }
  return out;
}

export const valueOfPiece = valueOf;
