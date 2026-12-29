import { Position, sanOf } from '@rooq/rules';
import { boardOf, seeSquare, sqIdx } from './board';
import type { Color } from './types';

export interface LineStep {
  uci: string;
  san: string;
  fenBefore: string;
  fen: string;
  color: Color;
  /** FEN letter of a captured piece */
  captured?: string;
  promotion?: string;
}

/** Internal move code for a UCI string in pos, or undefined when illegal. */
export function codeOf(pos: Position, uci: string): number | undefined {
  for (const c of pos.legalCodes()) if (pos.uci(c) === uci) return c;
  return undefined;
}

/** Play UCI moves from a FEN; stops at the first illegal move. */
export function playLine(fen: string, pv: string[], chess960 = false, max = pv.length): LineStep[] {
  const out: LineStep[] = [];
  let pos: Position;
  try { pos = Position.fromFen(fen, chess960); } catch { return out; }
  for (const uci of pv.slice(0, max)) {
    const code = codeOf(pos, uci);
    if (code === undefined) break;
    const before = pos.fen();
    const color = pos.toMove;
    const san = sanOf(pos, code);
    const from = uci.slice(0, 2), to = uci.slice(2, 4);
    const moving = pos.pieceAt(from);
    let target = pos.pieceAt(to);
    let captured: string | undefined;
    if (target && target.color !== color) captured = letter(target.role, target.color);
    else if (!target && moving?.role === 'pawn' && from[0] !== to[0]) captured = color === 'white' ? 'p' : 'P';
    pos.make(code);
    pos.commit();
    target = undefined;
    out.push({ uci, san, fenBefore: before, fen: pos.fen(), color, captured, promotion: uci[4] });
  }
  return out;
}

function letter(role: string, color: Color) {
  const l = role === 'knight' ? 'n' : role[0];
  return color === 'white' ? l.toUpperCase() : l;
}

/** SAN for a UCI line, with move numbers: "14. Nf3 Bg4 15. h3" or "14… Bg4 15. h3". */
export function lineSan(steps: LineStep[], startPly: number): string {
  const words: string[] = [];
  steps.forEach((s, i) => {
    const ply = startPly + i; // ply of this move, 1 = White's first
    const num = Math.floor((ply - 1) / 2) + 1;
    if (ply % 2 === 1) words.push(num + '. ' + s.san);
    else if (i === 0) words.push(num + '\u2026 ' + s.san);
    else words.push(s.san);
  });
  return words.join(' ');
}

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Material won and lost by `side` along a line, counted after the last reply that fits in max plies.
 * Returns the pieces each side lost (net, same roles cancelled) and the point balance.
 */
export function lineMaterial(steps: LineStep[], side: Color, max = 8): { net: number; lost: string[]; won: string[] } {
  const end = Math.min(steps.length, max);
  const lost: string[] = [], won: string[] = [];
  for (const s of steps.slice(0, end)) {
    if (s.captured) {
      const r = s.captured.toLowerCase();
      if (s.color === side) won.push(r); else lost.push(r);
    }
    if (s.promotion) {
      const r = s.promotion;
      if (s.color === side) { won.push(r); lost.push('p'); } else { lost.push(r); won.push('p'); }
    }
  }
  // cancel equal roles
  for (let i = lost.length - 1; i >= 0; i--) {
    const j = won.indexOf(lost[i]);
    if (j >= 0) { won.splice(j, 1); lost.splice(i, 1); }
  }
  let net = won.reduce((a, r) => a + VAL[r], 0) - lost.reduce((a, r) => a + VAL[r], 0);
  // the line may stop mid-exchange: let the side to move take back on the last square
  const last = steps[end - 1];
  if (last?.captured) {
    const b = boardOf(last.fen);
    const toMove: Color = last.color === 'white' ? 'black' : 'white';
    const back = seeSquare(b, sqIdx(last.uci.slice(2, 4)), toMove);
    net += toMove === side ? back : -back;
  }
  return { net, lost, won };
}
