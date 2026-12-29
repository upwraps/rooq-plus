/** One online game as this browser sees it: the socket, the server's state, local clocks, offers and messages. */
import { Position, STANDARD_FEN, sanOf, type Color } from '@rooq/rules';
import { logEv } from '../log';
import { SAY, type ServerMsg, type StateMsg, type Reason } from '@rooq/online/protocol';
import { guest, wsUrl } from './guest.svelte';
import { history } from '../history.svelte';
import { loop as daily } from '../loop/loop.svelte';
import { playSound, soundForSan } from '../sound';

export type Conn = 'connecting' | 'open' | 'lost' | 'gone';
export interface Said { from: Color; text: string; at: number }

const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

/** a move's sound; a mate sounds like a check (the end sound follows with the result) */
function moveSound(san: string | undefined) {
  if (!san) return;
  const s = soundForSan(san);
  playSound(s === 'end' ? 'check' : s);
}

export class OnlineRoom {
  readonly code: string;
  readonly watch: boolean;
  s = $state.raw<StateMsg | null>(null);
  conn = $state<Conn>('connecting');
  error = $state('');
  said = $state.raw<Said[]>([]);
  /** a move of yours on its way to the server */
  sent = $state<string | null>(null);
  /** your clock as it stood when you moved, until the server answers */
  frozen = $state<number | null>(null);
  now = $state(0);
  view = $state<number | null>(null);
  orientation = $state<Color>('white');
  private recvAt = 0;
  private rtt = 0;
  private pingAt = 0;
  private ws: WebSocket | null = null;
  private tries = 0;
  private timer = 0;
  private pinger = 0;
  private raf = 0;
  private errTimer = 0;
  private closed = false;
  private lastN = 0;
  /** the game number whose low-time sound has played */
  private lowN = 0;

  constructor(code: string, watch = false) {
    this.code = code;
    this.watch = watch;
  }

  start() {
    this.closed = false;
    this.connect();
    const tick = () => { this.now = performance.now(); this.lowTime(); this.raf = requestAnimationFrame(tick); };
    tick();
    this.pinger = window.setInterval(() => this.ping(), 2500);
  }

