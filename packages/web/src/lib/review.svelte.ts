import { AbortError, EnginePool, STOCKFISH_ID, STOCKFISH_URL, poolSize, type Job, type Result } from '@rooq/engine-host';
import { loadOpenings } from './openings';
import {
  OpeningBook, Voice, settle, brilliantCandidate, classifyRefined, pairFor, refinePositions, refineJob, needsOwnLine, unsure, REFINE_NODES, fenKey, needsHistory, classifyMove, coach, countLabels, gameSummary, retryText, type GameSummary, formatScore, flip, gameAccuracy, keyMoments, prepare, terminalEval, expected,
  type Coach, type Color, type Label, type MoveReview, type PlyMove, type PosEval, type Prepared, type Score,
} from '@rooq/review';
import { Position, mainline, parsePgn, pathTo, type Game, type Node } from '@rooq/rules';
import { analysis as an } from './analysis.svelte';
import { getMany, hash, put } from './store';
import { sharedFlush, sharedGet, sharedPut } from './shared';
import type { HumanView } from '@rooq/review';
import { brain } from './brain.svelte';
import { settings } from './settings.svelte';
import { youInBotGame } from './engines';
import { progress as puzzles, type MinePuzzle } from './puzzles/progress.svelte';
import { ingest } from './loop/ingest';
import { loop } from './loop/loop.svelte';
import { clockOf } from './loop/skills';

export const DEPTHS = { fast: 150_000, deep: 600_000 } as const;
export type Depth = keyof typeof DEPTHS;
const MULTIPV = 3;
/**
 * Shallow first pass: every position at this node count gives the graph and the eval bar within a second or two,
 * then every position is searched again at the full node target. Labels only ever come from the full results.
 */
export const QUICK_NODES = 8_000;
/** shallow results by key, for this page session (prefetch fills it too) */
const quickMem = new Map<string, PosEval>();

/** One main-line position of a review: cache keys and how to set it up for the engine. */
interface Slot {
  i: number;
  /** FEN key, or a hash of the moves from the start when the position depends on them */
  id: string;
  /** key of the full result */
  fkey: string;
  /** key of the shallow result */
  qkey: string;
  fen: string;
  job: Pick<Job, 'startFen' | 'moves' | 'chess960'>;
  /** no label depends on it (the moves before, from and after it are all book): searched last */
  light: boolean;
  /** keyed by FEN alone, so it can go in the shared cache */
  share: boolean;
}
const RECENT = 'rooq.recent.v1';
const PREFS = 'rooq.review.v1';

export interface Recent { id: string; title: string; pgn: string; at: number; you?: Color; accW?: number; accB?: number }

export type RetryVerdict =
  | { state: 'ask' }
  | { state: 'same' }
  | { state: 'checking'; san: string }
  | { state: 'found'; san: string; label: Label }
  | { state: 'again'; san: string; label: Label };

const OK_RETRY: Label[] = ['best', 'great', 'brilliant', 'excellent'];
type PolicyLike = { moves: [string, number][] };

function toEval(r: Result): PosEval {
  const lines = r.lines.map((l) => ({ pv: l.pv, score: l.score as Score }));
  if (!lines.length && r.bestmove) lines.push({ pv: [r.bestmove], score: { cp: 0 } });
  return { lines, depth: r.lines[0]?.depth };
}

/** Review timings for scripts/bench-review.mjs: performance.now() when each stage was first reached. */
const times: Record<string, number> = {};
(globalThis as { __rqReview?: Record<string, number> }).__rqReview = times;
function stamp(k: string) { times[k] ??= performance.now(); }
function resetTimes() { for (const k of Object.keys(times)) delete times[k]; stamp('start'); }

const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** White's expected points for an engine result on a position. */
export function whiteEp(e: PosEval, fen: string): number {
  const s = e.lines[0]?.score ?? { cp: 0 };
  const ep = e.terminal === 'checkmate' ? 0 : e.terminal ? 0.5 : expected(s);
  return turnOf(fen) === 'white' ? ep : 1 - ep;
}

export function whiteScore(e: PosEval, fen: string): Score {
  if (e.terminal === 'checkmate') return { mate: 0 };
  const s = e.lines[0]?.score ?? { cp: 0 };
  return turnOf(fen) === 'white' ? s : flip(s);
}

export function scoreText(e: PosEval, fen: string): string {
  if (e.terminal === 'checkmate') return turnOf(fen) === 'white' ? '0\u20131' : '1\u20130';
  if (e.terminal) return '\u00bd\u2013\u00bd';
  return formatScore(whiteScore(e, fen));
}

