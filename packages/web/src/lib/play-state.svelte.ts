import { B } from './base';
/** A game against a bot: setup, clocks, the bot's turn, the result, and the hand-off to review. */
import { Position, STANDARD_FEN, sanOf, type Color } from '@rooq/rules';
import { positionProblem } from './legalpos';
import { logEv } from './log';
import { playSound, soundForSan } from './sound';
import { Book, LADDER, botMove, mulberry32, styleOf, type BookData } from '@rooq/bots';
import { UciEngine, STOCKFISH_URL } from '@rooq/engine-host';
import { brain } from './brain.svelte';
import { snapLevel, DEFAULT_CPU, OLD_LEVELS, THINK, STYLES, CPU_MIN, CPU_MAX, cpu, isEngine, opponentById, uciOptions, type CpuSetup, type Opponent } from './engines';
import { history } from './history.svelte';
import { loop as daily } from './loop/loop.svelte';
import { settings } from './settings.svelte';

let sf: UciEngine | null = null;
/** The one engine used as an opponent (separate from the review pool). */
export function stockfish(): UciEngine {
  if (!sf) sf = new UciEngine(STOCKFISH_URL, 32);
  return sf;
}

export interface TimeControl { id: string; label: string; base: number; inc: number }
export const TIME_CONTROLS: TimeControl[] = [
  { id: '1+0', label: '1 + 0', base: 60, inc: 0 },
  { id: '1+1', label: '1 + 1', base: 60, inc: 1 },
  { id: '2+1', label: '2 + 1', base: 120, inc: 1 },
  { id: '3+0', label: '3 + 0', base: 180, inc: 0 },
  { id: '3+2', label: '3 + 2', base: 180, inc: 2 },
  { id: '5+3', label: '5 + 3', base: 300, inc: 3 },
  { id: '10+0', label: '10 + 0', base: 600, inc: 0 },
  { id: '10+5', label: '10 + 5', base: 600, inc: 5 },
  { id: '15+10', label: '15 + 10', base: 900, inc: 10 },
  { id: '30+0', label: '30 + 0', base: 1800, inc: 0 },
  { id: '30+20', label: '30 + 20', base: 1800, inc: 20 },
  { id: 'none', label: 'No clock', base: 0, inc: 0 },
];

export type Reason = 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'time' | 'resign' | 'botresign';
export interface Result { winner: Color | null; reason: Reason }
export type Pick = 'white' | 'black' | 'random';

