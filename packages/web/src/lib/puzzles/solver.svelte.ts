/**
 * One puzzle being solved: the position on the board, whose move it is, and what happened. The board component draws
 * it; the pages decide what a result means (rating, streak, clock).
 */
import { EnginePool, STOCKFISH_URL } from '@rooq/engine-host';
import { logEv } from '../log';
import { Position, sanOf, type Color } from '@rooq/rules';
import type { Puzzle } from './data';
import { playSound, soundForSan } from '../sound';
import { codeOf } from './util';

export type Phase = 'idle' | 'setup' | 'yours' | 'checking' | 'reply' | 'solved' | 'wrong' | 'shown';
/** what a wrong move does: show the reply and wait (rated, themes, sets), or report it at once (Storm and the rest) */
export type OnWrong = 'stop' | 'report';

export type MoveKind = 'setup' | 'you' | 'bad' | 'them' | 'shown';

export interface Flash { sq: string; kind: 'good' | 'bad' | 'done' }

let pool: EnginePool | null = null;
/** The other side's best answer to a wrong move, from a short search. */
async function refute(fen: string, signal: AbortSignal): Promise<string | undefined> {
  pool ??= new EnginePool(STOCKFISH_URL, 1, 16);
  try {
    const r = await pool.run({ startFen: fen, moves: [], nodes: 150_000, multipv: 1, fresh: false, signal }, 0);
    return r.lines[0]?.pv[0] ?? r.bestmove;
  } catch { return undefined; }
}

export { codeOf };

export class Solver {
  puzzle = $state.raw<Puzzle | null>(null);
  fen = $state('');
  lastMove = $state<string | undefined>(undefined);
  /** index in puzzle.moves of the next move to play */
  ply = $state(0);
  phase = $state<Phase>('idle');
  color = $state<Color>('white');
  /** wrong moves made on this puzzle */
  misses = $state(0);
  /** 0: none, 1: the piece is ringed, 2: the move is drawn */
  hint = $state(0);
  flash = $state.raw<Flash | null>(null);
  /** the arrow for the other side's answer to a wrong move */
  refutation = $state<string | undefined>(undefined);
  /** the answer to a wrong move, in SAN, once it is played */
  refutationSan = $state('');
  /** SAN of the moves played on the board since the puzzle position, for the side panel */
  sans = $state<string[]>([]);
  /** what each move in sans was: the move that set the puzzle up, yours (right or wrong), the other side's, or the solution played out */
  kinds = $state<MoveKind[]>([]);
  /** the move number and side of the first move in sans (from the puzzle's FEN), so the list shows the game's real numbers */
  firstNo = $state(1);
  firstBlack = $state(false);
  /** the solution's next move, drawn as an arrow while it is played out */
  showArrow = $state<string | undefined>(undefined);
  started = 0;
  /** when the puzzle ended (solved, or the solution shown); 0 while it runs */
  ended = $state(0);
  /** what the first result was (null until there is one) */
  first = $state<boolean | null>(null);
  onWrong: OnWrong = 'stop';
  /** other moves that count on the last move (Learn: every move within tolerance of the best, checked offline) */
  alts: string[] = [];
  /**
   * Asked about a move on the last move that is neither the answer nor in alts (the Mistake Deck: is it within 0.03 of
   * the best?). The move stays on the board while it is checked; undefined (no answer) counts as not the move.
   */
  judge?: (fen: string, uci: string) => Promise<boolean | undefined>;
  /** the move that counted although it was not the answer (SAN), once solved that way */
  alsoGood = $state('');
  /** the same move as alsoGood, in UCI, so the explanation can be about it */
  alsoUci = $state('');
  /** called once, with the first result: solved with no wrong move and no hint, or not */
  onfirst?: (ok: boolean, ms: number) => void;
  onsolved?: () => void;
  onwrongmove?: () => void;
  /** each right move you make */
  onright?: () => void;
  private timers: number[] = [];
  private ctl: AbortController | null = null;
  /** time the other side takes to answer, ms */
  replyMs = 380;

  private later(ms: number, f: () => void) { this.timers.push(window.setTimeout(f, ms)); }
  private clear() { for (const t of this.timers) clearTimeout(t); this.timers = []; this.ctl?.abort(); this.ctl = null; }

  get solution(): string[] { return this.puzzle ? this.puzzle.moves.slice(this.puzzle.start) : []; }