class Review {
  prep = $state.raw<Prepared | null>(null);
  /** main-line nodes: nodes[i] is the position after i + 1 moves */
  nodes = $state.raw<Node[]>([]);
  /** full-strength engine result per main-line position (index = moves played) */
  final = $state.raw<(PosEval | undefined)[]>([]);
  /** shallow first-pass result per position */
  quick = $state.raw<(PosEval | undefined)[]>([]);
  /**
   * What the graph and the bar show: the full result once there, else the rest of the line the position before
   * found for the move played (deeper than the shallow pass), else the shallow result.
   */
  evals = $derived.by(() => {
    const raw = this.final.map((e, i) => this.deep[i] ?? e ?? this.fromLine(i) ?? this.quick[i]);
    // a mate the search after a move finds beats the line the search before gave that move (settle, as the labels do)
    const mv = this.prep?.moves ?? [];
    return raw.map((e, i) => (e && mv[i] ? settle(e, raw[i + 1], mv[i].uci) : e));
  });
  /**
   * Refine pass results (packages/review/src/refine.ts): positions of moves the full pass cannot settle, searched again
   * at REFINE_NODES, with the played move in the same search. Labels of those moves wait for them.
   */
  deep = $state.raw<(PosEval | undefined)[]>([]);
  /** why each move is searched again (undefined: settled by the full pass, or its results are not in yet) */
  why = $derived.by(() => {
    const p = this.prep;
    if (!p) return [];
    return p.moves.map((m, i) => (this.final[i] && this.final[i + 1] ? unsure(m, this.final[i]!, this.final[i + 1]!) : undefined));
  });
  /** positions the refine pass searches, as far as the full results tell so far */
  refinePos = $derived(this.prep ? refinePositions(this.why, this.prep.terminal) : new Map<number, number>());
  depth = $state<Depth>('fast');
  you = $state<Color | undefined>(undefined);
  error = $state('');
  live = $state.raw<{ id: number; ev: PosEval } | null>(null);
  retry = $state.raw<{ index: number; parentId: number } | null>(null);
  /** move index (1-based) -> accuracy of the move found on retry */
  found = $state.raw<Record<number, number>>({});
  bookReady = $state(false);
  /** move index whose better move is being explained (the board then shows the position before it), -1 = none */
  explaining = $state(-1);

  private book: OpeningBook | null = null;
  /** rotates coach wording through the game and remembers each pick */
  private voice = new Voice(0);
  private pool: EnginePool | null = null;
  private ctl: AbortController | null = null;
  private liveCtl: AbortController | null = null;
  private sig = '';
  private liveTimer = 0;

  /** what the human-move model says about each move (index = move index - 1), for Brilliant */
  human = $state.raw<(HumanView | undefined)[]>([]);
  private humanSig = '';

  reviews = $derived<(MoveReview | undefined)[]>(this.prep ? this.classify(this.prep) : []);
  total = $derived(this.final.length + this.refinePos.size);
  analysed = $derived(this.final.filter(Boolean).length + [...this.refinePos.keys()].filter((i) => this.deep[i]).length);
  done = $derived(this.total > 0 && this.analysed === this.total);
  /** node id -> label, for marks in the move list */
  labels = $derived(new Map(this.nodes.map((n, i) => [n.id, this.reviews[i]?.label] as const)));

