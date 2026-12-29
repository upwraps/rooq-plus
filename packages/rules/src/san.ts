import { MoveError, type Move } from './types';
import { F_CASTLE, F_EP, Position, mFlag, mFrom, mPromo, mTo } from './position';
import { LETTERS, PAWN, codeRole, fileOf, parseSq, rankOf, sqName } from './util';

const UPPER = ' PNBRQK';

/** SAN for an internal legal move code (position before the move). */
export function sanOf(pos: Position, m: number, legal = pos.legalCodes()): string {
  const from = mFrom(m), to = mTo(m), flag = mFlag(m);
  let san: string;
  if (flag === F_CASTLE) san = to > from ? 'O-O' : 'O-O-O';
  else {
    const code = pos.board[from];
    const role = code & 7;
    const capture = flag === F_EP || pos.board[to] !== 0;
    if (role === PAWN) {
      san = (capture ? 'abcdefgh'[fileOf(from)] + 'x' : '') + sqName(to);
      if (mPromo(m)) san += '=' + UPPER[mPromo(m)];
    } else {
      san = UPPER[role];
      const rivals = legal.filter(
        (o) => o !== m && mTo(o) === to && mFrom(o) !== from && mFlag(o) !== F_CASTLE && (pos.board[mFrom(o)] & 7) === role,
      );
      if (rivals.length) {
        const sameFile = rivals.some((o) => fileOf(mFrom(o)) === fileOf(from));
        const sameRank = rivals.some((o) => rankOf(mFrom(o)) === rankOf(from));
        if (!sameFile) san += 'abcdefgh'[fileOf(from)];
        else if (!sameRank) san += rankOf(from) + 1;
        else san += sqName(from);
      }
      if (capture) san += 'x';
      san += sqName(to);
    }
  }
  pos.make(m);
  if (pos.inCheck()) san += pos.legalCodes().length ? '+' : '#';
  pos.unmake();
  return san;
}

const SAN_RE = /^([NBRQK])?([a-h])?([1-8])?[x:]?([a-h][1-8])(?:=?([NBRQKnbrqk]))?$/;

/** Parse SAN (lenient) or UCI into an internal code. Throws MoveError. */
export function parseSanCode(pos: Position, input: string): number {
  const legal = pos.legalCodes();
  let s = input.trim().replace(/[+#!?]+$/g, '').replace(/\s*e\.?p\.?$/i, '').replace(/[+#]/g, '');
  s = s.replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O').replace(/^o-o-o$/i, 'O-O-O').replace(/^o-o$/i, 'O-O');
  if (s === 'O-O' || s === 'O-O-O') {
    const hit = legal.find((m) => mFlag(m) === F_CASTLE && (s === 'O-O' ? mTo(m) > mFrom(m) : mTo(m) < mFrom(m)));
    if (hit === undefined) throw new MoveError(`Illegal move ${input}`);
    return hit;
  }
  // UCI
  const uci = /^([a-h][1-8])([a-h][1-8])([nbrq])?$/.exec(s);
  if (uci) {
    const code = pos.findCode({ from: uci[1], to: uci[2], promotion: uci[3] ? codeRole(LETTERS.indexOf(uci[3])) : undefined });
    if (code !== undefined) return code;
  }
  const mt = SAN_RE.exec(s);
  if (!mt) throw new MoveError(`Cannot read move "${input}"`);
  const [, pieceL, fileL, rankL, dest, promoL] = mt;
  const role = pieceL ? ' PNBRQK'.indexOf(pieceL) : PAWN;
  const to = parseSq(dest);
  const promo = promoL ? ' pnbrqk'.indexOf(promoL.toLowerCase()) : 0;
  const hits = legal.filter((m) => {
    if (mFlag(m) === F_CASTLE || mTo(m) !== to) return false;
    const from = mFrom(m);
    if ((pos.board[from] & 7) !== role) return false;
    if (fileL && fileOf(from) !== fileL.charCodeAt(0) - 97) return false;
    if (rankL && rankOf(from) !== +rankL - 1) return false;
    if (role === PAWN && !fileL && fileOf(from) !== fileOf(to)) return false;
    return mPromo(m) === promo;
  });
  if (hits.length === 1) return hits[0];
  // "bc6"-style ambiguity: lowercase b as bishop when no pawn move fits
  if (!hits.length && !pieceL && fileL === 'b' && !rankL) {
    try { return parseSanCode(pos, 'B' + s.slice(1)); } catch { /* fall through */ }
  }
  if (!hits.length && promo === 0 && role === PAWN) {
    const promos = legal.filter((m) => mTo(m) === to && mPromo(m) && (pos.board[mFrom(m)] & 7) === PAWN && (!fileL || fileOf(mFrom(m)) === fileL.charCodeAt(0) - 97));
    if (promos.length) throw new MoveError(`${input} needs a promotion piece`);
  }
  if (hits.length > 1) throw new MoveError(`Ambiguous move ${input}`);
  throw new MoveError(`Illegal move ${input}`);
}

export function san(pos: Position, mv: Move): string {
  const code = pos.findCode(mv);
  if (code === undefined) throw new MoveError(`Illegal move ${mv.from}${mv.to}`);
  return sanOf(pos, code);
}

export function parseSan(pos: Position, input: string): Move {
  return pos.toMoveObj(parseSanCode(pos, input));
}
