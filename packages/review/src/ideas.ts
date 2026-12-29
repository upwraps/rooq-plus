/**
 * Idea detectors for the coach. Each one reads the board before and after a move (and, where a
 * claim depends on what follows, the engine line after it) and returns a concrete fact about the
 * move that is true on the board. No guesses: a detector that is not sure returns nothing.
 */
import { Position, sanOf } from '@rooq/rules';
import { ROLE_OF, attackersOf, attacksFrom, boardOf, colorOf, lower, other, seeMove, seeSquare, sqIdx, sqName, valueOf, type Bd } from './board';
import { tacticOf, type PieceAt } from './facts';
import { lineMaterial, playLine } from './line';
import type { Color } from './types';

export type IdeaKey =
  // mate
  | 'checkmate' | 'mateThreat' | 'stopsMate'
  // material and tactics proven by the line
  | 'sacrificeMate' | 'sacrifice' | 'fork' | 'pinKing' | 'pin' | 'skewer' | 'discCheck' | 'disc' | 'doubleCheck'
  | 'trapped' | 'freePiece' | 'winsExchange' | 'wins' | 'promotes' | 'checkWins' | 'lineWins'
  // threats
  | 'kick' | 'threat'
  // defence
  | 'recapture' | 'removesAttacker' | 'savesPiece' | 'defends' | 'escapesCheck' | 'blocksCheck' | 'takesChecker'
  // positional
  | 'castlesOpposite' | 'castles' | 'tradeAhead' | 'trade' | 'develops' | 'preparesCastle' | 'centre' | 'fightsCentre'
  | 'fianchetto' | 'outpost' | 'doublesRooks' | 'openFile' | 'halfOpen' | 'rookSeventh' | 'connectsRooks'
  | 'makesPassed' | 'pushesPassedNear' | 'pushesPassed' | 'opposition' | 'kingActive' | 'luft'
  // small facts
  | 'check' | 'takes' | 'retreat' | 'activates' | 'space';

export type FlawKey = 'givesUpCastling' | 'givesUpCastlingSide' | 'weakensKing';

export interface Idea {
  key: IdeaKey;
  /** priority: 0 mate, 1 material, 2 threats, 3 defence, 4 positional, 5 small facts */
  tier: number;
  slots: Record<string, string>;
  /** the piece the idea wins or hits */
  target?: PieceAt;
}

export interface Flaw { key: FlawKey; slots: Record<string, string> }

/** "rook on a8", or "king". */
export const pn = (p: PieceAt) => (p.role === 'king' ? 'king' : p.role + ' on ' + p.sq);

const fileOf = (s: number) => s & 7;
const rankOf = (s: number) => s >> 3;
/** rank counted from the side's own back rank, 0..7 */
const rel = (s: number, c: Color) => (c === 'white' ? rankOf(s) : 7 - rankOf(s));
const kingOf = (b: Bd, c: Color) => b.indexOf(c === 'white' ? 'K' : 'k');
const own = (p: string, c: Color) => !!p && colorOf(p) === c;
const at = (b: Bd, s: number): PieceAt => ({ role: ROLE_OF[lower(b[s])], sq: sqName(s) });
const CENTRE = [27, 28, 35, 36];
const PLURAL: Record<string, string> = { knight: 'knights', bishop: 'bishops', rook: 'rooks', queen: 'queens', pawn: 'pawns' };
const withA = (r: string) => (r === 'queen' ? 'the queen' : 'a ' + r);

const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const ART: Record<string, string> = { pawn: 'a pawn', knight: 'a knight', bishop: 'a bishop', rook: 'a rook', queen: 'the queen' };

/** "a knight", "two pawns", "the exchange", "a rook for a knight". */
export function lostText(lost: string[], won: string[]): string {
  const l = lost.map((r) => NAME[r]).filter(Boolean), w = won.map((r) => NAME[r]).filter(Boolean);
  if (l.length === 1 && l[0] === 'rook' && w.length === 1 && (w[0] === 'knight' || w[0] === 'bishop')) return 'the exchange';
  const count = (arr: string[]) => {
    const m = new Map<string, number>();
    for (const x of arr) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m].map(([r, n]) => (n === 1 ? (ART[r] ?? 'a ' + r) : (n === 2 ? 'two ' : n === 3 ? 'three ' : 'several ') + r + 's')).join(' and ');
  };
  const a = count(l);
  return w.length ? a + ' for ' + count(w).replace(/^the /, 'a ') : a;
}

