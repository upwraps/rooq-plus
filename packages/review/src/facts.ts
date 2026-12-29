import { Position } from '@rooq/rules';
import {
  ROLE_OF, attackersOf, attacksFrom, between, boardOf, colorOf, dirsOf, lower, other, rayPieces, seeMove, seeSquare, sqIdx, sqName,
  valueOf, type Bd, type RoleName,
} from './board';
import { codeOf, lineMaterial, playLine, type LineStep } from './line';
import type { Color } from './types';

export interface PieceAt { role: RoleName; sq: string }

/** A tactical fact about one move (what the move does). */
export type Tactic =
  | { kind: 'mate'; backRank: boolean }
  | { kind: 'doubleCheck' }
  | { kind: 'fork'; piece: PieceAt; targets: PieceAt[] }
  | { kind: 'discovered'; check: boolean; piece: PieceAt; target?: PieceAt }
  | { kind: 'pin'; absolute: boolean; pinned: PieceAt; behind: PieceAt }
  | { kind: 'skewer'; front: PieceAt; back: PieceAt }
  | { kind: 'trapped'; target: PieceAt }
  | { kind: 'wins'; target: PieceAt }
  | { kind: 'promotes'; role: RoleName };

const at = (b: Bd, s: number): PieceAt => ({ role: ROLE_OF[lower(b[s])], sq: sqName(s) });

/**
 * What the first move of a line does, checked against the line itself: a fork, pin or skewer only
 * counts when the line then wins material (or mates). Returns undefined when nothing is certain.
 */
