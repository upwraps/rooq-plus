/** One Sandbox game: hibernating WebSockets round the plain rules in sandbox.ts. Stored before it is told to anyone. */
import { DurableObject } from 'cloudflare:workers';
import { CODE_RE, KEY_RE, MAX_MSG } from './protocol';
import { createSandbox, Table, type Offer, type SandboxGame } from './sandbox';
import type { Side } from '../../web/src/lib/sandbox/engine';
import { errFields, gid, line, type Fields } from './trace';

interface Att { key: string | null; n: number; k: number; win: number; count: number }
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const OFFERS: Offer[] = ['draw', 'takeback', 'rematch'];

export class SandboxRoom extends DurableObject {
  private tb: Table | null | undefined;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  private log(ev: string, data: Fields = {}) { const l = line('sandbox', this.tb?.g.code, ev, data); if (ev === 'error') console.error(l); else console.log(l); }
  private async load(): Promise<Table | null> {
    if (this.tb === undefined) { const g = await this.ctx.storage.get<SandboxGame>('game'); this.tb = g ? new Table(g) : null; }
    return this.tb;
  }
  private async save() { if (!this.tb) return; await this.ctx.storage.put('game', this.tb.g); await this.ctx.storage.setAlarm(Math.max(this.tb.due(), Date.now() + 1000)); }
  private send(ws: WebSocket, m: unknown) { try { ws.send(JSON.stringify(m)); } catch { /* closed */ } }
  private open(except?: WebSocket) { return this.ctx.getWebSockets().filter((w) => w !== except && w.readyState === 1); }
  /** tell both sides; each page is sent only what it does not have yet */
  private tell(except?: WebSocket) {
    const t = this.tb;
    if (!t) return;
    const now = Date.now();
    for (const w of this.open(except)) {
      const a = w.deserializeAttachment() as Att, c = t.seat(a.key);
      if (c === null) continue;
      this.send(w, t.view(c, a, now));
      a.n = t.g.n; a.k = t.states.length;
      w.serializeAttachment(a);
    }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      if (await this.load()) return json({ error: 'taken' }, 409);
      const b = (await req.json()) as { code: string; variant: string; rules?: unknown; color?: string; key: string; name?: string };
      if (!CODE_RE.test(b.code)) return json({ error: 'bad' }, 400);
      const g = createSandbox({ ...b, rules: b.rules, color: b.color, name: b.name, now: Date.now() });
      if (!g) return json({ error: 'These rules cannot be played online.' }, 400);
      this.tb = new Table(g);
      this.log('created', { variant: g.variant, g: gid(b.key) });
      await this.save();
      return json({ ok: true }, 201);
    }
    if (url.pathname === '/peek') { const t = await this.load(); return t ? json({ status: t.g.status, variant: t.g.variant }) : json({ error: 'none' }, 404); }
    if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'websocket only' }, 426);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ key: null, n: 0, k: 0, win: 0, count: 0 } satisfies Att);
    if (!(await this.load())) { this.send(pair[1], { t: 'gone' }); pair[1].close(4404, 'No such game'); }
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    try { await this.onMessage(ws, raw); } catch (e) { this.log('error', errFields(e)); throw e; }
  }
  private async onMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    const now = Date.now(), a = ws.deserializeAttachment() as Att;
    if (now - a.win > 1000) { a.win = now; a.count = 0; }
    a.count++;
    ws.serializeAttachment(a);
    if (a.count > 20) { if (a.count > 60) ws.close(1008, 'Too many messages'); return; }
    let m: Record<string, unknown>;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const t = await this.load();
    if (!t) { this.send(ws, { t: 'gone' }); ws.close(4404, 'No such game'); return; }
    if (m.t === 'hello') {
      if (typeof m.key !== 'string' || !KEY_RE.test(m.key)) return;
      const c = t.join(m.key, m.name, now);
      if (c === null) { this.send(ws, { t: 'full' }); return; }
      a.key = m.key; a.n = 0; a.k = 0;
      ws.serializeAttachment(a);
      this.log('join', { g: gid(m.key), seat: c, status: t.g.status });
      await this.save();
      this.tell();
      return;
    }
    const c = t.seat(a.key);
    if (c === null) return;
    let err: string | null;
    const before = t.g.status;
    if (m.t === 'move') err = t.move(c, m.m, m.at, now);
    else if (m.t === 'resign') err = t.resign(c, now);
    else if (m.t === 'claim') err = t.claim(c, now);
    else if (m.t === 'offer' && OFFERS.includes(m.k as Offer)) { const len = t.states.length; err = t.offer(c, m.k as Offer, m.a, now); if (t.states.length < len) this.forget(t.states.length); }
    else return;
    if (err) {
      // the page and the server disagree: send the whole game again
      this.log('reject', { reason: err, t: String(m.t), seat: c });
      const b = ws.deserializeAttachment() as Att;
      b.k = 0; ws.serializeAttachment(b);
      this.send(ws, { t: 'err', msg: err });
      this.tell();
      return;
    }
    if (before !== t.g.status) this.log('status', { from: before, to: t.g.status, variant: t.g.variant, moves: t.g.moves.length });
    await this.save();
    this.tell();
  }
  /** after a takeback every page has to drop the positions past it */
  private forget(k: number) { for (const w of this.open()) { const a = w.deserializeAttachment() as Att; a.k = Math.min(a.k, k - 1); w.serializeAttachment(a); } }

  private async gone(ws: WebSocket) {
    try { ws.close(1000); } catch { /* closed */ }
    const t = await this.load(), a = ws.deserializeAttachment() as Att | null, c = t && a ? t.seat(a.key) : null;
    if (!t || c === null) return;
    if (this.open(ws).some((w) => t.seat((w.deserializeAttachment() as Att).key) === c)) return;
    t.away(c as Side, true, Date.now());
    await this.save();
    this.tell(ws);
  }
  async webSocketClose(ws: WebSocket) { await this.gone(ws); }
  async webSocketError(ws: WebSocket) { await this.gone(ws); }
  async alarm() {
    const t = await this.load();
    if (!t) return;
    if (Date.now() < t.due()) { await this.save(); return; }
    this.log('expired');
    for (const w of this.ctx.getWebSockets()) { this.send(w, { t: 'gone' }); try { w.close(4404, 'Gone'); } catch { /* closed */ } }
    await this.ctx.storage.deleteAll();
    this.tb = null;
  }
}
