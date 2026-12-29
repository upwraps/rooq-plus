import { FenError, type Color, type Move, type Piece, type Role } from './types';
import {
  BISHOP, BLACK_BIT, DIAG_RAYS, FILES, KING, KING_STEPS, KNIGHT, KNIGHT_JUMPS, LETTERS, ORTHO_RAYS,
  PAWN, PAWN_HITS, QUEEN, ROOK, codeColor, codeRole, fileOf, idxColor, parseSq, rankOf, roleCode, sqName,
} from './util';

/* Internal move: from | to << 6 | promo << 12 | flag << 15 */
export const F_NORMAL = 0, F_DOUBLE = 1, F_EP = 2, F_CASTLE = 3;
export const mFrom = (m: number) => m & 63;
export const mTo = (m: number) => (m >> 6) & 63;
export const mPromo = (m: number) => (m >> 12) & 7;
export const mFlag = (m: number) => (m >> 15) & 3;
/** ALIGNED[a * 64 + b] = 1 when a and b share a rank, file or diagonal. */
const ALIGNED = new Uint8Array(64 * 64);
for (let a = 0; a < 64; a++) for (let b = 0; b < 64; b++) {
  const df = (b & 7) - (a & 7), dr = (b >> 3) - (a >> 3);
  if (a !== b && (df === 0 || dr === 0 || Math.abs(df) === Math.abs(dr))) ALIGNED[a * 64 + b] = 1;
}
const enc = (from: number, to: number, promo = 0, flag = 0) => from | (to << 6) | (promo << 12) | (flag << 15);

export const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const UNDO_W = 10; // move, captured, capSq, c0..c3, ep, halfmove, fullmove

/**
 * Mutable chess position: standard rules and Chess960.
 * castle[] holds rook squares: [white king side, white queen side, black king side, black queen side], -1 = gone.
 */
export class Position {
  board = new Int8Array(64);
  turn = 0; // 0 white, 1 black
  castle = [-1, -1, -1, -1];
  ep = -1;
  halfmove = 0;
  fullmove = 1;
  chess960 = false;
  kings = [-1, -1];
  private undo = new Int32Array(UNDO_W * 64);
  private depth = 0;

  static fromFen(fen: string, chess960 = false): Position {
    const p = new Position();
    p.chess960 = chess960;
    p.load(fen);
    return p;
  }

  static standard(): Position {
    return Position.fromFen(STANDARD_FEN);
  }

  clone(): Position {
    const p = new Position();
    p.board.set(this.board);
    p.turn = this.turn;
    p.castle = this.castle.slice();
    p.ep = this.ep;
    p.halfmove = this.halfmove;
    p.fullmove = this.fullmove;
    p.chess960 = this.chess960;
    p.kings = this.kings.slice();
    return p;
  }

  get toMove(): Color {
    return idxColor(this.turn);
  }

  pieceAt(sq: number | string): Piece | undefined {
    const s = typeof sq === 'string' ? parseSq(sq) : sq;
    const c = s >= 0 ? this.board[s] : 0;
    return c ? { color: codeColor(c), role: codeRole(c) } : undefined;
  }

  // ---------- FEN ----------