export function tacticOf(fen: string, line: string[], chess960 = false): Tactic | undefined {
  const steps = playLine(fen, line, chess960, 10);
  if (!steps.length) return undefined;
  const first = steps[0];
  const side = first.color;
  const opp = other(side);
  const b0 = boardOf(first.fenBefore);
  const b1 = boardOf(first.fen);
  const from = sqIdx(first.uci.slice(0, 2));
  let to = sqIdx(first.uci.slice(2, 4));
  const after = Position.fromFen(first.fen, chess960);
  // castling: the king is where the board says, not on the rook square
  const isCastle = (lower(b0[from]) === 'k' && Math.abs((to & 7) - (from & 7)) > 1) || (!!b0[to] && colorOf(b0[to]) === side);
  if (isCastle) to = -1;

  if (after.isCheckmate()) return { kind: 'mate', backRank: isBackRankMate(b1, after, opp) };
  const checkers = after.checkers();
  if (checkers.length >= 2) return { kind: 'doubleCheck' };

  const mat = lineMaterial(steps, side, 8);
  const lineMates = steps.some((s, i) => i > 0 && s.color === side && Position.fromFen(s.fen, chess960).isCheckmate());
  const pays = (min: number) => lineMates || mat.net >= min;

  if (to >= 0) {
    const mover = b1[to];
    const mVal = valueOf(mover);
    const safe = seeSquare(b1, to, opp) <= 0;

    // fork
    if (safe) {
      const targets: number[] = [];
      for (const t of attacksFrom(b1, to)) {
        const p = b1[t];
        if (!p || colorOf(p) !== opp) continue;
        const v = valueOf(p);
        if (lower(p) === 'k' || ((v > mVal || seeMove(b1, to, t) > 0) && v >= 3)) targets.push(t);
      }
      if (targets.length >= 2 && pays(2)) return { kind: 'fork', piece: at(b1, to), targets: targets.sort((a, b) => valueOf(b1[b]) - valueOf(b1[a])).map((t) => at(b1, t)) };
    }

    // discovered attack or check: a friendly slider that now sees through the from square
    for (let s = 0; s < 64; s++) {
      const p = b1[s];
      if (!p || s === to || colorOf(p) !== side || !'bqr'.includes(lower(p))) continue;
      const now = attacksFrom(b1, s), was = new Set(attacksFrom(b0, s));
      for (const t of now) {
        const q = b1[t];
        if (!q || colorOf(q) !== opp || was.has(t) || !between(s, from, t)) continue;
        if (lower(q) === 'k') return { kind: 'discovered', check: true, piece: at(b1, s) };
        if ((valueOf(q) > valueOf(p) || seeMove(b1, s, t) > 0) && valueOf(q) >= 3 && pays(2)) return { kind: 'discovered', check: false, piece: at(b1, s), target: at(b1, t) };
      }
    }

    // pin and skewer along the moved piece's lines
    if (safe && 'bqr'.includes(lower(mover))) {
      for (const d of dirsOf(lower(mover))) {
        const ray = rayPieces(b1, to, d);
        const [a, c] = ray;
        if (a === undefined || c === undefined) continue;
        const pa = b1[a], pc = b1[c];
        if (colorOf(pa) !== opp || colorOf(pc) !== opp) continue;
        const va = valueOf(pa), vc = valueOf(pc);
        if (lower(pc) === 'k' && lower(pa) !== 'p' && pays(1)) return { kind: 'pin', absolute: true, pinned: at(b1, a), behind: at(b1, c) };
        // a pin only wins when the piece behind is worth more than the pinner, or nothing guards it (a guarded queen behind a pinned piece, with a queen pinning, is only a trade)
        if (lower(pa) !== 'k' && vc > va && vc >= 5 && va >= 3 && (vc > mVal || !attackersOf(b1, c, opp).length) && pays(2)) return { kind: 'pin', absolute: false, pinned: at(b1, a), behind: at(b1, c) };
        if ((lower(pa) === 'k' || va > vc) && vc >= 3 && (lower(pa) === 'k' || va >= 9) && pays(2)) return { kind: 'skewer', front: at(b1, a), back: at(b1, c) };
      }
    }

    // trapped: an enemy piece the moved piece attacks that cannot escape (not while in check: check limits its moves)
    if (pays(2) && !after.inCheck()) {
      for (const t of attacksFrom(b1, to)) {
        const p = b1[t];
        if (!p || colorOf(p) !== opp || !'nbrq'.includes(lower(p))) continue;
        if (seeSquare(b1, t, side) <= 0) continue;
        if (isTrapped(after, b1, t, side)) {
          const lost = mat.won.includes(lower(p));
          if (lost) return { kind: 'trapped', target: at(b1, t) };
        }
      }
    }
  }

  // a capture that wins material
  if (first.captured && !isCastle) {
    const capSq = sqIdx(first.uci.slice(2, 4));
    const gain = seeMove(b0, from, capSq);
    if (gain >= 1 && pays(1)) return { kind: 'wins', target: { role: ROLE_OF[first.captured.toLowerCase()], sq: sqName(capSq) } };
  }
  if (first.promotion) return { kind: 'promotes', role: ROLE_OF[first.promotion] };
  return undefined;
}

function isBackRankMate(b: Bd, pos: Position, mated: Color): boolean {
  const k = b.findIndex((p) => p === (mated === 'white' ? 'K' : 'k'));
  if (k < 0) return false;
  const back = mated === 'white' ? 0 : 7;
  if (k >> 3 !== back) return false;
  const checkers = pos.checkers();
  if (checkers.length !== 1) return false;
  const c = checkers[0];
  const cp = lower(b[c]);
  return (cp === 'r' || cp === 'q') && c >> 3 === back;
}

function isTrapped(pos: Position, b: Bd, sq: number, attacker: Color): boolean {
  // the piece's side is to move in pos
  const name = sqName(sq);
  for (const code of pos.legalCodes()) {
    const u = pos.uci(code);
    if (u.slice(0, 2) !== name) continue;
    const d = sqIdx(u.slice(2, 4));
    const c = b.slice();
    const gained = c[d] ? valueOf(c[d]) : 0;
    c[d] = c[sq];
    c[sq] = '';
    if (gained - seeSquare(c, d, attacker) >= 0) return false;
  }
  return true;
}

/** Material lost by the side that played the first move, along the opponent's refutation. */
export function materialAfter(fen: string, line: string[], side: Color, chess960 = false) {
  return lineMaterial(playLine(fen, line, chess960, 10), side, 8);
}

export { codeOf, playLine, type LineStep };