/** Material balance for c (pawn = 1). */
export function material(b: Bd, c: Color): number {
  let s = 0;
  for (const p of b) if (p && lower(p) !== 'k') s += colorOf(p) === c ? valueOf(p) : -valueOf(p);
  return s;
}

export function isEndgame(b: Bd): boolean {
  let v = 0, queens = 0;
  for (const p of b) {
    if (!p || 'pk'.includes(lower(p))) continue;
    v += valueOf(p);
    if (lower(p) === 'q') queens++;
  }
  return (queens === 0 && v <= 26) || v <= 20;
}

/** No enemy pawn ahead on the same or a neighbouring file. */
export function isPassed(b: Bd, sq: number, c: Color): boolean {
  const f = fileOf(sq), r = rankOf(sq);
  const enemy = c === 'white' ? 'p' : 'P';
  for (let ff = f - 1; ff <= f + 1; ff++) {
    if (ff < 0 || ff > 7) continue;
    for (let rr = 0; rr < 8; rr++) {
      if (c === 'white' ? rr <= r : rr >= r) continue;
      if (b[rr * 8 + ff] === enemy) return false;
    }
  }
  return true;
}

function passedSet(b: Bd, c: Color): Set<number> {
  const out = new Set<number>();
  const mine = c === 'white' ? 'P' : 'p';
  for (let s = 0; s < 64; s++) if (b[s] === mine && isPassed(b, s, c)) out.add(s);
  return out;
}

/** The same position with the other side to move (no en passant); undefined when the side to move is in check. */
export function passTurn(fen: string): string | undefined {
  try {
    if (Position.fromFen(fen).inCheck()) return undefined;
  } catch { return undefined; }
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

/** A mate in one for the side to move. */
export function mateInOne(fen: string | undefined, chess960 = false): { san: string; sq: string; uci: string } | undefined {
  if (!fen) return undefined;
  let pos: Position;
  try { pos = Position.fromFen(fen, chess960); } catch { return undefined; }
  const legal = pos.legalCodes();
  for (const c of legal) {
    pos.make(c);
    const mate = pos.isCheckmate();
    pos.unmake();
    if (mate) {
      const u = pos.uci(c);
      return { san: sanOf(pos, c, legal), sq: u.slice(2, 4), uci: u };
    }
  }
  return undefined;
}

/** Enemy pieces that side 'by' can win at least min points from by capturing now. */
function threats(b: Bd, by: Color, min = 2): Map<number, number> {
  const out = new Map<number, number>();
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || colorOf(p) === by || lower(p) === 'k') continue;
    let best = 0;
    for (const a of attackersOf(b, s, by)) best = Math.max(best, seeMove(b, a, s));
    if (best >= min) out.set(s, best);
  }
  return out;
}

function mobility(b: Bd, s: number): number {
  const c = colorOf(b[s]);
  return attacksFrom(b, s).filter((t) => !b[t] || colorOf(b[t]) !== c).length;
}

function rooksConnected(b: Bd, c: Color): boolean {
  const back = c === 'white' ? 0 : 7;
  const r = c === 'white' ? 'R' : 'r';
  const rooks: number[] = [];
  for (let f = 0; f < 8; f++) if (b[back * 8 + f] === r) rooks.push(back * 8 + f);
  if (rooks.length !== 2) return false;
  for (let s = rooks[0] + 1; s < rooks[1]; s++) if (b[s]) return false;
  return true;
}

/** A rook on sq with a rook of the same colour on its file and nothing between. */
function doubledOn(b: Bd, sq: number): boolean {
  const p = b[sq];
  if (!p) return false;
  for (const d of [8, -8]) {
    for (let s = sq + d; s >= 0 && s < 64; s += d) {
      if (!b[s]) continue;
      if (b[s] === p) return true;
      break;
    }
  }
  return false;
}

function castleWing(pos: Position): string | undefined {
  for (const c of pos.legalCodes()) {
    const s = sanOf(pos, c);
    if (s.startsWith('O-O-O')) return 'queenside';
    if (s.startsWith('O-O')) return 'kingside';
  }
  return undefined;
}

export interface IdeaOptions { chess960?: boolean; recapture?: boolean }

