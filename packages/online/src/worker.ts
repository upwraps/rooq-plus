/**
 * rooq-online: the Worker behind /api/online/* on rooq.pages.dev (the Pages project reaches it through a service
 * binding, so everything stays on one origin). Two Durable Objects: GameRoom (one per game code, authoritative moves
 * and clocks, hibernating WebSockets) and Lobby (one in all: quick pairing, counts, the room-making limit).
 */
import { DurableObject } from 'cloudflare:workers';
import {
  abort, claim, createRoom, seatOf, draw, expired, join, move, nextAlarm, presence, rematch, rename, resign, takeback, tick, view,
  type Room,
} from './game';
import { counts, partner, RateLimit, type Seeker } from './lobby';
import { cleanName, CODE_RE, KEY_RE, MAX_MSG, newCode, SAY, SEEK_TCS, tcById, type Role, type Seat, type ServerMsg } from './protocol';
import { errFields, gid, line, sameToken, type Fields } from './trace';
import { SandboxRoom } from './sandbox-room';

export { SandboxRoom };

export interface Env {
  ROOM: DurableObjectNamespace<GameRoom>;
  LOBBY: DurableObjectNamespace<Lobby>;
  SANDBOX: DurableObjectNamespace<SandboxRoom>;
  /** wrangler secret: the header x-trace-token must match it to read a game's trace */
  TRACE_TOKEN?: string;
  /**
   * wrangler secret, for a site that reaches this Worker through a proxy rather than a service binding: when the header
   * x-proxy-key matches it, x-client-ip is the player's address (the proxy's own address would put everyone in one
   * rate limit). Without it, cf-connecting-ip is used, as before.
   */
  PROXY_KEY?: string;
}

function clientIp(req: Request, env: Env): string {
  const fwd = req.headers.get('x-client-ip');
  if (env.PROXY_KEY && fwd && req.headers.get('x-proxy-key') === env.PROXY_KEY) return fwd;
  return req.headers.get('cf-connecting-ip') ?? 'unknown';
}

/** most trace rows a room keeps (a long game with many reconnects stays well under it) */
const TRACE_MAX = 4000;

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** a socket: the key it said hello with (its seat is looked up each time, since seats swap on a rematch) */
interface RoomAtt { key: string | null; watch: boolean; win: number; count: number; said: number }

function roleOf(r: Room | null | undefined, a: RoomAtt | null): Role | null {
  if (!r || !a?.key) return null;
  if (a.watch) return 'watch';
  return seatOf(r, a.key) ?? 'watch';
}

function flood(ws: WebSocket, att: { win: number; count: number }, now: number): boolean {
  if (now - att.win > 1000) { att.win = now; att.count = 0; }
  att.count++;
  if (att.count > 60) { try { ws.close(1008, 'Too many messages'); } catch { /* gone */ } }
  return att.count > 20;
}

function send(ws: WebSocket, m: ServerMsg) {
  try { ws.send(JSON.stringify(m)); } catch { /* closed */ }
}

export class GameRoom extends DurableObject<Env> {
  private room: Room | null | undefined;
  private traced = false;
  private code = '';