  load(p: Puzzle, o: { onWrong?: OnWrong; instant?: boolean } = {}) {
    logEv('puzzle', { id: p.id, rating: p.rating });
    this.clear();
    this.onWrong = o.onWrong ?? 'stop';
    this.puzzle = p;
    this.fen = p.fen;
    this.lastMove = undefined;
    this.ply = 0;
    this.misses = 0;
    this.hint = 0;
    this.flash = null;
    this.refutation = undefined;
    this.sans = [];
    this.kinds = [];
    this.first = null;
    this.hintUsed = false;
    this.alsoGood = '';
    this.alsoUci = '';
    this.refutationSan = '';
    this.showArrow = undefined;
    this.ended = 0;
    this.started = 0;
    const f = p.fen.split(' ');
    this.firstNo = Math.max(1, +(f[5] ?? 1) || 1);
    this.firstBlack = f[1] === 'b';
    const pos = Position.fromFen(p.fen);
    // you play the side that is not to move in a lichess puzzle (its first move is the other side's)
    this.color = p.start ? (pos.toMove === 'white' ? 'black' : 'white') : pos.toMove;
    if (p.start) {
      this.phase = 'setup';
      this.later(o.instant ? 60 : 420, () => { this.play(p.moves[0], true, 'setup'); this.ply = 1; this.phase = 'yours'; this.started = performance.now(); });
    } else {
      this.phase = 'yours';
      this.started = performance.now();
    }
  }

  stop() { this.clear(); this.phase = 'idle'; if (!this.ended) this.ended = performance.now(); }
  /** ms spent on this puzzle so far (stops when it ends) */
  elapsed(now = performance.now()): number { return this.started ? (this.ended || now) - this.started : 0; }

  /** play a move on the board's position, with its sound */
  private play(uci: string, sound = true, kind: MoveKind = 'them') {
    const pos = Position.fromFen(this.fen);
    const code = codeOf(pos, uci);
    if (code === undefined) return;
    const san = sanOf(pos, code);
    pos.make(code);
    pos.commit();
    this.fen = pos.fen();
    this.lastMove = uci;
    this.sans = [...this.sans, san];
    this.kinds = [...this.kinds, kind];
    if (sound) playSound(soundForSan(san));
  }

  private result(ok: boolean) {
    if (this.first !== null) return;
    this.first = ok;
    this.onfirst?.(ok, performance.now() - this.started);
  }