  stop() {
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.pinger);
    cancelAnimationFrame(this.raf);
    try { this.ws?.close(1000); } catch { /* closed */ }
    this.ws = null;
  }

  private connect() {
    if (this.closed) return;
    this.conn = this.s ? 'lost' : 'connecting';
    const ws = new WebSocket(wsUrl('room/' + this.code + (this.watch ? '?watch=1' : '')));
    this.ws = ws;
    logEv('ws-connect', { code: this.code, watch: this.watch, tries: this.tries });
    ws.onopen = () => {
      logEv('ws-open', { code: this.code });
      this.tries = 0;
      ws.send(JSON.stringify({ t: 'hello', key: guest.key, name: guest.name }));
      this.ping();
    };
    ws.onmessage = (e) => this.onMessage(String(e.data));
    ws.onerror = () => logEv('ws-error', { code: this.code });
    ws.onclose = (ev) => {
      logEv('ws-close', { code: this.code, closeCode: ev.code, reason: ev.reason, clean: ev.wasClean, mine: this.ws === ws });
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.closed || this.conn === 'gone') return;
      this.conn = this.s ? 'lost' : 'connecting';
      this.sent = null;
      this.frozen = null;
      const wait = Math.min(5000, 400 * 2 ** this.tries++);
      this.timer = window.setTimeout(() => this.connect(), wait);
    };
  }

  private ping() {
    if (this.ws?.readyState !== 1) return;
    this.pingAt = performance.now();
    this.ws.send('ping');
  }

  private onMessage(data: string) {
    if (data === 'pong') {
      const r = performance.now() - this.pingAt;
      this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r;
      return;
    }
    let m: ServerMsg;
    try { m = JSON.parse(data); } catch { return; }
    logEv('ws-in', m.t === 'state' ? { t: m.t, code: this.code, n: m.n, status: m.status, ply: m.ucis.length, last: m.ucis.at(-1), clocks: m.clocks } : m.t === 'err' ? { t: m.t, msg: m.msg } : { t: m.t });
    if (m.t === 'state') {
      const first = !this.s || this.s.n !== m.n;
      const prev = this.s;
      this.s = m;
      this.recvAt = performance.now();
      this.conn = 'open';
      this.sent = null;
      this.frozen = null;
      if (first) {
        this.orientation = m.you === 'black' ? 'black' : 'white';
        this.view = null;
        if (this.lastN && this.lastN !== m.n) this.said = [];
        this.lastN = m.n;
      }
      if (this.view !== null && this.view >= m.ucis.length) this.view = null;
      this.sounds(prev, m);
      this.keep();
    } else if (m.t === 'say') {
      this.said = [...this.said, { from: m.from, text: SAY[m.id] ?? '', at: Date.now() }].slice(-4);
    } else if (m.t === 'err') {
      this.error = m.msg;
      clearTimeout(this.errTimer);
      this.errTimer = window.setTimeout(() => (this.error = ''), 4000);
    } else if (m.t === 'gone') {
      this.conn = 'gone';
    }
  }

  private send(m: object) {
    const t = (m as { t?: string }).t;
    if (this.ws?.readyState !== 1) { logEv('ws-send-dropped', { t, state: this.ws?.readyState ?? -1 }); return false; }
    logEv('ws-out', t === 'move' ? { ...(m as Record<string, unknown>) } : { t, a: (m as { a?: string }).a });
    this.ws.send(JSON.stringify(m));
    return true;
  }

  get you(): Color | null { return this.s && this.s.you !== 'watch' ? this.s.you : null; }
  get opp(): Color | null { const y = this.you; return y ? other(y) : null; }
  get playing(): boolean { return this.s?.status === 'playing'; }
  /** the moves on the board: the server's, and yours on its way */
  get ucis(): string[] { const u = this.s?.ucis ?? []; return this.sent ? [...u, this.sent] : u; }
  get ply(): number { return this.ucis.length; }
  get turn(): Color { return this.ply % 2 === 0 ? 'white' : 'black'; }

  /** fens and sans for every ply, from the start */
  line = $derived.by(() => {
    const pos = Position.fromFen(STANDARD_FEN);
    const fens = [pos.fen()], sans: string[] = [];
    for (const u of this.ucis) {
      const code = pos.legalCodes().find((c) => pos.uci(c) === u);
      if (code === undefined) break;
      sans.push(sanOf(pos, code));
      pos.make(code);
      fens.push(pos.fen());
    }
    return { fens, sans };
  });

  /** a side's clock now, ms */
  remaining(c: Color): number {
    const s = this.s;
    if (!s) return 0;
    if (c === this.you && this.frozen !== null) return this.frozen;
    const turn: Color = s.ucis.length % 2 === 0 ? 'white' : 'black';
    if (!s.running || turn !== c) return s.clocks[c];
    const spent = s.elapsed + (this.now - this.recvAt);
    // the opponent's clock waits for the lag the server will likely give back, so it never jumps up
    const wait = c === this.you ? 0 : s.comp;
    return s.clocks[c] - Math.max(0, spent - wait);
  }

  /** seconds left to claim, or 0 when you may */
  claimLeft(): number | null {
    const c = this.s?.claimIn;
    if (c === null || c === undefined) return null;
    return Math.max(0, c - (this.now - this.recvAt));
  }
  firstLeft(): number | null {
    const f = this.s?.firstIn;
    if (f === null || f === undefined) return null;
    return Math.max(0, f - (this.now - this.recvAt));
  }

  move(uci: string): boolean {
    const s = this.s;
    if (!s || s.status !== 'playing' || !this.you || this.sent || this.turn !== this.you) return false;
    const mine = this.remaining(this.you);
    if (!this.send({ t: 'move', uci, ply: s.ucis.length, lag: Math.round(this.rtt / 2) })) return false;
    this.sent = uci;
    if (s.running) this.frozen = mine;
    moveSound(this.line.sans.at(-1));
    return true;
  }

  /** the sounds a new state brings: the opponent's move (yours sounded when you made it), the start and the end, and a
   * notice when the opponent arrives or offers something */
  private sounds(prev: StateMsg | null, m: StateMsg) {
    const you = m.you === 'white' || m.you === 'black' ? m.you : null;
    const same = !!prev && prev.n === m.n;
    let told = false;
    if (same && you) {
      const opp = other(you);
      if (!prev.players[opp] && m.players[opp]) told = true;
      for (const k of ['draw', 'takeback', 'rematch'] as const) if (m.offers[k] === opp && prev.offers[k] !== opp) told = true;
      if (told) playSound('notify');
    }
    if (m.status === 'playing' && !m.ucis.length && (!same || prev.status !== 'playing') && !told) playSound('start');
    if (same && m.ucis.length > prev.ucis.length) {
      const by: Color = m.ucis.length % 2 === 1 ? 'white' : 'black';
      if (by !== you) moveSound(this.line.sans[m.ucis.length - 1]);
    }
    if (same && prev.status === 'playing' && m.status === 'over' && m.result) {
      const w = m.result.winner;
      playSound(w === null ? 'draw' : !you ? 'end' : w === you ? 'win' : 'lose');
    }
  }

  /** one warning when your clock runs low: 10% of the starting time, at least 10 s and at most 30 s */
  private lowTime() {
    const s = this.s, you = this.you;
    if (!s || !you || s.status !== 'playing' || !s.running || !s.tc.base || this.lowN === s.n || this.turn !== you) return;
    if (this.remaining(you) <= Math.min(30_000, Math.max(10_000, s.tc.base * 100))) {
      this.lowN = s.n;
      playSound('lowtime');
    }
  }

  act(t: 'draw' | 'takeback' | 'rematch', a: 'offer' | 'accept' | 'decline') { this.send({ t, a }); }
  resign() { this.send({ t: 'resign' }); }
  abort() { this.send({ t: 'abort' }); }
  claim(a: 'win' | 'draw') { this.send({ t: 'claim', a }); }
  say(id: string) { this.send({ t: 'say', id }); }
  rename(name: string) { this.send({ t: 'name', name }); }
  /** the local clock reached zero: ask the server to look */
  flag() { this.send({ t: 'flag' }); }

  name(c: Color): string { return this.s?.players[c]?.name ?? (c === 'white' ? 'White' : 'Black'); }

  resultText(): string {
    const r = this.s?.result;
    if (!r) return '';
    if (this.s?.status === 'aborted') return 'Game aborted';
    if (r.winner === null) return 'Draw';
    return r.winner === this.you ? 'You won' : this.name(r.winner) + ' won';
  }

  reasonText(): string {
    const r = this.s?.result;
    if (!r) return '';
    const loser = r.winner ? other(r.winner) : null;
    const who = (c: Color | null) => (c && c === this.you ? 'You' : c ? this.name(c) : '');
    const map: Record<Reason, string> = {
      checkmate: 'Checkmate', stalemate: 'Stalemate', repetition: 'Threefold repetition', fifty: '50-move rule',
      material: 'Not enough material', time: r.winner ? 'On time' : 'Time out, not enough material to win',
      resign: who(loser) + ' resigned', agreed: 'Draw agreed', abort: 'Called off before the second move',
      nostart: 'No first move in time', left: who(loser) + ' left the game', leftdraw: 'Called a draw after a player left',
    };
    return map[r.reason];
  }

  pgn(): string {
    const s = this.s!;
    const res = !s.result || s.status === 'aborted' ? '*' : s.result.winner === null ? '1/2-1/2' : s.result.winner === 'white' ? '1-0' : '0-1';
    const d = new Date();
    const h: [string, string][] = [
      ['Event', 'Rooq online game'], ['Site', 'rooq.sayer.dev/online/' + s.code],
      ['Date', d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0')],
      ['Round', String(s.n)], ['White', this.name('white')], ['Black', this.name('black')], ['Result', res],
      ['TimeControl', s.tc.base ? s.tc.base + '+' + s.tc.inc : '-'], ['Termination', this.reasonText()],
    ];
    let body = '';
    this.line.sans.forEach((san, i) => {
      if (i % 2 === 0) body += i / 2 + 1 + '. ';
      body += san + ' ';
      const left = s.tc.base ? s.clk[i] : undefined;
      if (left !== undefined) {
        const t = Math.max(0, Math.round(left / 100) / 10);
        body += '{ [%clk ' + Math.floor(t / 3600) + ':' + String(Math.floor((t % 3600) / 60)).padStart(2, '0') + ':' + (t % 60 < 10 ? '0' : '') + (t % 60).toFixed(1).replace(/\.0$/, '') + '] } ';
      }
    });
    return h.map(([k, v]) => '[' + k + ' "' + v.replace(/"/g, "'") + '"]').join('\n') + '\n\n' + body + res;
  }

  /** a finished game goes into your games once, like a bot game */
  private keep() {
    const s = this.s;
    if (!s || s.status !== 'over' || !this.you || !s.result) return;
    const id = 'online-' + s.code + '-' + s.n;
    if (history.games.some((g) => g.id === id)) return;
    const w = s.result.winner;
    const opp = other(this.you);
    history.add({
      id, at: Date.now(), opp: 'online', oppName: this.name(opp), oppRating: 0, engine: false, you: this.you,
      result: w === null ? '1/2-1/2' : w === 'white' ? '1-0' : '0-1', outcome: w === null ? 'draw' : w === this.you ? 'win' : 'loss',
      reason: this.reasonText(), tc: s.tc.base ? s.tc.label : '', moves: Math.ceil(s.ucis.length / 2), pgn: this.pgn(), fen: this.line.fens.at(-1),
    });
    daily.act('game');
  }
}