const SETUP = 'rooq.play.setup.v1';
const GAME = 'rooq.play.v1';
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Play {
  phase = $state<'setup' | 'playing' | 'over'>('setup');
  // setup
  pick = $state<string>('mara');
  cpu = $state<CpuSetup>({ ...DEFAULT_CPU });
  side = $state<Pick>('white');
  tcId = $state('10+0');
  startFen = $state(STANDARD_FEN);
  // game
  persona = $state.raw<Opponent>(LADDER[6]);
  you = $state<Color>('white');
  tc = $state.raw<TimeControl>(TIME_CONTROLS.find((t) => t.id === "10+0")!);
  gameStart = $state(STANDARD_FEN);
  fens = $state.raw<string[]>([STANDARD_FEN]);
  sans = $state.raw<string[]>([]);
  /** ms left on the mover's clock after each move (for the PGN's clock comments) */
  private clk: number[] = [];
  ucis = $state.raw<string[]>([]);
  clocks = $state({ white: 0, black: 0 });
  stamp = $state(0);
  now = $state(0);
  thinking = $state(false);
  result = $state.raw<Result | null>(null);
  /** best move shown as a hint (UCI), for the position it was asked in */
  hint = $state.raw<{ fen: string; uci: string } | null>(null);
  hinting = $state(false);
  /** the hint shows the whole move (after a second press), not just the piece */
  hintFull = $state(false);
  hints = $state(0);
  /** the CPU setup of the game in progress */
  gameCpu = $state.raw<CpuSetup>({ ...DEFAULT_CPU });
  takebacks = $state(0);
  error = $state('');
  /** ply being viewed while scrolling back; null = live */
  view = $state<number | null>(null);
  orientation = $state<Color>('white');

  private token = 0;
  private raf = 0;
  private book: Book | undefined;
  private lowWin = 0;
  /** the low-time sound has played for your clock this game */
  private lowWarned = false;
  private rng = mulberry32(Date.now() & 0xffffffff);

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(SETUP) ?? '{}');
      if (s.cpu && typeof s.cpu === 'object') { const c = cleanCpu(s.cpu); this.cpu = { ...c, elo: snapLevel(c.elo) }; }
      if (typeof s.pick === 'string' && OLD_LEVELS[s.pick] !== undefined) { this.pick = 'cpu'; this.cpu = { ...this.cpu, elo: OLD_LEVELS[s.pick] }; }
      else if (typeof s.pick === 'string' && opponentById(s.pick)) this.pick = s.pick;
      if (['white', 'black', 'random'].includes(s.side)) this.side = s.side;
      if (TIME_CONTROLS.some((t) => t.id === s.tcId)) this.tcId = s.tcId;
    } catch { /* ignore */ }
    this.restore();
  }

  get timed() { return this.tc.base > 0; }
  get ply() { return this.fens.length - 1; }
  get fen() { return this.fens[this.fens.length - 1]; }
  get turn(): Color { return this.fen.split(' ')[1] === 'b' ? 'black' : 'white'; }
  get running() { return this.phase === 'playing' && this.timed && this.ply >= 2; }
  get standardStart() { return this.gameStart === STANDARD_FEN; }

  remaining(c: Color): number {
    const base = this.clocks[c];
    return this.running && this.turn === c ? Math.max(0, base - (this.now - this.stamp)) : base;
  }

  saveSetup() {
    try { localStorage.setItem(SETUP, JSON.stringify({ pick: this.pick, side: this.side, tcId: this.tcId, cpu: this.cpu })); } catch { /* ignore */ }
  }

  /** Opponent the current setup points at. */
  chosen(): Opponent {
    return this.pick === 'cpu' ? cpu(this.cpu) : opponentById(this.pick) ?? LADDER[6];
  }

  get engine() { return isEngine(this.persona); }

  /** Warm up whatever the current pick needs. */
  preload() {
    const p = this.chosen();
    if (isEngine(p)) void stockfish().ready.catch(() => {});
    else void brain.load().catch(() => {});
  }

  /** Start from a position (Play this out). */
  fromPosition(fen: string, side: Color) {
    this.startFen = fen;
    this.side = side;
    this.phase = 'setup';
  }

  /**
   * An endgame or mate pattern: straight into a game against the CPU at Max (the best defence), from the position, with
   * your time control; your saved opponent and CPU setup stay as they were.
   */
  practiseMax(fen: string, side: Color) {
    const keep = { pick: this.pick, cpu: this.cpu };
    this.fromPosition(fen, side);
    this.pick = 'cpu';
    this.cpu = { ...this.cpu, elo: 0 };
    void this.start();
    this.pick = keep.pick;
    this.cpu = keep.cpu;
    this.saveSetup();
  }

  clearPosition() { this.startFen = STANDARD_FEN; }

  /** what stops a game from the chosen start position ('' = nothing) */
  get startProblem(): string { return positionProblem(this.startFen); }

  async start() {
    // nothing Stockfish cannot take reaches it: the setup shows why instead
    if (this.startProblem) { this.error = this.startProblem; return; }
    this.saveSetup();
    this.token++;
    this.persona = this.chosen();
    this.gameCpu = { ...this.cpu };
    this.tc = TIME_CONTROLS.find((t) => t.id === this.tcId) ?? TIME_CONTROLS.find((t) => t.id === "10+0")!;
    this.you = this.side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : this.side;
    this.orientation = this.you;
    this.gameStart = this.startFen;
    this.fens = [this.startFen];
    this.sans = [];
    this.ucis = [];
    this.clk = [];
    this.clocks = { white: this.tc.base * 1000, black: this.tc.base * 1000 };
    this.result = null;
    this.hint = null;
    this.hints = 0;
    this.takebacks = 0;
    this.view = null;
    this.error = '';
    this.lowWin = 0;
    this.lowWarned = false;
    this.thinking = false;
    this.phase = 'playing';
    this.book = undefined;
    this.stamp = this.now = performance.now();
    this.persist();
    this.loop();
    if (this.standardStart && !this.engine) this.loadBook();
    this.preloadCurrent();
    playSound('start');
    if (this.turn !== this.you) void this.botTurn();
  }

  private loadBook() {
    fetch(B + 'bots/book-' + this.persona.band + '.json').then((r) => (r.ok ? r.json() : null)).then((d: BookData | null) => { if (d) this.book = new Book(d); }).catch(() => {});
  }

  private preloadCurrent() {
    if (this.engine) void stockfish().ready.catch(() => {});
    else void brain.load().catch(() => {});
  }

  private loop() {
    cancelAnimationFrame(this.raf);
    const tick = () => {
      if (this.phase !== 'playing') return;
      this.now = performance.now();
      if (this.running && this.remaining(this.turn) <= 0) this.timeout(this.turn);
      else {
        // one warning when your clock runs low: 10% of the starting time, at least 10 s and at most 30 s
        if (this.running && !this.lowWarned && this.turn === this.you && this.remaining(this.you) <= Math.min(30_000, Math.max(10_000, this.tc.base * 100))) {
          this.lowWarned = true;
          playSound('lowtime');
        }
        this.raf = requestAnimationFrame(tick);
      }
    };
    this.raf = requestAnimationFrame(tick);
  }

  private timeout(c: Color) {
    this.clocks[c] = 0;
    // the opponent cannot win with a bare king (or king and one minor)
    const pos = Position.fromFen(this.fen);
    const winner = other(c);
    const canMate = hasMatingMaterial(pos, winner);
    this.finish({ winner: canMate ? winner : null, reason: 'time' });
  }

  /** Apply a legal move (UCI). Returns false when illegal. */
  private apply(uci: string): boolean {
    const r = this.applyInner(uci);
    // a mating move sounds like a check; the result sound comes from finish()
    if (r) { const s = soundForSan(this.sans.at(-1) ?? ''); playSound(s === 'end' ? 'check' : s); }
    return r;
  }

  private applyInner(uci: string): boolean {
    const pos = Position.fromFen(this.fen);
    const code = pos.legalCodes().find((c) => pos.uci(c) === uci);
    if (code === undefined) return false;
    const san = sanOf(pos, code);
    const mover = this.turn;
    const t = performance.now();
    if (this.running) {
      this.clocks[mover] = Math.max(0, this.clocks[mover] - (t - this.stamp)) + this.tc.inc * 1000;
    }
    pos.make(code);
    this.fens = [...this.fens, pos.fen()];
    this.sans = [...this.sans, san];
    this.ucis = [...this.ucis, uci];
    this.clk = [...this.clk.slice(0, this.sans.length - 1), this.clocks[mover]];
    logEv('move', { game: 'bot', ply: this.ucis.length, uci, by: mover === this.you ? 'you' : 'bot', clock: Math.round(this.clocks[mover]) });
    this.stamp = this.now = t;
    this.view = null;
    this.hint = null;
    this.checkEnd(pos);
    this.persist();
    return true;
  }

  private checkEnd(pos: Position) {
    if (!pos.legalCodes().length) {
      this.finish(pos.inCheck() ? { winner: other(pos.toMove), reason: 'checkmate' } : { winner: null, reason: 'stalemate' });
    } else if (pos.isInsufficientMaterial()) this.finish({ winner: null, reason: 'material' });
    else if (pos.halfmove >= 100) this.finish({ winner: null, reason: 'fifty' });
    else {
      const key = (f: string) => f.split(' ').slice(0, 4).join(' ');
      const k = key(this.fen);
      if (this.fens.filter((f) => key(f) === k).length >= 3) this.finish({ winner: null, reason: 'repetition' });
    }
  }

  userMove(uci: string): boolean {
    if (this.phase !== 'playing' || this.turn !== this.you || this.view !== null) return false;
    if (!this.apply(uci)) return false;
    if (this.phase === 'playing') void this.botTurn();
    return true;
  }

  private async botTurn() {
    const token = ++this.token;
    this.thinking = true;
    const t0 = performance.now();
    try {
      if (isEngine(this.persona)) { await this.engineTurn(token, t0); return; }
      const style = styleOf(this.persona, brain.model.id);
      const fen = this.fen;
      const bot = this.turn;
      const mv = await botMove(this.persona, style, {
        fen,
        history: this.fens.slice(0, -1).slice(-8),
        sans: this.standardStart ? this.sans : undefined,
        ply: this.ply,
        oppoElo: this.persona.band,
        clockMs: this.timed ? this.remaining(bot) : undefined,
        incMs: this.tc.inc * 1000,
        baseMs: this.tc.base * 1000,
      }, this.rng, (i) => brain.predict(i), this.book);
      if (token !== this.token || this.phase !== 'playing') return;
      const wait = mv.thinkMs - (performance.now() - t0);
      if (wait > 0) await sleep(wait);
      if (token !== this.token || this.phase !== 'playing' || this.fen !== fen) return;
      // hopeless positions: stronger bots resign like people do
      if (mv.win !== undefined && this.persona.band >= 1000) {
        this.lowWin = mv.win < 0.04 ? this.lowWin + 1 : 0;
        if (this.lowWin >= 4) { this.thinking = false; this.finish({ winner: this.you, reason: 'botresign' }); return; }
      }
      this.apply(mv.uci);
    } catch (e) {
      if (token === this.token) { this.error = 'The bot could not find a move here.'; logEv('bot-failed', { fen: this.fen, msg: String((e as Error)?.message ?? e) }); }
    } finally {
      if (token === this.token) this.thinking = false;
    }
  }

  private async engineTurn(token: number, t0: number) {
    const p = this.persona as Opponent;
    const spec = p.engine!;
    const fen = this.fen;
    const bot = this.turn;
    let nodes = spec.nodes;
    if (this.timed) {
      // keep the engine inside its clock: about 300 nodes per ms of budget
      const budget = this.remaining(bot) / 30 + this.tc.inc * 800;
      nodes = Math.min(nodes, Math.max(2000, Math.round(budget * 300)));
    }
    let r;
    try {
      r = await stockfish().analyse({ startFen: this.gameStart, moves: this.ucis, nodes, multipv: spec.style === 'balanced' ? 1 : 3, options: uciOptions(spec) });
    } catch (e) {
      sf?.terminate();
      sf = null;
      throw e;
    }
    if (token !== this.token || this.phase !== 'playing' || this.fen !== fen) return;
    const [lo, hi] = spec.pause;
    const wait = lo + this.rng() * (hi - lo) - (performance.now() - t0);
    if (wait > 0) await sleep(wait);
    if (token !== this.token || this.phase !== 'playing' || this.fen !== fen) return;
    // the CPU never resigns: it plays on to mate, stalemate or a draw rule (the bots, which play like people, still do)
    const pick = spec.style === 'balanced' ? r.bestmove : styled(fen, r.lines, r.bestmove, spec.style);
    if (!pick || !this.apply(pick)) throw new Error('no move');
  }

  retryBot() {
    this.error = '';
    if (this.phase === 'playing' && this.turn !== this.you) void this.botTurn();
  }

  canTakeback(): boolean {
    if (this.phase !== 'playing') return false;
    const userPlies = this.turn === this.you ? 2 : 1;
    return this.ply >= userPlies && (this.turn !== this.you || this.ply >= 2);
  }

  takeback() {
    if (!this.canTakeback()) return;
    this.token++;
    this.thinking = false;
    const n = this.turn === this.you ? 2 : 1;
    this.fens = this.fens.slice(0, -n);
    this.sans = this.sans.slice(0, -n);
    this.ucis = this.ucis.slice(0, -n);
    this.clk = this.clk.slice(0, this.sans.length);
    this.hint = null;
    this.takebacks++;
    this.stamp = this.now = performance.now();
    this.view = null;
    this.persist();
  }

  /** true once you have made a move in this game (before that, resigning is an abort) */
  get youMoved(): boolean {
    const startBlack = this.gameStart.split(' ')[1] === 'b';
    const youFirst = (this.you === 'black') === startBlack;
    return this.sans.length >= (youFirst ? 1 : 2);
  }

  resign() {
    if (this.phase !== 'playing') return;
    if (!this.youMoved) { this.abort(); return; }
    this.finish({ winner: other(this.you), reason: 'resign' });
  }

  /** Cancel the game: nothing is kept, back to the setup. */
  abort() {
    if (this.phase !== 'playing') return;
    this.token++;
    this.thinking = false;
    this.hint = null;
    cancelAnimationFrame(this.raf);
    this.result = null;
    this.phase = 'setup';
    this.persist();
  }

  /** The best move for you here, from the full-strength engine. */
  async showHint() {
    if (this.phase !== 'playing' || this.turn !== this.you || this.view !== null || this.hinting) return;
    const fen = this.fen;
    // first press: the piece to move; second press: the whole move
    if (this.hint?.fen === fen) { this.hintFull = true; return; }
    this.hinting = true;
    try {
      const r = await stockfish().analyse({ startFen: this.gameStart, moves: this.ucis, nodes: 250_000, multipv: 1, options: { 'UCI_LimitStrength': 'false', 'Skill Level': '20' } });
      if (this.fen === fen && this.phase === 'playing' && r.bestmove) { this.hint = { fen, uci: r.bestmove }; this.hintFull = false; this.hints++; }
    } catch {
      sf?.terminate();
      sf = null;
    } finally {
      this.hinting = false;
    }
  }

  private finish(r: Result) {
    this.token++;
    this.thinking = false;
    cancelAnimationFrame(this.raf);
    if (this.running) {
      const t = performance.now();
      this.clocks[this.turn] = Math.max(0, this.clocks[this.turn] - (t - this.stamp));
    }
    this.result = r;
    this.phase = 'over';
    playSound(r.winner === null ? 'draw' : r.winner === this.you ? 'win' : 'lose');
    // games that never really started do not count
    if (this.ply >= 2 || r.reason === 'checkmate') {
      const score = r.winner === null ? 0.5 : r.winner === this.you ? 1 : 0;
      const res = r.winner === null ? '1/2-1/2' : r.winner === 'white' ? '1-0' : '0-1';
      history.add({
        id: Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
        at: Date.now(), opp: this.persona.id, oppName: this.persona.name, oppRating: this.persona.band, engine: this.engine,
        you: this.you, result: res, outcome: score === 1 ? 'win' : score === 0 ? 'loss' : 'draw', reason: this.reasonText(),
        tc: this.timed ? this.tc.label : '', moves: Math.ceil(this.sans.length / 2), pgn: this.pgn(), fen: this.fen,
      });
      daily.act('game');
    }
    this.persist();
  }

  newGame() {
    this.token++;
    this.phase = 'setup';
    this.result = null;
    this.persist();
  }

  resultText(): string {
    const r = this.result;
    if (!r) return '';
    if (r.winner === null) return 'Draw';
    return r.winner === this.you ? 'You won' : this.persona.name + ' won';
  }

  reasonText(): string {
    const r = this.result;
    if (!r) return '';
    return {
      checkmate: 'Checkmate', stalemate: 'Stalemate', repetition: 'Threefold repetition', fifty: '50-move rule',
      material: 'Not enough material', time: r.winner ? 'On time' : 'Time out, not enough material to win',
      resign: 'You resigned', botresign: this.persona.name + ' resigned',
    }[r.reason];
  }

  /** PGN for review. */
  pgn(): string {
    const bot = this.persona.name;
    const me = settings.displayName;
    const botElo = this.persona.band >= 3300 ? '' : String(this.persona.band);
    const res = !this.result ? '*' : this.result.winner === null ? '1/2-1/2' : this.result.winner === 'white' ? '1-0' : '0-1';
    const d = new Date();
    const h: [string, string][] = [
      ['Event', 'Rooq bot game'], ['Site', 'rooq.sayer.dev'],
      ['Date', d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0')],
      ['White', this.you === 'white' ? me : bot], ['Black', this.you === 'black' ? me : bot],
      ['Result', res],
      ...(botElo ? [[this.you === 'white' ? 'BlackElo' : 'WhiteElo', botElo] as [string, string]] : []),
      ['TimeControl', this.timed ? this.tc.base + '+' + this.tc.inc : '-'],
    ];
    if (!this.standardStart) h.push(['SetUp', '1'], ['FEN', this.gameStart]);
    const startBlack = this.gameStart.split(' ')[1] === 'b';
    const startNo = +(this.gameStart.split(' ')[5] ?? 1);
    let body = '';
    this.sans.forEach((s, i) => {
      const plyAbs = i + (startBlack ? 1 : 0);
      const no = startNo + Math.floor(plyAbs / 2);
      if (plyAbs % 2 === 0) body += no + '. ';
      else if (i === 0) body += no + '... ';
      body += s + ' ';
      // the clock after each move, as lichess and Chess.com write it, so the review can see time trouble
      const left = this.timed ? this.clk[i] : undefined;
      if (left !== undefined) { const t = Math.max(0, Math.round(left / 1000)); body += '{ [%clk ' + Math.floor(t / 3600) + ':' + String(Math.floor((t % 3600) / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') + '] } '; }
    });
    return h.map(([k, v]) => '[' + k + ' "' + v.replace(/"/g, "'") + '"]').join('\n') + '\n\n' + body + res;
  }

  private persist() {
    try {
      if (this.phase === 'setup') { localStorage.removeItem(GAME); return; }
      localStorage.setItem(GAME, JSON.stringify({
        persona: this.persona.id, cpu: this.persona.id === 'cpu' ? this.gameCpu : undefined, you: this.you, tc: this.tc.id, start: this.gameStart, ucis: this.ucis,
        clocks: this.clocks, phase: this.phase, result: this.result, takebacks: this.takebacks, clk: this.clk,
      }));
    } catch { /* ignore */ }
  }

  private restore() {
    try {
      const s = JSON.parse(localStorage.getItem(GAME) ?? 'null');
      if (!s) return;
      const old = OLD_LEVELS[s.persona];
      const gc = s.persona === 'cpu' ? cleanCpu(s.cpu ?? {}) : old !== undefined ? { ...DEFAULT_CPU, elo: old } : null;
      const persona = gc ? cpu(gc) : opponentById(s.persona);
      if (gc) this.gameCpu = gc;
      const tc = TIME_CONTROLS.find((t) => t.id === s.tc);
      if (!persona || !tc) return;
      this.persona = persona; this.you = s.you === 'black' ? 'black' : 'white'; this.orientation = this.you;
      this.tc = tc; this.gameStart = s.start ?? STANDARD_FEN;
      const pos = Position.fromFen(this.gameStart);
      const fens = [pos.fen()], sans: string[] = [], ucis: string[] = [];
      for (const u of s.ucis ?? []) {
        const code = pos.legalCodes().find((c) => pos.uci(c) === u);
        if (code === undefined) break;
        sans.push(sanOf(pos, code)); pos.make(code); fens.push(pos.fen()); ucis.push(u);
      }
      this.fens = fens; this.sans = sans; this.ucis = ucis;
      this.clk = Array.isArray(s.clk) ? s.clk.slice(0, sans.length) : [];
      this.clocks = s.clocks ?? { white: 0, black: 0 };
      this.result = s.result ?? null; this.takebacks = s.takebacks ?? 0;
      this.phase = s.phase === 'over' ? 'over' : 'playing';
      this.stamp = this.now = performance.now();
    } catch { /* ignore */ }
  }

  /** Called when the play page shows: resume the clock and the bot after a reload. */
  resume() {
    if (this.phase !== 'playing') return;
    this.stamp = this.now = performance.now();
    this.loop();
    if (this.standardStart && !this.book && !this.engine) this.loadBook();
    if (this.turn !== this.you && !this.thinking) void this.botTurn();
  }

  pause() {
    cancelAnimationFrame(this.raf);
    this.token++;
    this.thinking = false;
    if (this.running) this.clocks[this.turn] = this.remaining(this.turn);
    this.persist();
  }
}

function hasMatingMaterial(pos: Position, c: Color): boolean {
  let minors = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.pieceAt(sq);
    if (!p || p.color !== c || p.role === 'king') continue;
    if (p.role === 'pawn' || p.role === 'rook' || p.role === 'queen') return true;
    minors++;
  }
  return minors >= 2;
}

export const play = new Play();

function cleanCpu(s: Partial<CpuSetup>): CpuSetup {
  const elo = typeof s.elo === 'number' && (s.elo === 0 || (s.elo >= CPU_MIN && s.elo <= CPU_MAX)) ? Math.round(s.elo / 100) * 100 : DEFAULT_CPU.elo;
  const think = THINK.some((t) => t.id === s.think) ? s.think! : DEFAULT_CPU.think;
  const style = STYLES.some((t) => t.id === s.style) ? s.style! : DEFAULT_CPU.style;
  return { elo, think, style };
}

/**
 * A style picks among the engine's lines that score close to the move it chose:
 * aggressive likes checks, captures and moves into the other half; solid likes quiet moves.
 */
function styled(fen: string, lines: { pv: string[]; score: { cp?: number; mate?: number } }[], best: string | undefined, style: 'aggressive' | 'solid'): string | undefined {
  const val = (s: { cp?: number; mate?: number }) => (s.mate !== undefined ? (s.mate > 0 ? 100000 - s.mate : -100000 - s.mate) : s.cp ?? 0);
  const bestLine = lines.find((l) => l.pv[0] === best) ?? lines[0];
  if (!bestLine) return best;
  if (bestLine.score.mate !== undefined) return best;
  const ref = val(bestLine.score);
  const pos = Position.fromFen(fen);
  const white = pos.toMove === 'white';
  let pick = best, top = -Infinity;
  for (const l of lines) {
    const mv = l.pv[0];
    if (!mv || Math.abs(val(l.score) - ref) > 35) continue;
    const code = pos.legalCodes().find((c) => pos.uci(c) === mv);
    if (code === undefined) continue;
    const san = sanOf(pos, code);
    const capture = san.includes('x'), check = /[+#]/.test(san);
    const rank = +mv[3];
    const forward = white ? rank >= 5 : rank <= 4;
    let bonus = 0;
    if (style === 'aggressive') bonus = (check ? 30 : 0) + (capture ? 20 : 0) + (forward ? 10 : 0);
    else bonus = (!capture && !check ? 20 : 0) + (!forward ? 8 : 0);
    const s = val(l.score) + bonus;
    if (s > top) { top = s; pick = mv; }
  }
  return pick;
}
