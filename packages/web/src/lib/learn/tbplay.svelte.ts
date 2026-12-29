/**
 * Play an endgame out against the lichess tablebase (Syzygy, up to 7 pieces): the other side always plays its best
 * defence. Win tasks fail the moment a move lets the win go; draw tasks fail the moment a move loses. Either way the
 * move can be taken back and tried again.
 */
import { Position, sanOf } from '@rooq/rules';
import { playSound, soundForSan } from '../sound';
import type { PlayStep } from './types';

export interface TbMove { uci: string; san: string; category: string; dtz: number | null; dtm: number | null; checkmate: boolean; stalemate: boolean }
export interface TbAnswer { category: string; dtz: number | null; dtm: number | null; checkmate: boolean; stalemate: boolean; moves: TbMove[] }

const memo = new Map<string, Promise<TbAnswer>>();
export function tablebase(fen: string): Promise<TbAnswer> {
  const key = fen.split(' ').slice(0, 4).join(' ');
  let p = memo.get(key);
  if (!p) {
    p = fetch('https://tablebase.lichess.ovh/standard?fen=' + encodeURIComponent(fen)).then((r) => { if (!r.ok) throw new Error('tablebase ' + r.status); return r.json() as Promise<TbAnswer>; });
    p.catch(() => memo.delete(key));
    memo.set(key, p);
  }
  return p;
}

export type TbPhase = 'loading' | 'yours' | 'theirs' | 'passed' | 'failed' | 'error';

export class TbGame {
  step: PlayStep;
  fen = $state('');
  lastMove = $state<string | undefined>(undefined);
  phase = $state<TbPhase>('loading');
  /** your moves so far */
  moves = $state(0);
  sans = $state<string[]>([]);
  /** the position after each move, for the move list */
  fens = $state<string[]>([]);
  /** each move in UCI, with fens, so an earlier position shows its last move */
  ucis = $state<string[]>([]);
  /** why it ended, or what went wrong */
  note = $state('');
  /** the tablebase's best move in the position you are to move in (hints, and what to play instead) */
  best = $state<TbMove | null>(null);
  hint = $state(0);
  hintUsed = false;
  misses = 0;
  /** the start position's verdict, shown once the task ends */
  start = $state<TbAnswer | null>(null);
  private history: { fen: string; lastMove?: string; moves: number; sans: string[]; fens: string[]; ucis: string[]; best: TbMove | null }[] = [];
  private alive = true;
  me: 'white' | 'black';

  constructor(step: PlayStep) {
    this.step = step;
    this.fen = step.fen;
    this.me = step.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    void this.load();
  }
  stop() { this.alive = false; }

  private async load() {
    this.phase = 'loading';
    try {
      const t = await tablebase(this.fen);
      if (!this.alive) return;
      if (this.fen === this.step.fen) this.start = t;
      this.best = t.moves[0] ?? null;
      this.phase = 'yours';
    } catch {
      if (this.alive) { this.phase = 'error'; this.note = 'The endgame server did not answer. Check the connection and try again.'; }
    }
  }
  retryLoad() { if (this.phase === 'error') void this.load(); }

  private apply(uci: string): string {
    const pos = Position.fromFen(this.fen);
    const code = pos.legalCodes().find((c) => pos.uci(c) === uci);
    if (code === undefined) return '';
    const san = sanOf(pos, code);
    pos.make(code); pos.commit();
    this.fen = pos.fen();
    this.lastMove = uci;
    this.sans = [...this.sans, san];
    this.fens = [...this.fens, this.fen];
    this.ucis = [...this.ucis, uci];
    playSound(soundForSan(san));
    return san;
  }

  get goalText(): string {
    const g = this.step.goal;
    return g === 'draw' ? 'Hold the draw' : g === 'mate' ? 'Mate' : g === 'promote' ? 'Make a queen' : 'Win the pawn';
  }

  move(uci: string): boolean {
    if (this.phase !== 'yours') return false;
    const pos = Position.fromFen(this.fen);
    if (!pos.legalCodes().some((c) => pos.uci(c) === uci)) return false;
    this.history.push({ fen: this.fen, lastMove: this.lastMove, moves: this.moves, sans: this.sans, fens: this.fens, ucis: this.ucis, best: this.best });
    const before = this.best;
    const piecesBefore = this.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
    this.apply(uci);
    this.moves += 1;
    this.hint = 0;
    void this.answer(uci, before, piecesBefore);
    return true;
  }