  /** one event: a log line (Workers Logs) and a row in this game's trace */
  private ev(ev: string, data: Fields = {}) {
    const code = this.room?.code ?? this.code;
    const ln = line('room', code, ev, data);
    if (ev === 'error') console.error(ln); else console.log(ln);
    try {
      const sql = this.ctx.storage.sql;
      if (!this.traced) {
        sql.exec('CREATE TABLE IF NOT EXISTS trace (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, line TEXT NOT NULL)');
        this.traced = true;
      }
      sql.exec('INSERT INTO trace (at, line) VALUES (?, ?)', Date.now(), ln);
      const n = (sql.exec('SELECT COUNT(*) AS n FROM trace').one() as { n: number }).n;
      if (n > TRACE_MAX) sql.exec('DELETE FROM trace WHERE id IN (SELECT id FROM trace ORDER BY id LIMIT ?)', n - TRACE_MAX);
    } catch (e) { console.error(line('room', code, 'trace-failed', errFields(e))); }
  }
  private traceRows(): unknown[] {
    try { return this.ctx.storage.sql.exec('SELECT line FROM trace ORDER BY id').toArray().map((x) => JSON.parse(String((x as { line: string }).line))); } catch { return []; }
  }
  /** the state worth seeing next to every event */
  private snap(r: Room): Fields {
    return { status: r.status, n: r.n, ply: r.ucis.length, clocks: { ...r.clocks }, white: gid(r.white?.key), black: gid(r.black?.key) };
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // pings for the client's lag estimate are answered without waking the room
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  private async load(): Promise<Room | null> {
    if (this.room === undefined) this.room = (await this.ctx.storage.get<Room>('room')) ?? null;
    return this.room;
  }

  private async save() {
    const r = this.room;
    if (!r) return;
    await this.ctx.storage.put('room', r);
    const t = nextAlarm(r);
    if (t === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(t, Date.now() + 20));
  }

  private sockets(except?: WebSocket) {
    return this.ctx.getWebSockets().filter((w) => w !== except && w.readyState === 1);
  }

  private online(except?: WebSocket) {
    const on = { white: false, black: false };
    let watchers = 0;
    for (const w of this.sockets(except)) {
      const role = roleOf(this.room, w.deserializeAttachment() as RoomAtt | null);
      if (role === 'white' || role === 'black') on[role] = true;
      else if (role === 'watch') watchers++;
    }
    return { on, watchers };
  }

  private broadcast(except?: WebSocket) {
    const r = this.room;
    if (!r) return;
    const now = Date.now();
    const { on, watchers } = this.online(except);
    for (const w of this.sockets(except)) {
      const role = roleOf(r, w.deserializeAttachment() as RoomAtt | null);
      if (role) send(w, view(r, role, now, on, watchers));
    }
  }

  /** tell the lobby when a game starts or stops, for its count */
  private async report(before: string) {
    const r = this.room;
    if (!r || before === r.status) return;
    const live = r.status === 'playing';
    if (live === (before === 'playing')) return;
    try {
      await this.env.LOBBY.get(this.env.LOBBY.idFromName('all')).fetch('https://lobby/game', { method: 'POST', body: JSON.stringify({ code: r.code, live }) });
    } catch { /* counts only */ }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/trace') {
      const r = await this.load();
      return json({ code: r?.code ?? null, room: r ? { ...this.snap(r), tc: r.tc.id, kind: r.kind, result: r.result, ucis: r.ucis, created: r.created, started: r.started, ended: r.ended } : null, trace: this.traceRows() });
    }
    if (url.pathname === '/init' && req.method === 'POST') {
      if (await this.load()) { this.ev('init-taken'); return json({ error: 'taken' }, 409); }
      const b = (await req.json()) as { code: string; tc: string; kind: 'friend' | 'quick'; white?: { key: string; name: string }; black?: { key: string; name: string } };
      const tc = tcById(b.tc);
      if (!tc || !CODE_RE.test(b.code)) return json({ error: 'bad' }, 400);
      const p = (x?: { key: string; name: string }) => (x ? { key: x.key, name: cleanName(x.name), away: null } : null);
      this.room = createRoom({ code: b.code, tc, kind: b.kind, white: p(b.white), black: p(b.black), now: Date.now() });
      this.ev('created', { kind: b.kind, tc: tc.id, ...this.snap(this.room) });
      await this.save();
      if (this.room.status === 'playing') await this.report('waiting');
      return json({ ok: true }, 201);
    }
    if (url.pathname === '/peek') {
      const r = await this.load();
      return r ? json({ status: r.status, tc: r.tc.id, seats: +!!r.white + +!!r.black }) : json({ error: 'none' }, 404);
    }
    if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'websocket only' }, 426);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ key: null, watch: url.searchParams.has('watch'), win: 0, count: 0, said: 0 } satisfies RoomAtt);
    if (!(await this.load())) { this.ev('socket-no-room'); send(server, { t: 'gone' }); server.close(4404, 'No such game'); }
    else this.ev('socket-open', { watch: url.searchParams.has('watch'), sockets: this.ctx.getWebSockets().length });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    try { await this.onMessage(ws, raw); } catch (e) { this.ev('error', { where: 'message', ...errFields(e) }); throw e; }
  }

  private async onMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) { this.ev('reject', { reason: 'too-big', size: typeof raw === 'string' ? raw.length : raw.byteLength }); send(ws, { t: 'err', msg: 'Message too big.' }); return; }
    const now = Date.now();
    const att = ws.deserializeAttachment() as RoomAtt;
    if (flood(ws, att, now)) { this.ev('reject', { reason: 'flood', g: gid(att.key), count: att.count }); ws.serializeAttachment(att); return; }
    let m: Record<string, unknown>;
    try { m = JSON.parse(raw); } catch { this.ev('reject', { reason: 'bad-json', g: gid(att.key) }); return; }
    if (!m || typeof m !== 'object') return;
    const r = await this.load();
    if (!r) { this.ev('reject', { reason: 'no-room' }); send(ws, { t: 'gone' }); ws.close(4404, 'No such game'); return; }
    const before = r.status;
    if (m.t === 'hello') {
      if (typeof m.key !== 'string' || !KEY_RE.test(m.key)) { this.ev('reject', { reason: 'bad-key' }); send(ws, { t: 'err', msg: 'Bad key.' }); return; }
      tick(r, now);
      const had = seatOf(r, m.key);
      const away = had ? r[had]?.away ?? null : null;
      const role = join(r, m.key, String(m.name ?? ''), att.watch, now);
      this.ev(had ? (away !== null ? 'reconnect' : 'hello-again') : 'join', { g: gid(m.key), role, awayMs: away !== null ? now - away : undefined, ...this.snap(r) });
      att.key = m.key;
      ws.serializeAttachment(att);
      if (role !== 'watch') presence(r, role, true, now);
      await this.save();
      await this.report(before);
      this.broadcast();
      return;
    }
    ws.serializeAttachment(att);
    const role = roleOf(r, att);
    if (!role || role === 'watch') { if (m.t !== 'ping') this.ev('reject', { reason: role ? 'watcher' : 'no-hello', t: String(m.t).slice(0, 12) }); return; }
    const seat: Seat = role;
    tick(r, now);
    if (r.status !== before) this.ev('status', { from: before, to: r.status, result: r.result, by: 'tick', ...this.snap(r) });
    let e: string | null = null;
    const a = m.a === 'accept' || m.a === 'decline' ? m.a : 'offer';
    const g = gid(att.key);
    switch (m.t) {
      case 'move': {
        const turnMs = now - r.turnStart, comp0 = r.lag[seat].total, ply0 = r.ucis.length;
        e = move(r, seat, String(m.uci), Number(m.ply), Number(m.lag ?? 0), now);
        if (e) this.ev('reject', { reason: e, t: 'move', g, seat, uci: String(m.uci).slice(0, 6), ply: Number(m.ply), serverPly: ply0 });
        else this.ev('move', { g, seat, ply: r.ucis.length, uci: String(m.uci), turnMs, lag: Number(m.lag ?? 0), comp: r.lag[seat].total - comp0, quota: r.lag[seat].quota, clocks: { ...r.clocks } });
        break;
      }
      case 'draw': e = draw(r, seat, a, now); break;
      case 'takeback': e = takeback(r, seat, a, now); break;
      case 'rematch': e = rematch(r, seat, a, now); break;
      case 'resign': e = resign(r, seat, now); break;
      case 'abort': e = abort(r, seat, now); break;
      case 'claim': e = claim(r, seat, m.a === 'draw' ? 'draw' : 'win', now); break;
      case 'name': rename(r, seat, String(m.name ?? '')); this.ev('rename', { g, seat }); break;
      case 'flag': this.ev('flag-asked', { g, seat, clocks: { ...r.clocks } }); break;
      case 'say': {
        const id = String(m.id);
        if (!SAY[id] || now - att.said < 2000) return;
        att.said = now;
        ws.serializeAttachment(att);
        for (const w of this.sockets()) send(w, { t: 'say', from: seat, id });
        return;
      }
      default: this.ev('reject', { reason: 'unknown-type', g, t: String(m.t).slice(0, 12) }); return;
    }
    if (m.t !== 'move' && m.t !== 'name' && m.t !== 'flag') this.ev(e ? 'reject' : 'act', { t: m.t, a, g, seat, ...(e ? { reason: e } : {}), ...this.snap(r) });
    if (r.status !== before) this.ev(r.status === 'over' ? 'end' : 'status', { from: before, to: r.status, result: r.result, ucis: r.status === 'over' ? r.ucis.join(' ') : undefined, ...this.snap(r) });
    if (e) send(ws, { t: 'err', msg: e });
    await this.save();
    await this.report(before);
    this.broadcast();
  }

  private async gone(ws: WebSocket, why: Fields) {
    const att = ws.deserializeAttachment() as RoomAtt | null;
    this.ev('leave', { g: gid(att?.key), watch: att?.watch, ...why });
    try { ws.close(1000); } catch { /* closed */ }
    const r = await this.load();
    const role = roleOf(r, att);
    if (!r || !role) return;
    if (role !== 'watch') {
      const { on } = this.online(ws);
      if (on[role]) return;
      presence(r, role, false, Date.now());
      await this.save();
    }
    this.broadcast(ws);
  }
  async webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean) {
    try { await this.gone(ws, { closeCode: code, reason: String(reason ?? '').slice(0, 80), clean: wasClean }); } catch (e) { this.ev('error', { where: 'close', ...errFields(e) }); throw e; }
  }
  async webSocketError(ws: WebSocket, err: unknown) {
    try { await this.gone(ws, { socketError: errFields(err).msg }); } catch (e) { this.ev('error', { where: 'socket-error', ...errFields(e) }); throw e; }
  }

  async alarm() {
    try { await this.onAlarm(); } catch (e) { this.ev('error', { where: 'alarm', ...errFields(e) }); throw e; }
  }
  private async onAlarm() {
    const r = await this.load();
    if (!r) return;
    const now = Date.now();
    if (expired(r, now)) {
      this.ev('expired', this.snap(r));
      for (const w of this.ctx.getWebSockets()) { send(w, { t: 'gone' }); try { w.close(4404, 'Gone'); } catch { /* closed */ } }
      await this.ctx.storage.deleteAll();
      this.room = null;
      return;
    }
    const before = r.status;
    const away = { white: r.white?.away ?? null, black: r.black?.away ?? null };
    tick(r, now);
    this.ev('alarm', { changed: before !== r.status, away, ...this.snap(r) });
    if (before !== r.status) this.ev(r.status === 'over' ? 'end' : 'status', { from: before, to: r.status, result: r.result, by: 'alarm', ucis: r.status === 'over' ? r.ucis.join(' ') : undefined, ...this.snap(r) });
    await this.save();
    await this.report(before);
    if (before !== r.status) this.broadcast();
  }
}

