/**
 * Edit mode of the analysis board: the board itself becomes editable (no separate window). The analysis page shows
 * the spare pieces flush above and below the board and the editor's controls in the right panel while it is on.
 * Also the check step after reading a board from a picture: unsure squares are marked, the side to move is asked.
 */
import { STANDARD_FEN } from '@rooq/rules';
import { positionProblem } from './legalpos';

export type Code = string; // 'wK' ... 'bP' or ''
export const CODES = ['K', 'Q', 'R', 'B', 'N', 'P'] as const;

export function parse(f: string): Code[] {
  const out: Code[] = Array(64).fill('');
  f.split(' ')[0].split('/').forEach((row, k) => {
    let file = 0;
    const rank = 7 - k;
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      if (file < 8 && rank >= 0) out[rank * 8 + file] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
      file++;
    }
  });
  return out;
}
export function placementOf(b: Code[]): string {
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let s = '', run = 0;
    for (let file = 0; file < 8; file++) {
      const p = b[rank * 8 + file];
      if (!p) { run++; continue; }
      if (run) { s += run; run = 0; }
      s += p[0] === 'w' ? p[1] : p[1].toLowerCase();
    }
    if (run) s += run;
    rows.push(s);
  }
  return rows.join('/');
}

class Editor {
  on = $state(false);
  board = $state<Code[]>([]);
  turn = $state<'w' | 'b' | ''>('w');
  castle = $state({ K: false, Q: false, k: false, q: false });
  orient = $state<'white' | 'black'>('white');
  /**
   * The armed tool, as on lichess: a piece (clicks and drags paint it on every square passed), '' the eraser (the
   * same, taking pieces off), or null: nothing armed, a drag moves a piece. Right-click or Esc disarms.
   */
  tool = $state<Code | null>(null);
  /** a paint stroke in progress (pointer held after pressing with a tool armed) */
  painting = $state(false);
  error = $state('');
  /** squares to check after reading a picture (0 = a1) */
  check = $state(new Set<number>());
  note = $state('');
  askTurn = $state(false);
  /** a piece being dragged: from a square, or from the spare pieces (from null); x, y on the screen */
  drag = $state<{ code: Code; from: number | null; x: number; y: number; moved: boolean } | null>(null);
  private counters = '0 1';
  /** where to go when done: returns an error, or '' */
  private onopen: (fen: string) => string | undefined = () => undefined;

  start(fen: string, o: { onopen: (fen: string) => string | undefined; unsure?: number[]; askTurn?: boolean; note?: string; flipped?: boolean }) {
    const parts = fen.split(' ');
    this.board = parse(fen);
    this.askTurn = !!o.askTurn;
    this.turn = o.askTurn ? '' : parts[1] === 'b' ? 'b' : 'w';
    this.castle = { K: (parts[2] ?? '').includes('K'), Q: (parts[2] ?? '').includes('Q'), k: (parts[2] ?? '').includes('k'), q: (parts[2] ?? '').includes('q') };
    this.orient = o.flipped ? 'black' : 'white';
    this.check = new Set(o.unsure ?? []);
    this.note = o.note ?? '';
    this.error = '';
    this.tool = null;
    this.painting = false;
    this.drag = null;
    this.counters = (parts[4] ?? '0') + ' ' + (parts[5] ?? '1');
    this.onopen = o.onopen;
    this.on = true;
  }

  /** castling only where king and rook stand at home */
  get can() {
    const b = this.board;
    return { K: b[4] === 'wK' && b[7] === 'wR', Q: b[4] === 'wK' && b[0] === 'wR', k: b[60] === 'bK' && b[63] === 'bR', q: b[60] === 'bK' && b[56] === 'bR' };
  }
  get fen() {
    const can = this.can;
    const rights = (['K', 'Q', 'k', 'q'] as const).filter((r) => this.castle[r] && can[r]).join('') || '-';
    return placementOf(this.board) + ' ' + (this.turn || 'w') + ' ' + rights + ' - ' + this.counters;
  }

  set(sq: number, code: Code) {
    if (this.board[sq] === code) return;
    const b = this.board.slice();
    // one king a side: placing a king takes that side's other king off
    if (code === 'wK' || code === 'bK') for (let i = 0; i < 64; i++) if (b[i] === code) b[i] = '';
    b[sq] = code;
    this.board = b;
    if (this.check.has(sq)) { const c = new Set(this.check); c.delete(sq); this.check = c; }
    this.error = '';
  }
  /** a click on a square with a tool armed: place the piece, or take it off if it is already there (or the eraser) */
  click(sq: number) { if (this.tool === null) return; this.set(sq, !this.tool || this.board[sq] === this.tool ? '' : this.tool); }
  /** a square passed while painting: the armed piece (or nothing, with the eraser) goes there */
  paint(sq: number) { if (this.tool !== null) this.set(sq, this.tool); }
  /** arm a spare piece or the eraser; the same again disarms */
  arm(code: Code) { this.tool = this.tool === code ? null : code; }
  disarm() { this.tool = null; this.painting = false; }
  move(from: number, to: number) { if (from === to) return; const c = this.board[from]; const b = this.board.slice(); b[from] = ''; b[to] = c; this.board = b; this.error = ''; }
  /** what stops the position being analysed or played ('' = nothing): checked live, so Done can say why it waits */
  get problem(): string {
    const p = positionProblem(placementOf(this.board) + ' ' + (this.turn || 'w') + ' - - 0 1');
    if (p) return p;
    return this.turn ? '' : 'Pick the side to move.';
  }
  startPosition() { this.board = parse(STANDARD_FEN); this.castle = { K: true, Q: true, k: true, q: true }; this.check = new Set(); this.error = ''; }
  clear() { this.board = Array(64).fill(''); this.check = new Set(); this.error = ''; }

  validate(): string {
    return this.problem || positionProblem(this.fen);
  }
  /** Done: analyse the edited position */
  done() {
    this.error = this.validate();
    if (this.error) return;
    const err = this.onopen(this.fen);
    if (err) { this.error = err; return; }
    this.on = false;
  }
  cancel() { this.on = false; this.drag = null; this.painting = false; }
}

export const editor = new Editor();