  constructor() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}');
      if (p.depth === 'deep') this.depth = 'deep';
      if (typeof p.nodes === 'number' && p.nodes >= 1000) this.fixedNodes = p.nodes;
    } catch { /* ignore */ }
  }

  /**
   * Labels from the full results only, and only once they cannot change: the move before is labelled too (Miss looks at it)
   * and a possible Brilliant has the human-move model's answer. Shallow results never make a label.
   */
  private classify(p: Prepared): (MoveReview | undefined)[] {
    const fin = classifyRefined(p.moves, this.final, this.deep, { human: (ply) => this.humanAt(ply) });
    const out: (MoveReview | undefined)[] = [];
    fin.forEach((r, i) => {
      // only Miss looks at the move before, and only for a bad move: other labels need not wait for it
      const free = !!r && !['inaccuracy', 'mistake', 'blunder', 'miss'].includes(r.label);
      const ok = !!r && (i === 0 || !!out[i - 1] || free) && this.settledAt(i);
      if (ok && !p.chess960 && !this.humanDone.has(i)) {
        const [b, a] = pairFor(i, this.final, this.deep);
        if (brilliantCandidate(p.moves[i], b!, a!)) { out.push(undefined); return; }
      }
      out.push(ok ? r : undefined);
    });
    return out;
  }

  /** Whether the refine pass can still change position k: false once it is known not to be refined, or refined. */
  private openAt(k: number): boolean {
    const p = this.prep!;
    if (k >= this.final.length) return false;
    // the moves into and out of k decide whether k is refined
    const known = (j: number) => j < 0 || j >= p.moves.length || (!!this.final[j] && !!this.final[j + 1]);
    if (!known(k - 1) || !known(k)) return true;
    return this.refinePos.has(k) && !this.deep[k];
  }

  /** The move from position i has every result its label, accuracy and coach text use. */
  private settledAt(i: number): boolean {
    return !!this.final[i] && !!this.final[i + 1] && !this.openAt(i) && !this.openAt(i + 1);
  }

  /** The result a move is judged on: the refined one when its position was searched again, else the full one. */
  beforeOf(i: number): PosEval | undefined {
    return this.deep[i] ?? this.final[i];
  }

  /** The position after move i - 1 as the rest of the full line for that move in the position before, when there is one. */
  private fromLine(i: number): PosEval | undefined {
    const before = this.final[i - 1], m = this.prep?.moves[i - 1];
    const line = before && m ? before.lines.find((l) => l.pv[0] === m.uci) : undefined;
    if (!line || line.pv.length < 2) return undefined;
    const s = line.score;
    if (s.mate !== undefined && s.mate <= 1 && s.mate >= 0) return undefined;
    const score: Score = s.mate === undefined ? { cp: -(s.cp ?? 0) } : s.mate > 0 ? { mate: -(s.mate - 1) } : { mate: -s.mate };
    return { lines: [{ pv: line.pv.slice(1), score }] };
  }

  private humanAt(ply: number): HumanView | undefined {
    const p = this.prep;
    if (!p) return undefined;
    const i = p.moves.findIndex((m) => m.ply === ply);
    return i >= 0 ? this.human[i] : undefined;
  }

  private humanAsked = new Set<number>();
  /** moves the model has answered (or failed on): their labels can show */
  humanDone = $state.raw(new Set<number>());
  private humanBusy = false;

  /**
   * Ask the human-move model about the moves that could be Brilliant, as their full results come in (Brilliant needs both).
   * The model is only loaded when a game has such a move.
   */
  async humanViews() {
    const p = this.prep;
    if (!p) return;
    const sig = p.startFen + '|' + p.moves.map((m) => m.uci).join(' ');
    if (sig !== this.humanSig) { this.humanSig = sig; this.humanAsked = new Set(); this.humanDone = new Set(); }
    if (this.humanBusy) return;
    const todo = p.chess960 ? [] : p.moves.map((_, i) => i).filter((i) => {
      if (this.humanAsked.has(i) || !this.settledAt(i)) return false;
      const [b, a] = pairFor(i, this.final, this.deep);
      return !!b && !!a && brilliantCandidate(p.moves[i], b, a);
    });
    if (!todo.length) { this.progress(); return; }
    for (const i of todo) this.humanAsked.add(i);
    times.asked = (times.asked ?? 0) + todo.length;
    this.humanBusy = true;
    const h = an.game.headers;
    const elo = (c: Color) => {
      const v = parseInt(h.get(c === 'white' ? 'WhiteElo' : 'BlackElo') ?? '', 10);
      return Number.isFinite(v) && v > 0 ? v : 1500;
    };
    try {
      const inputs = todo.map((i) => {
        const m = p.moves[i];
        return {
          fen: m.fenBefore,
          history: p.moves.slice(Math.max(0, i - 8), i).map((x) => x.fenBefore),
          selfElo: elo(m.color),
          oppoElo: elo(m.color === 'white' ? 'black' : 'white'),
        };
      });
      const out: PolicyLike[] = [];
      for (let k = 0; k < inputs.length; k += 32) out.push(...(await brain.predict(inputs.slice(k, k + 32))));
      if (this.humanSig === sig) {
        const copy = this.human.slice();
        todo.forEach((i, k) => {
          const pol = out[k];
          const before = this.beforeOf(i);
          if (!pol || !before?.lines.length) return;
          const m = p.moves[i];
          const prob = pol.moves.find(([u]) => u === m.uci)?.[1] ?? 0;
          const top = pol.moves[0]?.[0];
          // the model's favourite move: its engine value when the engine listed it, else no better than the engine's last line
          const line = before.lines.find((l) => l.pv[0] === top) ?? before.lines[before.lines.length - 1];
          copy[i] = { prob, topEp: expected(line.score) };
        });
        this.human = copy;
      }
    } catch {
      // the model failed to load: no Brilliant this time
    } finally {
      this.humanBusy = false;
      if (this.humanSig === sig) this.humanDone = new Set([...this.humanDone, ...todo]);
      this.progress();
    }
    void this.humanViews();
  }

  setDepth(d: Depth) {
    this.depth = d;
    try { localStorage.setItem(PREFS, JSON.stringify({ depth: d })); } catch { /* ignore */ }
  }

  /** fixed node count from storage, used by tests */
  private fixedNodes = 0;
  get nodesPerPly() { return this.fixedNodes || DEPTHS[this.depth]; }
  /** node target of the refine pass (tests that fix a small node count get ten times it) */
  get refineNodes() { return this.fixedNodes ? this.fixedNodes * 10 : REFINE_NODES[this.depth]; }

  private async loadBook(): Promise<OpeningBook | null> {
    if (this.book) return this.book;
    // the same book as the analysis board's (one load, built once)
    this.book = await loadOpenings();
    if (this.book) this.bookReady = true;
    return this.book;
  }

  openingOf(fen: string) { return this.book?.get(fen); }

  private async ensurePool(): Promise<EnginePool> {
    if (this.pool) return this.pool;
    // fetch the engine once so every worker reads it from the HTTP cache
    try {
      await Promise.all([fetch(STOCKFISH_URL), fetch(STOCKFISH_URL.replace(/\.js$/, '.wasm'))].map((p) => p.then((r) => r.arrayBuffer())));
    } catch { /* the workers will report it */ }
    this.pool = new EnginePool(STOCKFISH_URL, poolSize());
    return this.pool;
  }

  /** key of a position searched with the moves that led to it (variations off the main line) */
  private key(startFen: string, chess960: boolean, moves: string[]) {
    return `${STOCKFISH_ID}|${this.nodesPerPly}|${MULTIPV}|h${hash(startFen + '|' + (chess960 ? 960 : '') + '|' + moves.join(' '))}`;
  }

  /** Bring the review in line with the analysis board's main line. Call from an effect. */
  sync() {
    const g = an.game;
    const ml = mainline(g);
    const sig = g.root.fen + '|' + ml.map((n) => n.uci).join(' ') + '|' + this.depth;
    if (sig === this.sig) {
      if (ml.length !== this.nodes.length || ml.some((n, i) => n !== this.nodes[i])) this.nodes = ml;
      return;
    }
    const sameGame = this.sig.split('|').slice(0, 2).join('|') === sig.split('|').slice(0, 2).join('|');
    this.sig = sig;
    if (!sameGame) { this.retry = null; this.found = {}; }
    void this.restart(g, ml);
  }

  stop() {
    this.ctl?.abort();
    this.liveCtl?.abort();
    this.sig = '';
  }

  /** Cache keys and engine set-up for every main-line position. */
  private plan(p: Prepared): Slot[] {
    const hist = needsHistory(p.fens);
    const ucis = p.moves.map((m) => m.uci);
    const book = (k: number) => !!p.moves[k]?.book;
    return p.fens.map((fen, i) => {
      const light = (i === 0 || book(i - 1)) && book(i) && book(i + 1);
      const byHistory = hist[i] || p.chess960;
      const id = byHistory ? 'h' + hash(p.startFen + '|' + (p.chess960 ? 960 : '') + '|' + ucis.slice(0, i).join(' ')) : fenKey(fen);
      const tag = (nodes: number) => `${STOCKFISH_ID}|${nodes}|${MULTIPV}|${id}`;
      return {
        i, id, fen, light, share: !byHistory,
        fkey: tag(this.nodesPerPly),
        qkey: `${STOCKFISH_ID}|${QUICK_NODES}|1|${id}`,
        job: byHistory
          ? { startFen: p.standardStart ? undefined : p.startFen, moves: ucis.slice(0, i), chess960: p.chess960 }
          : { startFen: fen, moves: [], chess960: false },
      };
    });
  }

  /** One search; its result goes into the caches (shallow ones in memory, full ones locally and to the shared cache). */
  private async runSlot(pool: EnginePool, s: Slot, quick: boolean, priority: number, signal: AbortSignal): Promise<PosEval> {
    // the shallow pass only feeds the graph and the bar: one line, and the hash kept from the search before
    const job = quick ? { ...s.job, nodes: QUICK_NODES, multipv: 1, fresh: false } : { ...s.job, nodes: this.nodesPerPly, multipv: MULTIPV };
    const res = await pool.run({ ...job, signal }, priority);
    const ev = toEval(res);
    if (quick) quickMem.set(s.qkey, ev);
    else {
      void put(s.fkey, ev);
      if (s.share) sharedPut(s.fkey, ev);
    }
    return ev;
  }

  /** Full results other people already computed; hits also go into the local cache. */
  private async loadShared(need: Slot[]): Promise<Map<string, PosEval>> {
    const hits = await sharedGet(need.filter((s) => s.share).map((s) => ({ key: s.fkey, fen: s.fen })));
    for (const [k, h] of hits) void put(k, h);
    return hits;
  }

  /** Start the engines early (the import sheet calls this while you pick a game). */
  warm() {
    void this.ensurePool().then((p) => p.warm()).catch(() => undefined);
  }

  // ---------- Prefetch: games in the import list are analysed while you pick ----------

  private preCtl = new AbortController();
  /** the game under the pointer: pointing at another one drops its queued searches */
  private focusCtl = new AbortController();
  private preSeen = new Set<string>();

  /**
   * Analyse a listed game in the background, below the open review: shallow pass, and the full pass too when deep
   * (the game you point at). Finished searches stay in the caches; cancelPrefetch drops the rest.
   */
  async prefetch(pgn: string, deep: boolean) {
    const sig = hash(pgn) + (deep ? '+' : '');
    if (deep) {
      if (this.preSeen.has(sig) && !this.focusCtl.signal.aborted) return;
      this.focusCtl.abort();
      this.focusCtl = new AbortController();
    } else if (this.preSeen.has(sig)) return;
    this.preSeen.add(sig);
    const signal = deep ? AbortSignal.any([this.preCtl.signal, this.focusCtl.signal]) : this.preCtl.signal;
    const book = await this.loadBook();
    let g: Game | undefined;
    try { g = parsePgn(pgn)[0]; } catch { return; }
    if (!g || !g.root.children.length || signal.aborted) return;
    const prep = prepare(g, book ?? undefined);
    const slots = this.plan(prep).filter((s) => !prep.terminal[s.i]);
    const have = await getMany<PosEval>(slots.map((s) => s.fkey));
    const need = slots.filter((_, k) => !have[k]);
    if (!need.length || signal.aborted) return;
    const hits = await this.loadShared(need);
    const pool = await this.ensurePool().catch(() => null);
    if (!pool || signal.aborted) return;
    const left = need.filter((s) => !hits.has(s.fkey));
    for (const s of left) if (!quickMem.has(s.qkey)) this.runSlot(pool, s, true, deep ? 20 : 22, signal).catch(() => undefined);
    if (deep) for (const s of left) this.runSlot(pool, s, false, s.light ? 23 : 21, signal).catch(() => undefined);
  }

  cancelPrefetch() {
    this.preCtl.abort();
    this.focusCtl.abort();
    this.preCtl = new AbortController();
    this.preSeen.clear();
  }

  /** results waiting to go into state: written in one go a few times a second, so the page does not redraw per search */
  private buf = { fin: new Map<number, PosEval>(), quick: new Map<number, PosEval>(), deep: new Map<number, PosEval>(), timer: 0 };

  private flushBuf() {
    const b = this.buf;
    clearTimeout(b.timer);
    b.timer = 0;
    if (b.quick.size) {
      const q = this.quick.slice();
      for (const [i, ev] of b.quick) q[i] = ev;
      this.quick = q;
      b.quick.clear();
    }
    if (b.fin.size) {
      const f = this.final.slice();
      for (const [i, ev] of b.fin) f[i] ??= ev;
      this.final = f;
      b.fin.clear();
    }
    if (b.deep.size) {
      const d = this.deep.slice();
      for (const [i, ev] of b.deep) d[i] ??= ev;
      this.deep = d;
      b.deep.clear();
    }
    this.scheduleRefine();
    this.progress();
  }

  private queueBuf() {
    if (!this.buf.timer) this.buf.timer = window.setTimeout(() => this.flushBuf(), 100);
  }

  private async restart(g: Game, ml: Node[]) {
    this.ctl?.abort();
    this.cancelPrefetch();
    this.buf.fin.clear();
    this.buf.quick.clear();
    this.buf.deep.clear();
    this.refineAsked = new Set();
    this.slots = [];
    const ctl = (this.ctl = new AbortController());
    resetTimes();
    this.error = '';
    const book = await this.loadBook();
    if (ctl.signal.aborted) return;
    const prep = prepare(g, book ?? undefined);
    const slots = this.plan(prep);
    const n = slots.length;
    const fin: (PosEval | undefined)[] = new Array(n).fill(undefined);
    prep.terminal.forEach((t, i) => { if (t) fin[i] = terminalEval(t); });
    const cached = await getMany<PosEval>(slots.map((s) => s.fkey));
    if (ctl.signal.aborted) return;
    cached.forEach((c, i) => { if (c && !fin[i]) fin[i] = c; });
    const q = slots.map((s) => quickMem.get(s.qkey));
    this.prep = prep;
    this.voice = new Voice(prep.moves.reduce((a, m) => a + m.uci.charCodeAt(1) + m.uci.charCodeAt(3), 0) % 7);
    this.nodes = ml;
    this.final = fin;
    this.deep = new Array(n).fill(undefined);
    this.slots = slots;
    this.quick = q;
    this.human = [];
    this.humanSig = '';
    this.humanDone = new Set();
    this.firstLabel = new Map();
    this.remember(g);
    const need = slots.filter((s) => !fin[s.i]);
    if (!need.length) {
      // every full result was cached: only the refine pass may be left
      try { await this.ensurePool(); } catch { this.error = 'The engine could not start.'; return; }
      if (ctl.signal.aborted) return;
      this.scheduleRefine();
      this.progress();
      return;
    }
    const shared = this.loadShared(need);
    let pool: EnginePool;
    try { pool = await this.ensurePool(); } catch { this.error = 'The engine could not start.'; return; }
    if (ctl.signal.aborted) return;
    this.scheduleRefine();
    const fail = (e: unknown) => {
      if (e instanceof AbortError || ctl.signal.aborted) return;
      this.error = 'The engine stopped: ' + (e instanceof Error ? e.message : String(e));
    };
    const setFinal = (i: number, ev: PosEval) => {
      if (ctl.signal.aborted || this.final[i]) return;
      this.buf.fin.set(i, ev);
      this.queueBuf();
    };
    // shallow pass, in game order (a shared hit cancels its shallow search)
    const qctl = new Map<number, AbortController>();
    for (const s of need) {
      if (q[s.i]) continue;
      const c = new AbortController();
      ctl.signal.addEventListener('abort', () => c.abort(), { once: true });
      qctl.set(s.i, c);
      this.runSlot(pool, s, true, 5, c.signal).then((ev) => {
        if (ctl.signal.aborted) return;
        this.buf.quick.set(s.i, ev);
        this.queueBuf();
      }, fail);
    }
    const hits = await shared;
    if (ctl.signal.aborted) return;
    times.shared = hits.size;
    for (const s of need) {
      const h = hits.get(s.fkey);
      if (h) { setFinal(s.i, h); qctl.get(s.i)?.abort(); }
    }
    // full pass in game order; positions no label depends on go last
    for (const s of need) {
      if (hits.has(s.fkey)) continue;
      this.runSlot(pool, s, false, s.light ? 7 : 6, ctl.signal).then((ev) => setFinal(s.i, ev), fail);
    }
  }

  /** the current review's positions, for the refine pass */
  private slots: Slot[] = [];
  /** positions whose refine search has been started (or found in the cache) */
  private refineAsked = new Set<number>();

  /** Start the refine searches the full results so far call for. */
  private scheduleRefine() {
    const p = this.prep, ctl = this.ctl, pool = this.pool;
    if (!p || !ctl || !pool || ctl.signal.aborted) return;
    for (const [i, scale] of this.refinePos) {
      if (this.refineAsked.has(i) || this.deep[i] || !this.slots[i] || !this.final[i]) continue;
      this.refineAsked.add(i);
      void this.runRefine(pool, p, this.slots[i], Math.round(this.refineNodes * scale), ctl.signal);
    }
  }

  /**
   * One refined position: a deep search over the full pass's lines and the played move (refineJob), and the played
   * move alone at the same strength if the deep lines still miss it. Kept in the local cache.
   */
  private async runRefine(pool: EnginePool, p: Prepared, s: Slot, nodes: number, signal: AbortSignal) {
    const i = s.i;
    const job = refineJob(i, p.moves, this.final[i], this.why[i]);
    const key = `${STOCKFISH_ID}|${nodes}|r${job.multipv}|${s.id}|${(job.searchmoves ?? []).join(',')}`;
    try {
      const [hit] = await getMany<PosEval>([key]);
      let ev = hit;
      if (!ev) {
        ev = toEval(await pool.run({ ...s.job, nodes, multipv: job.multipv, searchmoves: job.searchmoves, signal }, 6.5));
        const sm = needsOwnLine(i, p.moves, ev);
        if (sm) {
          const own = toEval(await pool.run({ ...s.job, nodes, multipv: 1, searchmoves: [sm], signal }, 6.5));
          ev = { ...ev, extra: own.lines.slice(0, 1) };
        }
        void put(key, ev);
      }
      if (signal.aborted || this.deep[i]) return;
      times.refined = (times.refined ?? 0) + 1;
      this.buf.deep.set(i, ev);
      this.queueBuf();
    } catch (e) {
      if (e instanceof AbortError || signal.aborted) return;
      this.error = 'The engine stopped: ' + (e instanceof Error ? e.message : String(e));
    }
  }

  /** first label each move showed, to count labels that changed (the bench reads times.changed; it should stay 0) */
  private firstLabel = new Map<number, Label>();

  /** Bench stamps, and what to do once every position has its full result. */
  private progress() {
    const p = this.prep;
    if (!p) return;
    const rs = this.reviews;
    rs.forEach((r, i) => { if (r && !this.firstLabel.has(i)) this.firstLabel.set(i, r.label); });
    if (this.evals.length && this.evals.every(Boolean)) stamp('graph');
    if (p.moves.length && rs.filter(Boolean).length >= 0.9 * p.moves.length) stamp('labels90');
    if (p.moves.length && rs.every(Boolean)) {
      stamp('labels');
      times.changed = rs.filter((r, i) => r!.label !== this.firstLabel.get(i)).length;
      times.moves = p.moves.length;
    }
    if (!this.done) return;
    if (!times.final) { stamp('final'); sharedFlush(); }
    if (rs.every(Boolean) && !times.full) {
      stamp('full');
      // the recent list keeps the accuracy, so wait for every label
      const g = an.game;
      if (g.root.children.length) this.remember(g);
    }
  }

  /** Engine result for a position off the main line (variations and retries). */
  watchLive(node: Node) {
    clearTimeout(this.liveTimer);
    this.liveCtl?.abort();
    if (this.indexOf(node) >= 0) { this.live = null; return; }
    if (this.live?.id !== node.id) this.live = null;
    const pos = Position.fromFen(node.fen, an.game.chess960);
    if (pos.isCheckmate() || pos.isStalemate()) {
      this.live = { id: node.id, ev: terminalEval(pos.isCheckmate() ? 'checkmate' : 'stalemate') };
      return;
    }
    const ctl = (this.liveCtl = new AbortController());
    this.liveTimer = window.setTimeout(async () => {
      const path = pathTo(node).slice(1).map((n) => n.uci!);
      const root = an.game.root.fen;
      const standard = !an.game.chess960 && root === Position.standard().fen();
      const key = this.key(root, an.game.chess960, path);
      const [hit] = await getMany<PosEval>([key]);
      if (ctl.signal.aborted) return;
      if (hit) { this.live = { id: node.id, ev: hit }; return; }
      const pool = await this.ensurePool();
      try {
        const res = await pool.run({
          startFen: standard ? undefined : root, moves: path, nodes: this.nodesPerPly, multipv: MULTIPV, chess960: an.game.chess960, signal: ctl.signal,
          onInfo: (lines) => { if (!ctl.signal.aborted && lines.length) this.live = { id: node.id, ev: { lines: lines.map((l) => ({ pv: l.pv, score: l.score })) } }; },
        }, 0);
        const ev = toEval(res);
        void put(key, ev);
        if (!ctl.signal.aborted) this.live = { id: node.id, ev };
      } catch { /* aborted */ }
    }, 120);
  }

  /** Main-line index of a node: 0 = start, i = after i moves, -1 = not on the main line. */
  indexOf(node: Node): number {
    if (node === an.game.root) return 0;
    const i = this.nodes.indexOf(node);
    return i >= 0 ? i + 1 : -1;
  }

  coachAt(i: number): Coach | null {
    const p = this.prep;
    if (!p || i <= 0) return null;
    const r = this.reviews[i - 1];
    const [b, a] = pairFor(i - 1, this.final, this.deep);
    if (!r || !b || !a) return null;
    const m = p.moves[i - 1];
    // the coach names the opening once, when the game reaches the one the summary names, so the two never disagree
    const at = m.book ? this.book?.get(m.fenAfter)?.name : undefined;
    const name = at && (!p.opening?.name || at === p.opening.name) ? at : undefined;
    const prev = i >= 2 && p.moves[i - 2].book ? this.book?.get(p.moves[i - 2].fenAfter)?.name : undefined;
    return coach({
      move: m, review: r, before: b, after: a, chess960: p.chess960, opening: name, newOpening: !!name && name !== prev,
      lastBook: m.book && !p.moves[i]?.book && i < p.moves.length, you: this.player(), voice: this.voice,
    });
  }

  /** The side the coach speaks to: set by the game screen, or the player whose name matches the profile. */
  player(): Color | undefined {
    if (this.you) return this.you;
    const h = an.game.headers;
    const bot = youInBotGame(h.get('White'), h.get('Black'), h.get('Event'));
    if (bot) return bot;
    if (settings.isMe(h.get('White'))) return 'white';
    if (settings.isMe(h.get('Black'))) return 'black';
    return undefined;
  }

  /** Game type and one line about how it went. */
  summary(): GameSummary | undefined {
    if (!this.done || !this.prep) return undefined;
    const h = an.game.headers;
    const you = this.player();
    const nm = (c: Color) => { const v = h.get(c === 'white' ? 'White' : 'Black'); return you === c ? 'you' : v && v !== '?' ? v : c === 'white' ? 'White' : 'Black'; };
    const res = h.get('Result');
    const s = gameSummary(this.reviews, { you, result: res, termination: h.get('Termination'), seed: this.prep.moves.length, names: { white: nm('white'), black: nm('black') }, mated: !!this.prep.moves.at(-1)?.san?.includes('#') });
    // a one-sided game says where it turned, not just that it did
    const winner: Color | undefined = res === '1-0' ? 'white' : res === '0-1' ? 'black' : undefined;
    if (s && winner && (s.type === 'smooth' || s.type === 'sudden') && !/time/i.test(h.get('Termination') ?? '')) {
      const loser: Color = winner === 'white' ? 'black' : 'white';
      const k = this.reviews.findIndex((r) => !!r && r.color === loser && (r.label === 'blunder' || r.label === 'mistake'));
      const m = k >= 0 ? this.prep.moves[k] : undefined;
      if (m) {
        const no = Math.floor((m.ply - 1) / 2) + 1;
        const hl = this.coachAt(k + 1)?.headline;
        const what = hl ? hl[0].toLowerCase() + hl.slice(1) + ' with ' + m.san : 'played ' + m.san;
        s.line = 'It turned on move ' + no + ': ' + nm(loser) + ' ' + what + ', and ' + nm(winner) + ' kept control from there.';
      }
    }
    return s;
  }

  /** What the coach says about a try in Retry. */
  retrySpeech(node: Node, v: RetryVerdict): string {
    const rt = this.retry;
    if (!rt || (v.state !== 'found' && v.state !== 'again')) return '';
    const before = this.beforeOf(rt.index - 1);
    const parent = node.parent;
    if (!parent) return '';
    const live = this.live?.id === node.id ? this.live.ev.lines[0]?.pv : undefined;
    const cont = live ?? before?.lines.find((l) => l.pv[0] === node.uci)?.pv.slice(1) ?? [];
    return retryText({ fenBefore: parent.fen, uci: node.uci!, san: node.san!, cont, found: v.state === 'found', chess960: an.game.chess960, voice: this.voice, at: rt.index + node.uci! });
  }

  /** fewer moves of its own (out of book) than this and a side's accuracy is not shown: a few book moves are not a game to rate */
  static readonly MIN_RATED = 3;
  /** a side played too few moves of its own for an accuracy to mean anything */
  tooShort(color: Color): boolean {
    return this.reviews.filter((r) => r && r.color === color && r.label !== 'book').length < Review.MIN_RATED;
  }
  accuracy(color: Color, withRetries = false): number | undefined {
    if (!this.done) return undefined;
    if (!withRetries) return gameAccuracy(this.reviews, color);
    const rs = this.reviews.map((r, i) => (r && this.found[i + 1] !== undefined ? { ...r, accuracy: this.found[i + 1] } : r));
    return gameAccuracy(rs, color);
  }

  counts(color: Color) { return countLabels(this.reviews, color); }

  moments() { return this.done ? keyMoments(this.reviews, this.you) : []; }

  // ---------- Retry ----------

  startRetry(index: number) {
    const parent = index === 1 ? an.game.root : this.nodes[index - 2];
    if (!parent) return;
    this.retry = { index, parentId: parent.id };
    an.goto(parent);
  }

  endRetry() { this.retry = null; }

  /** How the current try at the retry position went. */
  verdict(node: Node): RetryVerdict {
    const rt = this.retry;
    const p = this.prep;
    if (!rt || !p) return { state: 'ask' };
    if (node.id === rt.parentId) return { state: 'ask' };
    if (node.parent?.id !== rt.parentId) return { state: 'ask' };
    const k = rt.index;
    if (node === this.nodes[k - 1]) return { state: 'same' };
    const before = this.beforeOf(k - 1);
    const gameMove = p.moves[k - 1];
    if (!before) return { state: 'checking', san: node.san! };
    const m: PlyMove = { ...gameMove, uci: node.uci!, san: node.san!, fenAfter: node.fen, book: false, recapture: false };
    const inLines = before.lines.some((l) => l.pv[0] === node.uci);
    const after = this.live?.id === node.id ? this.live.ev : undefined;
    if (!inLines && !after) return { state: 'checking', san: node.san! };
    const r = classifyMove(m, before, after ?? { lines: [{ pv: [], score: flip(before.lines[0].score) }] }, this.reviews[k - 2]);
    if (OK_RETRY.includes(r.label)) return { state: 'found', san: node.san!, label: r.label };
    return { state: 'again', san: node.san!, label: r.label };
  }

  /** Record a found retry move (called from an effect). */
  credit(node: Node) {
    const rt = this.retry;
    const p = this.prep;
    if (!rt || !p) return;
    const v = this.verdict(node);
    if (v.state !== 'found' || this.found[rt.index] !== undefined) return;
    const before = this.beforeOf(rt.index - 1)!;
    const m: PlyMove = { ...p.moves[rt.index - 1], uci: node.uci!, san: node.san!, fenAfter: node.fen, book: false, recapture: false };
    const after = this.live?.id === node.id ? this.live.ev : { lines: [{ pv: [], score: flip(before.lines[0].score) }] };
    const r = classifyMove(m, before, after, this.reviews[rt.index - 2]);
    this.found = { ...this.found, [rt.index]: r.accuracy };
    loop.act('retry');
  }

  // ---------- Recent ----------

  recent(): Recent[] {
    try { return JSON.parse(localStorage.getItem(RECENT) ?? '[]'); } catch { return []; }
  }

  private remember(g: Game) {
    if (!g.root.children.length) return;
    const h = g.headers;
    const w = h.get('White') ?? '?', b = h.get('Black') ?? '?';
    const title = w !== '?' || b !== '?' ? `${w} vs ${b}` : 'Pasted game';
    const pgn = an.pgn();
    const id = hash(g.root.fen + '|' + mainline(g).map((n) => n.uci).join(' '));
    const list = this.recent().filter((r) => r.id !== id);
    const entry: Recent = { id, title, pgn, at: Date.now(), you: this.you, accW: this.tooShort('white') ? undefined : this.accuracy('white'), accB: this.tooShort('black') ? undefined : this.accuracy('black') };
    list.unshift(entry);
    try { localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 30))); } catch { /* full */ }
    this.findPuzzles(g, w, b);
    if (this.done && this.reviews.every(Boolean)) this.toDeck(g, id, w, b);
  }

  /** a finished review: your mistakes go into the Mistake Deck, what you played well counts as real use */
  private toDeck(g: Game, id: string, w: string, b: string) {
    const you = this.player();
    const p = this.prep;
    if (!you || !p || g.chess960) return;
    const opp = you === 'white' ? b : w;
    const tc = g.headers.get('TimeControl')?.match(/^(\d+)/);
    ingest({
      id, title: 'You vs ' + (opp && opp !== '?' ? opp : 'Opponent'), you, moves: p.moves, reviews: this.reviews, final: this.final.map((e, i) => this.deep[i] ?? e),
      clocks: mainline(g).map((n) => clockOf(n.comments)), base: tc ? +tc[1] : undefined,
    });
  }

  /**
   * Your clear misses become puzzles (From your games): a Mistake, Miss or Blunder where the engine's best move kept
   * at least 0.15 more expected points than its second choice, so one move is the answer.
   */
  private findPuzzles(g: Game, w: string, b: string) {
    const you = this.player();
    const p = this.prep;
    if (!you || !p || g.chess960) return;
    const opp = you === 'white' ? b : w;
    const game = 'You vs ' + (opp && opp !== '?' ? opp : 'Opponent');
    const out: MinePuzzle[] = [];
    this.reviews.forEach((r, i) => {
      const m = p.moves[i];
      if (!r || !m || r.color !== you || !r.best || r.best === m.uci) return;
      if (r.label !== 'mistake' && r.label !== 'blunder' && r.label !== 'miss') return;
      if (r.epSecond === undefined || r.epBest - r.epSecond < 0.15) return;
      out.push({ id: 'g' + hash(m.fenBefore + '|' + r.best), fen: m.fenBefore, moves: [r.best], start: 0, rating: 0, rd: 0, themes: [], plays: 0, game, from: game + ', move ' + Math.ceil(m.ply / 2), played: m.san, at: Date.now() });
    });
    puzzles.addMine(out);
  }
}

export const review = new Review();