const lobbyLog = (ev: string, data: Fields = {}) => console.log(line('lobby', undefined, ev, data));

interface LobbyAtt extends Seeker { win: number; count: number; at: number }

export class Lobby extends DurableObject<Env> {
  private limit = new RateLimit();
  private games: Record<string, number> | undefined;
  private next = 1;

  private async liveGames(): Promise<Record<string, number>> {
    if (!this.games) this.games = (await this.ctx.storage.get<Record<string, number>>('games')) ?? {};
    const now = Date.now();
    for (const [k, t] of Object.entries(this.games)) if (now - t > 4 * 3_600_000) delete this.games[k];
    return this.games;
  }

  private seekers(): { ws: WebSocket; s: LobbyAtt }[] {
    return this.ctx.getWebSockets().filter((w) => w.readyState === 1).map((ws) => ({ ws, s: ws.deserializeAttachment() as LobbyAtt })).filter((x) => x.s?.key);
  }

  private async broadcast() {
    const games = Object.keys(await this.liveGames()).length;
    const all = this.seekers();
    for (const { ws, s } of all) {
      const c = counts(all.map((x) => x.s), games, s);
      send(ws, { t: 'lobby', ...c, mine: s.seek });
    }
  }

  private async makeRoom(b: { tc: string; kind: 'friend' | 'quick'; white?: { key: string; name: string }; black?: { key: string; name: string } }): Promise<string | null> {
    for (let i = 0; i < 4; i++) {
      const code = newCode();
      const res = await this.env.ROOM.get(this.env.ROOM.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ ...b, code }) });
      if (res.status === 201) return code;
      if (res.status !== 409) return null;
    }
    return null;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/new' && req.method === 'POST') {
      const ip = req.headers.get('x-ip') ?? 'unknown';
      const b = (await req.json()) as { tc?: string; color?: string; key?: string; name?: string };
      if (!tcById(b.tc) || typeof b.key !== 'string' || !KEY_RE.test(b.key)) return json({ error: 'Bad request.' }, 400);
      if (!this.limit.hit(ip, Date.now())) { lobbyLog('rate-limited', { g: gid(b.key) }); return json({ error: 'Too many new games from here. Wait a minute and try again.' }, 429); }
      const seat: Seat = b.color === 'white' || b.color === 'black' ? b.color : Math.random() < 0.5 ? 'white' : 'black';
      const code = await this.makeRoom({ tc: b.tc!, kind: 'friend', [seat]: { key: b.key, name: cleanName(b.name) } });
      lobbyLog(code ? 'friend-room' : 'friend-room-failed', { code, tc: b.tc, seat, g: gid(b.key) });
      return code ? json({ code, color: seat }, 201) : json({ error: 'Could not make a game. Try again.' }, 503);
    }
    // the Sandbox makes its own rooms; only the limit on new games is shared
    if (url.pathname === '/limit') return json({ ok: this.limit.hit(req.headers.get('x-ip') ?? 'unknown', Date.now()) });
    if (url.pathname === '/game' && req.method === 'POST') {
      const b = (await req.json()) as { code: string; live: boolean };
      const g = await this.liveGames();
      if (b.live) g[b.code] = Date.now(); else delete g[b.code];
      await this.ctx.storage.put('games', g);
      await this.broadcast();
      return json({ ok: true });
    }
    if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'websocket only' }, 426);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ id: Date.now() * 1000 + (this.next++ % 1000), key: '', name: '', seek: null, win: 0, count: 0, at: 0 } satisfies LobbyAtt);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    const now = Date.now();
    const s = ws.deserializeAttachment() as LobbyAtt;
    if (flood(ws, s, now)) { ws.serializeAttachment(s); return; }
    let m: Record<string, unknown>;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'hello') {
      if (typeof m.key !== 'string' || !KEY_RE.test(m.key)) { lobbyLog('reject', { reason: 'bad-key' }); return; }
      s.key = m.key;
      s.name = cleanName(m.name);
      lobbyLog('hello', { g: gid(s.key), sockets: this.ctx.getWebSockets().length });
    } else if (!s.key) { lobbyLog('reject', { reason: 'no-hello', t: String(m.t).slice(0, 12) }); return; }
    else if (m.t === 'seek') {
      const tc = String(m.tc);
      if (!SEEK_TCS.includes(tc) || now - s.at < 500) { lobbyLog('reject', { reason: SEEK_TCS.includes(tc) ? 'too-fast' : 'bad-tc', g: gid(s.key) }); return; }
      s.at = now;
      const all = this.seekers().filter((x) => x.ws !== ws);
      const other = partner(all.map((x) => x.s), s, tc);
      if (other) {
        const ows = all.find((x) => x.s.id === other.id)!.ws;
        // both stop seeking before the room is made, so nobody is paired twice
        s.seek = null; ws.serializeAttachment(s);
        other.seek = null; ows.serializeAttachment(other);
        const meWhite = Math.random() < 0.5;
        const a = { key: s.key, name: s.name }, b = { key: other.key, name: other.name };
        const code = await this.makeRoom({ tc, kind: 'quick', white: meWhite ? a : b, black: meWhite ? b : a });
        lobbyLog(code ? 'paired' : 'pair-failed', { code, tc, white: gid(meWhite ? s.key : other.key), black: gid(meWhite ? other.key : s.key) });
        if (code) { send(ws, { t: 'paired', code }); send(ows, { t: 'paired', code }); }
        await this.broadcast();
        return;
      }
      s.seek = tc;
      lobbyLog('seek', { g: gid(s.key), tc });
    } else if (m.t === 'cancel') { s.seek = null; lobbyLog('cancel', { g: gid(s.key) }); }
    else return;
    ws.serializeAttachment(s);
    await this.broadcast();
  }

  async webSocketClose(ws: WebSocket, code?: number) {
    try { ws.close(1000); } catch { /* closed */ }
    const s = ws.deserializeAttachment() as LobbyAtt | null;
    lobbyLog('leave', { g: gid(s?.key), seeking: s?.seek ?? null, closeCode: code });
    if (s) { s.seek = null; s.key = ''; ws.serializeAttachment(s); }
    await this.broadcast();
  }
  async webSocketError(ws: WebSocket) { await this.webSocketClose(ws); }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try { return await route(req, env); } catch (e) { console.error(line('worker', undefined, 'error', { path: new URL(req.url).pathname.slice(0, 60), ...errFields(e) })); throw e; }
  },
};