  private async answer(uci: string, before: TbMove | null, piecesBefore: number) {
    this.phase = 'theirs';
    const fen = this.fen;
    const g = this.step.goal;
    let t: TbAnswer;
    try { t = await tablebase(fen); } catch { if (this.alive) { this.phase = 'error'; this.note = 'The endgame server did not answer. Check the connection and try again.'; } return; }
    const why = () => replyText(fen, t.moves[0]);
    if (!this.alive || this.fen !== fen) return;
    const pos = Position.fromFen(fen);
    const pieces = fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
    // t.category is from the other side's point of view: "loss" means you are winning
    if (g === 'draw') {
      if (t.category === 'win' || t.category === 'maybe-win') return this.fail(why(), before, 'draw');
      if (pos.isStalemate() || pos.isInsufficientMaterial() || t.category === 'draw' && t.moves.length === 0) return this.pass('The draw is safe.');
      if (this.moves >= this.step.limit) return this.pass('Held for ' + this.moves + ' moves.');
    } else {
      const n = this.moves + (this.moves === 1 ? ' move' : ' moves');
      if (pos.isCheckmate()) return this.pass('Mate in ' + n + '.');
      if (t.category !== 'loss') return this.fail(pos.isStalemate() ? 'Stalemate: no legal move and no check, so it is a draw.' : why(), before, 'win');
      if (g === 'promote' && uci.length === 5) return this.pass('Queen made in ' + n + '.');
      if (g === 'win' && pieces < piecesBefore) return this.pass('Pawn won in ' + n + '.');
      if (this.moves >= this.step.limit) return this.fail('All ' + this.step.limit + ' moves used.', null, 'win');
    }
    const reply = t.moves[0];
    if (!reply) return this.pass('The game is over.');
    await new Promise((r) => setTimeout(r, 380));
    if (!this.alive || this.fen !== fen) return;
    this.apply(reply.uci);
    if (g === 'draw' && Position.fromFen(this.fen).isInsufficientMaterial()) return this.pass('Only kings are left: a draw.');
    try {
      const n = await tablebase(this.fen);
      if (!this.alive) return;
      this.best = n.moves[0] ?? null;
    } catch { this.best = null; }
    this.phase = 'yours';
  }

  private fail(note: string, before: TbMove | null, keep: 'win' | 'draw') {
    this.misses++;
    this.note = [note, before ? before.san + ' kept the ' + keep + '.' : ''].filter(Boolean).join(' ');
    this.phase = 'failed';
    playSound('bad');
  }
  private pass(note: string) {
    this.note = note;
    this.phase = 'passed';
    playSound('solved');
  }

  /** back to before the move that went wrong */
  takeBack() {
    const h = this.history.pop();
    if (!h) return;
    this.fen = h.fen; this.lastMove = h.lastMove; this.moves = h.moves; this.sans = h.sans; this.fens = h.fens; this.ucis = h.ucis; this.best = h.best;
    this.note = '';
    this.phase = 'yours';
  }
  restart() {
    this.history = [];
    this.fen = this.step.fen; this.lastMove = undefined; this.moves = 0; this.sans = []; this.fens = []; this.note = ''; this.hint = 0;
    void this.load();
  }
  askHint() { if (this.phase !== 'yours' || !this.best) return; this.hint = Math.min(2, this.hint + 1); this.hintUsed = true; }
  get canTakeBack() { return this.history.length > 0; }
}

const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
/** what the other side's best answer does, in words: "Kxc4 takes the rook." */
function replyText(fen: string, reply: TbMove | undefined): string {
  if (!reply) return '';
  const pos = Position.fromFen(fen);
  const target = pos.pieceAt(reply.uci.slice(2, 4));
  if (target) return reply.san.replace(/[+#]$/, '') + ' takes the ' + target.role + '.';
  if (reply.uci.length === 5) return reply.san.replace(/[+#]$/, '') + ' makes a new ' + (NAME[reply.uci[4]] ?? 'queen') + '.';
  return '';
}