/**
 * Good ideas of the first move of a line, highest priority first. cont is the engine line after the
 * move (opponent first); claims about winning material are checked against it.
 */
export function ideasOf(fen: string, uci: string, cont: string[] = [], opt: IdeaOptions = {}): Idea[] {
  const c960 = !!opt.chess960;
  const steps = playLine(fen, [uci, ...cont], c960, 12);
  if (!steps.length) return [];
  const first = steps[0];
  const side = first.color, opp = other(side);
  const b0 = boardOf(first.fenBefore), b1 = boardOf(first.fen);
  const pos0 = Position.fromFen(first.fenBefore, c960), pos1 = Position.fromFen(first.fen, c960);
  const from = sqIdx(uci.slice(0, 2));
  const to = sqIdx(uci.slice(2, 4));
  const role = lower(b0[from]);
  const castle = (role === 'k' && Math.abs(fileOf(to) - fileOf(from)) > 1) || own(b0[to], side);
  const out: Idea[] = [];
  const add = (key: IdeaKey, tier: number, slots: Record<string, string> = {}, target?: PieceAt) => {
    if (!out.some((i) => i.key === key)) out.push({ key, tier, slots, target });
  };
  const fullmove = +(first.fenBefore.split(' ')[5] ?? 1);
  const endgame = isEndgame(b0);
  const opening = fullmove <= 15 && !endgame;
  const back = side === 'white' ? 0 : 7;

  if (pos1.isCheckmate()) return [{ key: 'checkmate', tier: 0, slots: {} }];

  // mate threats, made and stopped
  if (!pos1.inCheck()) {
    const mt = mateInOne(passTurn(first.fen), c960);
    if (mt) add('mateThreat', 0, { threat: mt.san, sq: mt.sq });
  }
  if (!pos0.inCheck()) {
    const was = mateInOne(passTurn(first.fenBefore), c960);
    if (was && !mateInOne(first.fen, c960)) add('stopsMate', 0, { threat: was.san, sq: was.sq });
  }

  // sacrifice: the piece is taken, and the line still comes out ahead or mates
  const mat = lineMaterial(steps, side, 10);
  const lineMates = steps.some((s, i) => i > 0 && s.color === side && Position.fromFen(s.fen, c960).isCheckmate());
  if (!castle && 'nbrq'.includes(role)) {
    const give = first.captured ? -seeMove(b0, from, to) : seeSquare(b1, to, opp);
    const taken = !!steps[1]?.captured && steps[1].uci.slice(2, 4) === sqName(to);
    if (give >= 2 && taken && (lineMates || mat.net >= 1)) add(lineMates ? 'sacrificeMate' : 'sacrifice', 1, { role: ROLE_OF[role] });
  }

  const t = tacticOf(fen, [uci, ...cont], c960);
  if (t) {
    switch (t.kind) {
      case 'fork': add('fork', 1, { t1: pn(t.targets[0]), t2: pn(t.targets[1]), piece: t.piece.role }, t.targets[0]); break;
      case 'pin':
        if (t.absolute) add('pinKing', 1, { pinned: pn(t.pinned) }, t.pinned);
        else add('pin', 1, { pinned: pn(t.pinned), behind: pn(t.behind) }, t.pinned);
        break;
      case 'skewer': add('skewer', 1, { front: pn(t.front), back: pn(t.back) }, t.back); break;
      case 'discovered':
        if (t.check) add('discCheck', 1, { piece: t.piece.role });
        else add('disc', 1, { piece: t.piece.role, target: pn(t.target!) }, t.target);
        break;
      case 'doubleCheck': add('doubleCheck', 1); break;
      case 'trapped': add('trapped', 1, { target: pn(t.target) }, t.target); break;
      case 'promotes': add('promotes', 1, { role: t.role }); break;
      case 'wins': {
        if (opt.recapture) break;
        const defended = attackersOf(b0, to, opp).length > 0;
        const slots = { target: pn(t.target), role: t.target.role, sq: t.target.sq };
        if (!defended) add('freePiece', 1, slots, t.target);
        else if (t.target.role === 'rook' && (role === 'n' || role === 'b')) add('winsExchange', 1, slots, t.target);
        else add('wins', 1, slots, t.target);
        break;
      }
      default: break;
    }
  }

  // no named tactic, but the forcing line still wins material
  const short = lineMaterial(steps, side, 6);
  if (!out.some((i) => i.tier <= 1) && !opt.recapture && !lineMates && short.net >= 2 && short.won.length) {
    add(pos1.inCheck() ? 'checkWins' : 'lineWins', 1, { won: lostText(short.won, short.lost) });
  }

  // threats that were not there before (not for a capture that is simply taken back)
  const takenBack = !!first.captured && steps[1]?.uci.slice(2, 4) === sqName(to);
  if (role === 'p' && !castle && !takenBack && seeSquare(b1, to, opp) <= 0) {
    const hit = attacksFrom(b1, to).filter((s) => b1[s] && colorOf(b1[s]) === opp && 'nbrq'.includes(lower(b1[s])) && !attacksFrom(b0, from).includes(s));
    if (hit.length) {
      hit.sort((a, b) => valueOf(b1[b]) - valueOf(b1[a]));
      add('kick', 2, { target: pn(at(b1, hit[0])) }, at(b1, hit[0]));
    }
  }
  if (!out.some((i) => i.key === 'kick') && !takenBack) {
    const before = threats(b0, side), after = threats(b1, side);
    const fresh = [...after.keys()].filter((s) => !before.has(s) && !out.some((i) => i.target?.sq === sqName(s)));
    if (fresh.length) {
      fresh.sort((a, b) => valueOf(b1[b]) - valueOf(b1[a]));
      add('threat', 2, { target: pn(at(b1, fresh[0])) }, at(b1, fresh[0]));
    }
  }

  if (first.captured && !castle && !opt.recapture) {
    const cap = first.captured.toLowerCase();
    if (valueOf(cap) === valueOf(role) && seeMove(b0, from, to) === 0 && takenBack) {
      const trade = cap === role ? PLURAL[ROLE_OF[role]] : withA(ROLE_OF[role]) + ' for ' + withA(ROLE_OF[cap]);
      add(material(b0, side) >= 2 ? 'tradeAhead' : 'trade', 4, { trade });
    }
  }
  if (first.captured && !castle && !opt.recapture && seeMove(b0, from, to) >= 0 && !out.some((i) => i.key === 'trade' || i.key === 'tradeAhead')) {
    add('takes', first.captured.toLowerCase() === 'p' ? 5 : 3, { target: pn({ role: ROLE_OF[first.captured.toLowerCase()], sq: sqName(to) }) });
  }

  // defence
  if (opt.recapture && first.captured) add('recapture', 3, { role: ROLE_OF[first.captured.toLowerCase()] });
  if (pos0.inCheck()) {
    if (role === 'k') add('escapesCheck', 3);
    else if (first.captured && pos0.checkers().includes(to)) add('takesChecker', 3);
    else if (!first.captured) add('blocksCheck', 3);
  }
  if (!castle && role !== 'k' && role !== 'p' && seeSquare(b0, from, opp) > 0 && seeSquare(b1, to, opp) <= 0 && !first.captured && !pos0.inCheck()) {
    add('savesPiece', 3, { piece: ROLE_OF[role] });
  }
  for (let s = 0; s < 64; s++) {
    const p = b1[s];
    if (s === to || !own(p, side) || !'pnbrq'.includes(lower(p))) continue;
    if (b0[s] !== p || seeSquare(b0, s, opp) <= 0 || seeSquare(b1, s, opp) > 0) continue;
    if (first.captured && attackersOf(b0, s, opp).includes(to)) { if (lower(p) !== 'p') add('removesAttacker', 3, { piece: pn(at(b1, s)) }); }
    else add('defends', 3, { piece: pn(at(b1, s)) });
    break;
  }

  // positional
  if (castle) {
    const k = kingOf(b1, side);
    const wing = fileOf(k) >= 4 ? 'kingside' : 'queenside';
    const ok = kingOf(b1, opp);
    const oppBack = opp === 'white' ? 0 : 7;
    const oppWing = ok >= 0 && rankOf(ok) === oppBack ? (fileOf(ok) >= 6 ? 'kingside' : fileOf(ok) <= 2 ? 'queenside' : '') : '';
    add(oppWing && oppWing !== wing ? 'castlesOpposite' : 'castles', 4, { wing });
  }
  if ('nb'.includes(role) && rankOf(from) === back && rankOf(to) !== back && !first.captured && opening) add('develops', 4, { piece: ROLE_OF[role] });
  if (!castle && role !== 'k' && role !== 'r' && opening && !pos0.inCheck()) {
    const f = passTurn(first.fen);
    let now: string | undefined;
    try { now = f ? castleWing(Position.fromFen(f, c960)) : undefined; } catch { now = undefined; }
    // only when the line lets it happen: no check straight back, and the right to castle there is still there after
    // the mover's next move (7...Bc5 8.Bxf7+ Kxf7: Black never castles)
    const right = side === 'white' ? (now === 'kingside' ? 'K' : 'Q') : now === 'kingside' ? 'k' : 'q';
    const later = steps.slice(1, 3);
    const keeps = c960 || (!later.some((s, k) => k === 0 && Position.fromFen(s.fen, c960).inCheck()) && later.every((s) => (s.fen.split(' ')[2] ?? '').includes(right)));
    if (now && keeps && !castleWing(pos0)) add('preparesCastle', 4, { wing: now });
  }
  if (role === 'p' && !endgame && !takenBack) {
    if (CENTRE.includes(to)) add('centre', 4, { sq: sqName(to) });
    else if (fullmove <= 20 && (fileOf(to) === 2 || fileOf(to) === 5)) {
      const hits = attacksFrom(b1, to).filter((s) => CENTRE.includes(s) && !own(b1[s], side));
      if (hits.length) add('fightsCentre', 4, { sq: sqName(hits[0]) });
    }
  }
  if (role === 'b' && rankOf(from) === back) {
    const fi: Record<string, string> = side === 'white' ? { b2: 'b3', g2: 'g3' } : { b7: 'b6', g7: 'g6' };
    const pawnSq = fi[sqName(to)];
    if (pawnSq && b1[sqIdx(pawnSq)] === (side === 'white' ? 'P' : 'p')) add('fianchetto', 4, { wing: fileOf(to) >= 4 ? 'kingside' : 'queenside' });
  }
  if ('nb'.includes(role) && !castle) {
    const rr = rel(to, side);
    const mine = side === 'white' ? 'P' : 'p', theirs = side === 'white' ? 'p' : 'P';
    const supported = attackersOf(b1, to, side).some((s) => b1[s] === mine);
    let kickable = false;
    for (const ff of [fileOf(to) - 1, fileOf(to) + 1]) {
      if (ff < 0 || ff > 7) continue;
      for (let r = 0; r < 8; r++) {
        const ahead = side === 'white' ? r > rankOf(to) : r < rankOf(to);
        if (ahead && b1[r * 8 + ff] === theirs) kickable = true;
      }
    }
    if (rr >= 3 && rr <= 5 && supported && !kickable && seeSquare(b1, to, opp) <= 0) add('outpost', 4, { piece: ROLE_OF[role], sq: sqName(to) });
  }
  if (role === 'r' && !castle) {
    if (doubledOn(b1, to) && !doubledOn(b0, from)) add('doublesRooks', 4, { file: 'abcdefgh'[fileOf(to)] });
    if (fileOf(to) !== fileOf(from)) {
      let mineP = 0, theirP = 0;
      for (let r = 0; r < 8; r++) {
        const p = b1[r * 8 + fileOf(to)];
        if (p === 'P' || p === 'p') { if (colorOf(p) === side) mineP++; else theirP++; }
      }
      const file = 'abcdefgh'[fileOf(to)];
      if (!mineP && !theirP) add('openFile', 4, { file });
      else if (!mineP) add('halfOpen', 4, { file });
    }
    if (rel(to, side) === 6 && rankOf(to) !== rankOf(from) && seeSquare(b1, to, opp) <= 0) {
      const ok = kingOf(b1, opp);
      const pawnOn7 = b1.some((p, s) => p === (opp === 'white' ? 'P' : 'p') && rankOf(s) === rankOf(to));
      if ((ok >= 0 && rel(ok, side) === 7) || pawnOn7) add('rookSeventh', 4);
    }
  }
  if (!castle && rooksConnected(b1, side) && !rooksConnected(b0, side)) add('connectsRooks', 4);
  if (fullmove > 10 || endgame) {
    const pb = passedSet(b0, side), pa = passedSet(b1, side);
    const moved = role === 'p' && !castle;
    if (moved && pa.has(to) && pb.has(from) && !first.captured) add(rel(to, side) >= 5 ? 'pushesPassedNear' : 'pushesPassed', 4, { sq: sqName(to) });
    else {
      for (const s of pa) {
        const was = moved && s === to ? pb.has(from) : pb.has(s);
        if (!was) { add('makesPassed', 4, { sq: sqName(s) }); break; }
      }
    }
  }
  if (role === 'k' && !castle) {
    const onlyKP = b1.every((p) => !p || 'kp'.includes(lower(p)));
    const ok = kingOf(b1, opp);
    if (onlyKP && ok >= 0) {
      const df = Math.abs(fileOf(ok) - fileOf(to)), dr = Math.abs(rankOf(ok) - rankOf(to));
      if ((df === 0 && dr === 2) || (dr === 0 && df === 2)) add('opposition', 4);
    }
    const cd = (s: number) => Math.max(Math.abs(fileOf(s) - 3.5), Math.abs(rankOf(s) - 3.5));
    if (endgame && !first.captured && !pos0.inCheck() && cd(to) < cd(from)) add('kingActive', 4);
  }
  if (role === 'p' && to - from === (side === 'white' ? 8 : -8)) {
    const k = kingOf(b0, side);
    if (k >= 0 && rankOf(k) === back && Math.abs(fileOf(k) - fileOf(from)) <= 1 && rel(from, side) === 1) {
      const front = [fileOf(k) - 1, fileOf(k), fileOf(k) + 1].filter((f) => f >= 0 && f < 8).map((f) => (back + (side === 'white' ? 1 : -1)) * 8 + f);
      const boxed = front.every((s) => !!b0[s] || attackersOf(b0, s, opp).length > 0);
      if (boxed && attackersOf(b1, from, opp).length === 0) add('luft', 4);
    }
  }
  if (pos1.inCheck()) add('check', 5);
  if ('nbrq'.includes(role) && !castle && !first.captured && seeSquare(b1, to, opp) <= 0) {
    if (rel(to, side) < rel(from, side) && rel(to, side) <= 2 && !out.some((i) => i.key === 'savesPiece')) add('retreat', 5, { piece: ROLE_OF[role], sq: sqName(to) });
    else if (mobility(b1, to) - mobility(b0, from) >= 3) add('activates', 5, { piece: ROLE_OF[role] });
  }
  if (role === 'p' && !first.captured && rel(to, side) >= 4 && !endgame && seeSquare(b1, to, opp) <= 0) add('space', 5);
  return out.sort((a, b) => a.tier - b.tier);
}