  /** The user's move (UCI). Returns false when it was not legal. */
  move(uci: string): boolean {
    const p = this.puzzle;
    if (!p || this.phase !== 'yours') return false;
    const pos = Position.fromFen(this.fen);
    const code = codeOf(pos, uci);
    if (code === undefined) return false;
    const want = p.moves[this.ply];
    const same = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4) && (a[4] ?? '') === (b[4] ?? '');
    // any mate on the last move counts, as on lichess
    const test = pos.clone();
    test.make(code);
    const mates = test.isCheckmate();
    const ok = same(uci, want) || mates || (this.ply === p.moves.length - 1 && this.alts.some((a) => same(uci, a)));
    if (!ok && this.judge && this.ply === p.moves.length - 1) {
      // the move stays on the board while it is checked
      const fen = this.fen, ply = this.ply, judge = this.judge;
      this.play(pos.uci(code), false, 'you');
      this.hint = 0;
      this.phase = 'checking';
      const ctl = (this.ctl = new AbortController());
      void judge(fen, pos.uci(code)).then((good) => {
        if (ctl.signal.aborted || this.ply !== ply || this.phase !== 'checking') return;
        this.ctl = null;
        if (good) { this.alsoGood = this.sans.at(-1) ?? ''; this.alsoUci = uci; this.after(uci, true, false); return; }
        this.kinds = [...this.kinds.slice(0, -1), 'bad'];
        this.after(uci, false, false);
      });
      return true;
    }
    this.play(pos.uci(code), false, ok ? 'you' : 'bad');
    this.hint = 0;
    // one of the other moves that count: say so
    if (ok && !same(uci, want) && !mates) { this.alsoGood = this.sans.at(-1) ?? ''; this.alsoUci = uci; }
    this.after(uci, ok, mates);
    return true;
  }

  /** what follows a move already on the board: right (the next move, or solved) or wrong (the answer to it) */
  private after(uci: string, ok: boolean, mates: boolean) {
    const p = this.puzzle!;
    if (!ok) {
      this.misses++;
      this.flash = { sq: uci.slice(2, 4), kind: 'bad' };
      playSound('bad');
      this.result(false);
      this.onwrongmove?.();
      if (this.onWrong === 'report') { this.phase = 'wrong'; return; }
      this.phase = 'wrong';
      const ctl = (this.ctl = new AbortController());
      const fen = this.fen;
      void refute(fen, ctl.signal).then((r) => {
        if (ctl.signal.aborted || !r || this.fen !== fen) return;
        // the arrow first, then the move itself; the last-move marks keep showing it
        this.refutation = r;
        this.later(500, () => {
          if (this.fen !== fen) return;
          this.play(r);
          this.refutation = undefined;
          this.refutationSan = this.sans.at(-1) ?? '';
        });
      });
      return;
    }
    this.onright?.();
    const done = mates || this.ply + 1 >= p.moves.length;
    if (done) {
      this.ply = p.moves.length;
      this.flash = { sq: uci.slice(2, 4), kind: 'done' };
      this.phase = 'solved';
      this.ended = performance.now();
      playSound('solved');
      this.result(this.misses === 0 && this.hintUsed === false);
      this.onsolved?.();
      return;
    }
    this.flash = { sq: uci.slice(2, 4), kind: 'good' };
    playSound(soundForSan(this.sans.at(-1) ?? ''));
    this.ply += 1;
    this.phase = 'reply';
    this.later(this.replyMs, () => {
      this.play(p.moves[this.ply]);
      this.ply += 1;
      this.phase = 'yours';
    });
    return;
  }

  /** A legal move that is not the answer (for the tests). */
  anyWrong(): string | undefined {
    const p = this.puzzle;
    if (!p || this.phase !== 'yours') return undefined;
    const pos = Position.fromFen(this.fen);
    const want = p.moves[this.ply];
    for (const c of pos.legalCodes()) {
      const u = pos.uci(c);
      if (u.slice(0, 4) === want.slice(0, 4)) continue;
      const t = pos.clone();
      t.make(c);
      if (!t.isCheckmate()) return u;
    }
    return undefined;
  }

  hintUsed = false;
  /** First press rings the piece, second draws the move. A hint counts as a miss for the rating. */
  askHint() {
    if (this.phase !== 'yours') return;
    this.hint = Math.min(2, this.hint + 1);
    if (!this.hintUsed) { this.hintUsed = true; this.result(false); }
  }
  get hintMove(): string | undefined { return this.phase === 'yours' && this.puzzle ? this.puzzle.moves[this.ply] : undefined; }

  /** Back to the move that went wrong. */
  retry() {
    const p = this.puzzle;
    if (!p) return;
    this.clear();
    // replay up to the last correct position
    const keep = this.ply;
    this.fen = p.fen;
    this.sans = [];
    this.kinds = [];
    this.lastMove = undefined;
    for (let i = 0; i < keep; i++) this.play(p.moves[i], false, i === 0 && p.start ? 'setup' : (i - p.start) % 2 === 0 ? 'you' : 'them');
    this.ply = keep;
    this.refutation = undefined;
    this.refutationSan = '';
    this.flash = null;
    this.phase = 'yours';
  }

  /** Play the rest of the solution out on the board, a move every 650 ms. */
  showSolution() {
    const p = this.puzzle;
    if (!p) return;
    this.clear();
    this.result(false);
    const keep = this.ply;
    this.fen = p.fen;
    this.sans = [];
    this.kinds = [];
    this.lastMove = undefined;
    for (let i = 0; i < keep; i++) this.play(p.moves[i], false, i === 0 && p.start ? 'setup' : (i - p.start) % 2 === 0 ? 'you' : 'them');
    this.refutation = undefined;
    this.flash = null;
    this.phase = 'shown';
    this.ended = performance.now();
    let i = keep;
    // each move of the solution: its arrow first, then the move
    const step = () => {
      if (i >= p.moves.length) { this.ply = i; this.showArrow = undefined; return; }
      this.showArrow = p.moves[i];
      this.later(420, () => {
        this.showArrow = undefined;
        this.play(p.moves[i], true, (i - p.start) % 2 === 0 ? 'shown' : 'them');
        i++;
        this.ply = i;
        this.later(380, step);
      });
    };
    this.later(200, step);
  }
}