async function route(req: Request, env: Env): Promise<Response> {
  {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api\/online\/?/, '').split('/').filter(Boolean);
    const len = +(req.headers.get('content-length') ?? 0);
    // a Sandbox mix can carry pieces someone made
    const most = parts[0] === 'sandbox' ? 24_000 : 2048;
    if (len > most) return json({ error: 'Too big.' }, 413);
    const lobby = () => env.LOBBY.get(env.LOBBY.idFromName('all'));
    if (parts[0] === 'new' && req.method === 'POST') {
      const body = await req.text();
      if (body.length > 2048) return json({ error: 'Too big.' }, 413);
      return lobby().fetch('https://lobby/new', { method: 'POST', body, headers: { 'x-ip': clientIp(req, env) } });
    }
    if (parts[0] === 'sandbox') return sandbox(req, env, parts.slice(1), lobby());
    if (parts[0] === 'lobby') return lobby().fetch(new Request('https://lobby/ws', req));
    // a game's trace, for us only: the header must carry the TRACE_TOKEN secret
    if (parts[0] === 'trace' && parts[1] && CODE_RE.test(parts[1])) {
      if (!sameToken(req.headers.get('x-trace-token'), env.TRACE_TOKEN)) return json({ error: 'Not found.' }, 404);
      return env.ROOM.get(env.ROOM.idFromName(parts[1])).fetch('https://room/trace');
    }
    if ((parts[0] === 'room' || parts[0] === 'peek') && parts[1] && CODE_RE.test(parts[1])) {
      const stub = env.ROOM.get(env.ROOM.idFromName(parts[1]));
      if (parts[0] === 'peek') return stub.fetch('https://room/peek');
      return stub.fetch(new Request('https://room/ws' + url.search, req));
    }
    return json({ error: 'Not found.' }, 404);
  }
}