/** Positional costs of a move that are plain facts: castling given up, the king's pawn cover moved. */
export function flawsOf(fen: string, uci: string, chess960 = false): Flaw[] {
  const steps = playLine(fen, [uci], chess960, 1);
  if (!steps.length) return [];
  const s = steps[0];
  const side = s.color;
  const b0 = boardOf(s.fenBefore);
  const from = sqIdx(uci.slice(0, 2)), to = sqIdx(uci.slice(2, 4));
  const role = lower(b0[from]);
  const castle = (role === 'k' && Math.abs(fileOf(to) - fileOf(from)) > 1) || own(b0[to], side);
  const out: Flaw[] = [];
  const rights = (f: string) => [...(f.split(' ')[2] ?? '-')].filter((ch) => ch !== '-' && (side === 'white' ? ch === ch.toUpperCase() : ch === ch.toLowerCase()));
  const had = rights(s.fenBefore), has = rights(s.fen);
  if (!castle && had.length && has.length < had.length) {
    if (!has.length) out.push({ key: 'givesUpCastling', slots: {} });
    else {
      const lost = had.find((c) => !has.includes(c))!.toLowerCase();
      const k = kingOf(b0, side);
      const kside = lost === 'k' || (lost !== 'q' && 'abcdefgh'.indexOf(lost) > fileOf(k));
      out.push({ key: 'givesUpCastlingSide', slots: { wing: kside ? 'kingside' : 'queenside' } });
    }
  }
  if (role === 'p' && !isEndgame(b0)) {
    const k = kingOf(b0, side);
    const back = side === 'white' ? 0 : 7;
    const kf = fileOf(k), ff = fileOf(from);
    const castled = k >= 0 && rankOf(k) === back && (kf >= 6 || kf <= 2);
    const near = kf >= 6 ? ff >= 5 : ff <= 2;
    if (castled && near && rel(from, side) <= 2 && Math.abs(ff - kf) <= 1) out.push({ key: 'weakensKing', slots: {} });
  }
  return out;
}