  private load(fen: string) {
    const parts = fen.trim().split(/\s+/);
    const [placement, turn = 'w', castling = '-', ep = '-', half = '0', full = '1'] = parts;
    const ranks = placement.split('/');
    if (ranks.length !== 8) throw new FenError('Placement needs 8 ranks');
    this.board.fill(0);
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of ranks[7 - r]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        if (ch === '~') continue;
        const lower = ch.toLowerCase();
        const role = LETTERS.indexOf(lower);
        if (role < 1) throw new FenError(`Unknown piece letter "${ch}"`);
        if (f > 7) throw new FenError(`Rank ${r + 1} has too many squares`);
        this.board[r * 8 + f] = role | (ch === lower ? BLACK_BIT : 0);
        f++;
      }
      if (f !== 8) throw new FenError(`Rank ${r + 1} has ${f} squares, not 8`);
    }
    this.kings = [-1, -1];
    for (let sq = 0; sq < 64; sq++) {
      const c = this.board[sq];
      if ((c & 7) === KING) {
        const i = c & BLACK_BIT ? 1 : 0;
        if (this.kings[i] !== -1) throw new FenError(`${i ? 'Black' : 'White'} has more than one king`);
        this.kings[i] = sq;
      }
    }
    if (this.kings[0] < 0 || this.kings[1] < 0) throw new FenError('Each side needs one king');
    if (turn !== 'w' && turn !== 'b') throw new FenError('Side to move must be w or b');
    this.turn = turn === 'w' ? 0 : 1;
    for (let sq = 0; sq < 64; sq++) {
      const c = this.board[sq];
      if ((c & 7) === PAWN && (rankOf(sq) === 0 || rankOf(sq) === 7)) throw new FenError('Pawn on the first or last rank');
    }

    this.castle = [-1, -1, -1, -1];
    if (castling !== '-') {
      for (const ch of castling) {
        const white = ch === ch.toUpperCase();
        const ci = white ? 0 : 1;
        const back = white ? 0 : 7;
        const k = this.kings[ci];
        if (rankOf(k) !== back) continue;
        const rookCode = ROOK | (white ? 0 : BLACK_BIT);
        const lc = ch.toLowerCase();
        let rsq = -1;
        if (lc === 'k' || lc === 'q') {
          // outermost rook on that side (X-FEN)
          const files = lc === 'k' ? [7, 6, 5, 4, 3, 2, 1] : [0, 1, 2, 3, 4, 5, 6];
          for (const f of files) {
            const s = back * 8 + f;
            if ((lc === 'k' && f <= fileOf(k)) || (lc === 'q' && f >= fileOf(k))) break;
            if (this.board[s] === rookCode) { rsq = s; break; }
          }
        } else if (lc >= 'a' && lc <= 'h') {
          const s = back * 8 + FILES.indexOf(lc);
          if (this.board[s] === rookCode) rsq = s;
        } else throw new FenError(`Bad castling letter "${ch}"`);
        if (rsq < 0) continue;
        const side = fileOf(rsq) > fileOf(k) ? 0 : 1;
        this.castle[ci * 2 + side] = rsq;
        if (lc !== 'k' && lc !== 'q') this.chess960 = true;
      }
    }
    // a non-standard setup with castling rights is Chess960
    for (let ci = 0; ci < 2; ci++) {
      const k = this.kings[ci];
      if ((this.castle[ci * 2] >= 0 || this.castle[ci * 2 + 1] >= 0) && fileOf(k) !== 4) this.chess960 = true;
      if (this.castle[ci * 2] >= 0 && fileOf(this.castle[ci * 2]) !== 7) this.chess960 = true;
      if (this.castle[ci * 2 + 1] >= 0 && fileOf(this.castle[ci * 2 + 1]) !== 0) this.chess960 = true;
    }

    this.ep = -1;
    if (ep !== '-') {
      const s = parseSq(ep);
      if (s < 0) throw new FenError('Bad en passant square');
      // keep it only if a capture is possible in principle
      const dir = this.turn === 0 ? -8 : 8;
      const pawnSq = s + dir;
      const want = PAWN | (this.turn === 0 ? BLACK_BIT : 0);
      const mine = PAWN | (this.turn === 0 ? 0 : BLACK_BIT);
      if (rankOf(s) === (this.turn === 0 ? 5 : 2) && this.board[pawnSq] === want && this.board[s] === 0) {
        if (this.hasEpCapturer(s, mine)) this.ep = s;
      }
    }
    this.halfmove = Math.max(0, parseInt(half, 10) || 0);
    this.fullmove = Math.max(1, parseInt(full, 10) || 1);

    if (this.isAttacked(this.kings[this.turn ^ 1], this.turn)) throw new FenError('The side not to move is in check');
  }

  private hasEpCapturer(target: number, mine: number): boolean {
    const r = this.turn === 0 ? -8 : 8;
    const f = fileOf(target);
    return (f > 0 && this.board[target + r - 1] === mine) || (f < 7 && this.board[target + r + 1] === mine);
  }

  fen(): string {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const c = this.board[r * 8 + f];
        if (!c) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        const l = LETTERS[c & 7];
        s += c & BLACK_BIT ? l : l.toUpperCase();
      }
      if (empty) s += empty;
      if (r) s += '/';
    }
    return `${s} ${this.turn ? 'b' : 'w'} ${this.castlingField()} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.halfmove} ${this.fullmove}`;
  }

  private castlingField(): string {
    let out = '';
    for (let ci = 0; ci < 2; ci++) {
      for (let side = 0; side < 2; side++) {
        const rsq = this.castle[ci * 2 + side];
        if (rsq < 0) continue;
        let letter = side === 0 ? 'k' : 'q';
        if (this.chess960) {
          // X-FEN: use the file letter unless the rook is the outermost one on that side
          const back = ci * 7;
          const rookCode = ROOK | (ci ? BLACK_BIT : 0);
          const start = side === 0 ? 7 : 0, step = side === 0 ? -1 : 1;
          let outer = -1;
          for (let f = start; f !== fileOf(this.kings[ci]); f += step) {
            if (this.board[back * 8 + f] === rookCode) { outer = back * 8 + f; break; }
          }
          if (outer !== rsq) letter = FILES[fileOf(rsq)];
        }
        out += ci === 0 ? letter.toUpperCase() : letter;
      }
    }
    return out || '-';
  }

  // ---------- attacks ----------

  /** Is sq attacked by colour index by? */
  isAttacked(sq: number, by: number): boolean {
    const b = this.board;
    const bit = by ? BLACK_BIT : 0;
    const ph = PAWN_HITS[by ^ 1][sq], pc = PAWN | bit;
    for (let i = 0; i < ph.length; i++) if (b[ph[i]] === pc) return true;
    const kj = KNIGHT_JUMPS[sq], nc = KNIGHT | bit;
    for (let i = 0; i < kj.length; i++) if (b[kj[i]] === nc) return true;
    const ks = KING_STEPS[sq], kc = KING | bit;
    for (let i = 0; i < ks.length; i++) if (b[ks[i]] === kc) return true;
    const rc = ROOK | bit, qc = QUEEN | bit, bc = BISHOP | bit;
    const orth = ORTHO_RAYS[sq];
    for (let d = 0; d < 4; d++) {
      const ray = orth[d];
      for (let i = 0; i < ray.length; i++) {
        const c = b[ray[i]];
        if (!c) continue;
        if (c === rc || c === qc) return true;
        break;
      }
    }
    const diag = DIAG_RAYS[sq];
    for (let d = 0; d < 4; d++) {
      const ray = diag[d];
      for (let i = 0; i < ray.length; i++) {
        const c = b[ray[i]];
        if (!c) continue;
        if (c === bc || c === qc) return true;
        break;
      }
    }
    return false;
  }

  inCheck(): boolean {
    return this.isAttacked(this.kings[this.turn], this.turn ^ 1);
  }

  /** Squares of the pieces giving check. */
  checkers(): number[] {
    const out: number[] = [];
    const k = this.kings[this.turn];
    const them = this.turn ^ 1;
    for (let sq = 0; sq < 64; sq++) {
      const c = this.board[sq];
      if (!c || (c & BLACK_BIT ? 1 : 0) !== them) continue;
      const saved = this.board[sq];
      // cheap test: remove all other attackers? Simpler: check this piece's own attack set.
      if (this.pieceAttacks(sq, saved, k)) out.push(sq);
    }
    return out;
  }

  private pieceAttacks(from: number, code: number, target: number): boolean {
    const role = code & 7;
    const ci = code & BLACK_BIT ? 1 : 0;
    if (role === PAWN) return PAWN_HITS[ci][from].includes(target);
    if (role === KNIGHT) return KNIGHT_JUMPS[from].includes(target);
    if (role === KING) return KING_STEPS[from].includes(target);
    const rays = [] as number[][];
    if (role === ROOK || role === QUEEN) rays.push(...ORTHO_RAYS[from]);
    if (role === BISHOP || role === QUEEN) rays.push(...DIAG_RAYS[from]);
    for (const ray of rays) {
      for (const s of ray) {
        if (s === target) return true;
        if (this.board[s]) break;
      }
    }
    return false;
  }

  // ---------- generation ----------

  /** Pseudo-legal moves into out. */
  private pseudo(out: number[]) {
    const b = this.board;
    const us = this.turn;
    const bit = us ? BLACK_BIT : 0;
    const fwd = us ? -8 : 8;
    const startRank = us ? 6 : 1;
    const lastRank = us ? 0 : 7;
    for (let sq = 0; sq < 64; sq++) {
      const c = b[sq];
      if (!c || (c & BLACK_BIT) !== bit) continue;
      const role = c & 7;
      if (role === PAWN) {
        const one = sq + fwd;
        if (!b[one]) {
          if (rankOf(one) === lastRank) for (let p = KNIGHT; p <= QUEEN; p++) out.push(enc(sq, one, p));
          else {
            out.push(enc(sq, one));
            if (rankOf(sq) === startRank && !b[one + fwd]) out.push(enc(sq, one + fwd, 0, F_DOUBLE));
          }
        }
        for (const t of PAWN_HITS[us][sq]) {
          const tc = b[t];
          if (tc && (tc & BLACK_BIT) !== bit) {
            if (rankOf(t) === lastRank) for (let p = KNIGHT; p <= QUEEN; p++) out.push(enc(sq, t, p));
            else out.push(enc(sq, t));
          } else if (t === this.ep) out.push(enc(sq, t, 0, F_EP));
        }
      } else if (role === KNIGHT || role === KING) {
        for (const t of role === KNIGHT ? KNIGHT_JUMPS[sq] : KING_STEPS[sq]) {
          const tc = b[t];
          if (!tc || (tc & BLACK_BIT) !== bit) out.push(enc(sq, t));
        }
      } else {
        if (role !== BISHOP) this.slide(sq, ORTHO_RAYS[sq], bit, out);
        if (role !== ROOK) this.slide(sq, DIAG_RAYS[sq], bit, out);
      }
    }
    this.castles(out);
  }

  private slide(sq: number, rays: number[][], bit: number, out: number[]) {
    const b = this.board;
    for (const ray of rays) {
      for (const t of ray) {
        const tc = b[t];
        if (!tc) { out.push(enc(sq, t)); continue; }
        if ((tc & BLACK_BIT) !== bit) out.push(enc(sq, t));
        break;
      }
    }
  }

  private castles(out: number[]) {
    const us = this.turn;
    const k = this.kings[us];
    if (this.castle[us * 2] < 0 && this.castle[us * 2 + 1] < 0) return;
    if (this.isAttacked(k, us ^ 1)) return;
    const back = us * 7;
    for (let side = 0; side < 2; side++) {
      const rsq = this.castle[us * 2 + side];
      if (rsq < 0) continue;
      const kt = back * 8 + (side === 0 ? 6 : 2);
      const rt = back * 8 + (side === 0 ? 5 : 3);
      if (!this.pathClear(k, kt, rsq) || !this.pathClear(rsq, rt, k)) continue;
      let safe = true;
      const step = kt > k ? 1 : -1;
      for (let s = k; s !== kt; ) {
        s += step;
        if (this.isAttacked(s, us ^ 1)) { safe = false; break; }
      }
      if (safe) out.push(enc(k, rsq, 0, F_CASTLE));
    }
  }

  /** Every square from a to b inclusive is empty or is a or the ignore square. */
  private pathClear(a: number, b: number, ignore: number): boolean {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    for (let s = lo; s <= hi; s++) {
      if (s === a || s === ignore) continue;
      if (this.board[s]) return false;
    }
    return true;
  }

  /** Legal moves, internal encoding. */
  legalCodes(): number[] {
    const ps: number[] = [];
    this.pseudo(ps);
    const out: number[] = [];
    const us = this.turn;
    const k = this.kings[us];
    const checked = this.isAttacked(k, us ^ 1);
    for (let i = 0; i < ps.length; i++) {
      const m = ps[i];
      const from = m & 63;
      // a piece off every line through the king cannot expose it (unless in check, or en passant)
      if (!checked && from !== k && mFlag(m) !== F_EP && !ALIGNED[from * 64 + k]) { out.push(m); continue; }
      this.make(m);
      if (!this.isAttacked(this.kings[us], us ^ 1)) out.push(m);
      this.unmake();
    }
    return out;
  }

  // ---------- make / unmake ----------

  make(m: number) {
    const b = this.board;
    const us = this.turn;
    const from = mFrom(m), to = mTo(m), promo = mPromo(m), flag = mFlag(m);
    const piece = b[from];
    if ((this.depth + 1) * UNDO_W > this.undo.length) {
      const bigger = new Int32Array(this.undo.length * 2);
      bigger.set(this.undo);
      this.undo = bigger;
    }
    const u = this.undo;
    const o = this.depth * UNDO_W;
    const cs = this.castle;
    u[o] = m; u[o + 1] = 0; u[o + 2] = -1;
    u[o + 3] = cs[0]; u[o + 4] = cs[1]; u[o + 5] = cs[2]; u[o + 6] = cs[3];
    u[o + 7] = this.ep; u[o + 8] = this.halfmove; u[o + 9] = this.fullmove;
    this.ep = -1;
    if (flag === F_CASTLE) {
      const side = to > from ? 0 : 1;
      const back = us * 7;
      const kt = back * 8 + (side === 0 ? 6 : 2);
      const rt = back * 8 + (side === 0 ? 5 : 3);
      const rook = b[to];
      b[from] = 0; b[to] = 0;
      b[kt] = piece; b[rt] = rook;
      this.kings[us] = kt;
      this.castle[us * 2] = this.castle[us * 2 + 1] = -1;
      this.halfmove++;
    } else {
      let capSq = to;
      if (flag === F_EP) capSq = to + (us ? 8 : -8);
      const captured = b[capSq];
      u[o + 1] = captured; u[o + 2] = capSq;
      b[capSq] = 0;
      b[to] = promo ? promo | (piece & BLACK_BIT) : piece;
      b[from] = 0;
      const role = piece & 7;
      if (role === KING) {
        this.kings[us] = to;
        this.castle[us * 2] = this.castle[us * 2 + 1] = -1;
      }
      for (let i = 0; i < 4; i++) if (this.castle[i] === from || this.castle[i] === to) this.castle[i] = -1;
      if (flag === F_DOUBLE) {
        const target = from + (us ? -8 : 8);
        const theirPawn = PAWN | (us ? 0 : BLACK_BIT);
        const f = fileOf(to);
        if ((f > 0 && b[to - 1] === theirPawn) || (f < 7 && b[to + 1] === theirPawn)) this.ep = target;
      }
      this.halfmove = role === PAWN || captured ? 0 : this.halfmove + 1;
    }
    if (us === 1) this.fullmove++;
    this.turn ^= 1;
    this.depth++;
  }

  unmake() {
    if (!this.depth) return;
    this.depth--;
    const u = this.undo;
    const o = this.depth * UNDO_W;
    const b = this.board;
    this.turn ^= 1;
    const us = this.turn;
    const m = u[o];
    const from = mFrom(m), to = mTo(m), promo = mPromo(m), flag = mFlag(m);
    if (flag === F_CASTLE) {
      const side = to > from ? 0 : 1;
      const back = us * 7;
      const kt = back * 8 + (side === 0 ? 6 : 2);
      const rt = back * 8 + (side === 0 ? 5 : 3);
      const king = b[kt], rook = b[rt];
      b[kt] = 0; b[rt] = 0;
      b[from] = king; b[to] = rook;
      this.kings[us] = from;
    } else {
      const moved = b[to];
      b[from] = promo ? PAWN | (moved & BLACK_BIT) : moved;
      b[to] = 0;
      if (u[o + 2] >= 0) b[u[o + 2]] = u[o + 1];
      if ((moved & 7) === KING) this.kings[us] = from;
    }
    const cs = this.castle;
    cs[0] = u[o + 3]; cs[1] = u[o + 4]; cs[2] = u[o + 5]; cs[3] = u[o + 6];
    this.ep = u[o + 7];
    this.halfmove = u[o + 8];
    this.fullmove = u[o + 9];
  }

  perft(depth: number): number {
    if (depth === 0) return 1;
    const moves = this.legalCodes();
    if (depth === 1) return moves.length;
    let n = 0;
    for (const m of moves) {
      this.make(m);
      n += this.perft(depth - 1);
      this.unmake();
    }
    return n;
  }

  /** Forget undo history (after a move becomes permanent). */
  commit() {
    this.depth = 0;
  }

  // ---------- friendly API ----------

  toMoveObj(m: number): Move {
    const flag = mFlag(m);
    const mv: Move = { from: sqName(mFrom(m)), to: sqName(mTo(m)) };
    if (mPromo(m)) mv.promotion = codeRole(mPromo(m));
    if (flag === F_CASTLE) mv.castle = mTo(m) > mFrom(m) ? 'king' : 'queen';
    return mv;
  }

  legalMoves(): Move[] {
    return this.legalCodes().map((m) => this.toMoveObj(m));
  }

  /** Find the internal code for a friendly move. Accepts king-two-squares or king-onto-rook for castling. */
  findCode(mv: Move): number | undefined {
    const from = parseSq(mv.from), to = parseSq(mv.to);
    const promo = mv.promotion ? roleCode(mv.promotion) : 0;
    const legal = this.legalCodes();
    let hit = legal.find((m) => mFrom(m) === from && mTo(m) === to && mPromo(m) === promo && mFlag(m) !== F_CASTLE);
    if (hit !== undefined) return hit;
    // castling: king onto rook, or king to its castled square
    hit = legal.find((m) => {
      if (mFlag(m) !== F_CASTLE || mFrom(m) !== from) return false;
      if (mTo(m) === to) return true;
      const kt = rankOf(from) * 8 + (mTo(m) > from ? 6 : 2);
      return kt === to;
    });
    return hit;
  }

  /** Play a friendly move; throws when illegal. Returns the internal code. */
  play(mv: Move): number {
    const code = this.findCode(mv);
    if (code === undefined) throw new Error(`Illegal move ${mv.from}${mv.to}`);
    this.make(code);
    this.commit();
    return code;
  }

  /** UCI for an internal move. Standard chess writes castling as king two squares; Chess960 as king onto rook. */
  uci(m: number): string {
    let to = mTo(m);
    if (mFlag(m) === F_CASTLE && !this.chess960) to = rankOf(mFrom(m)) * 8 + (to > mFrom(m) ? 6 : 2);
    return sqName(mFrom(m)) + sqName(to) + (mPromo(m) ? LETTERS[mPromo(m)] : '');
  }

  /** Legal destinations per origin square, for a board widget. Castling offers both the rook square and the king's square. */
  dests(): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const m of this.legalCodes()) {
      const from = sqName(mFrom(m));
      const list = out.get(from) ?? [];
      const add = (s: string) => { if (!list.includes(s)) list.push(s); };
      if (mFlag(m) === F_CASTLE) {
        const kt = rankOf(mFrom(m)) * 8 + (mTo(m) > mFrom(m) ? 6 : 2);
        add(sqName(mTo(m)));
        if (kt !== mFrom(m)) add(sqName(kt));
      } else add(sqName(mTo(m)));
      out.set(from, list);
    }
    return out;
  }

  isCheckmate(): boolean {
    return this.inCheck() && this.legalCodes().length === 0;
  }

  isStalemate(): boolean {
    return !this.inCheck() && this.legalCodes().length === 0;
  }

  isInsufficientMaterial(): boolean {
    const minors: { sq: number; role: number; ci: number }[] = [];
    for (let sq = 0; sq < 64; sq++) {
      const c = this.board[sq];
      if (!c) continue;
      const role = c & 7;
      if (role === KING) continue;
      if (role === PAWN || role === ROOK || role === QUEEN) return false;
      minors.push({ sq, role, ci: c & BLACK_BIT ? 1 : 0 });
    }
    if (minors.length <= 1) return true;
    // only bishops, all on one colour of square
    if (minors.every((m) => m.role === BISHOP)) {
      const shade = (s: number) => (fileOf(s) + rankOf(s)) & 1;
      return minors.every((m) => shade(m.sq) === shade(minors[0].sq));
    }
    return false;
  }

  /** Placement + side + castling + ep: the part that matters for repetition. */
  repetitionKey(): string {
    return this.fen().split(' ').slice(0, 4).join(' ');
  }
}