/** /api/online/sandbox/new, /peek/CODE and the room's socket */
async function sandbox(req: Request, env: Env, parts: string[], lobby: DurableObjectStub<Lobby>): Promise<Response> {
  const room = (code: string) => env.SANDBOX.get(env.SANDBOX.idFromName(code));
  if (parts[0] === 'new' && req.method === 'POST') {
    const body = await req.text();
    if (body.length > 24_000) return json({ error: 'Too big.' }, 413);
    let b: Record<string, unknown>;
    try { b = JSON.parse(body); } catch { return json({ error: 'Bad request.' }, 400); }
    if (!b || typeof b.key !== 'string' || !KEY_RE.test(b.key) || typeof b.variant !== 'string') return json({ error: 'Bad request.' }, 400);
    const lim = (await (await lobby.fetch('https://lobby/limit', { headers: { 'x-ip': clientIp(req, env) } })).json()) as { ok: boolean };
    if (!lim.ok) return json({ error: 'Too many new games from here. Wait a minute and try again.' }, 429);
    for (let i = 0; i < 4; i++) {
      const code = newCode();
      const res = await room(code).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code, variant: b.variant, rules: b.rules, color: b.color, key: b.key, name: b.name }) });
      if (res.status === 201) return json({ code }, 201);
      if (res.status !== 409) return res;
    }
    return json({ error: 'Could not make a game. Try again.' }, 503);
  }
  if ((parts[0] === 'room' || parts[0] === 'peek') && parts[1] && CODE_RE.test(parts[1])) return parts[0] === 'peek' ? room(parts[1]).fetch('https://room/peek') : room(parts[1]).fetch(new Request('https://room/ws', req));
  return json({ error: 'Not found.' }, 404);
}
