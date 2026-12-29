/**
 * Shared engine result cache: POST /api/evals {get: [key]} -> {hits: {key: value}}, POST /api/evals {put: [[key, value]]} -> {saved}.
 * A key is "engine|nodes|multipv|fen" (FEN without the move number); a value is a PosEval ({lines, depth}).
 * Only engine output for a board position is stored: no user, game, IP or time. Rate limits count per IP hash per hour;
 * the hash is salted with RL_SALT and the buckets are deleted after two hours.
 * The engine is deterministic (one thread, fixed node count, cleared hash per search), so two honest devices send the
 * same value byte for byte. A value is only served once two different senders agree on it: until then it waits in cand
 * with a 6-hex-digit sender tag (salted hash of the IP, or of the /64 for IPv6) and a day number, and is deleted after a week.
 * An entry is never replaced once served.
 */
interface D1Stmt { bind(...v: unknown[]): D1Stmt; all<T>(): Promise<{ results: T[] }>; first<T>(): Promise<T | null>; run(): Promise<unknown> }
interface D1 { prepare(q: string): D1Stmt; batch(s: D1Stmt[]): Promise<unknown[]> }
interface Env { EVALS: D1; RL_SALT?: string }
interface Ctx { request: Request; env: Env }

const ENGINES = new Set(['sf19-lite']);
const NODES = new Set(['150000', '600000']);
const KEY = /^([a-z0-9-]{1,16})\|(\d{1,8})\|([1-5])\|([1-8pnbrqkPNBRQK/]{15,92}) ([wb]) (-|[KQkqA-Ha-h]{1,4}) (-|[a-h][36]) (\d{1,3})$/;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const MAX_GET = 400, MAX_PUT = 300, MAX_VALUE = 4000;
const LIMIT = { get: 240, put: 60 };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function validKey(k: unknown): k is string {
  if (typeof k !== 'string' || k.length > 140) return false;
  const m = KEY.exec(k);
  if (!m || !ENGINES.has(m[1]) || !NODES.has(m[2])) return false;
  const rows = m[4].split('/');
  if (rows.length !== 8) return false;
  for (const r of rows) {
    let n = 0;
    for (const c of r) n += c >= '1' && c <= '8' ? +c : 1;
    if (n !== 8) return false;
  }
  return true;
}

/** The value as stored, or null when it is not a plain engine result of the expected shape. */
function cleanValue(v: unknown, multipv: number): string | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { lines?: unknown; depth?: unknown; terminal?: unknown };
  if (o.terminal !== undefined || !Array.isArray(o.lines) || !o.lines.length || o.lines.length > multipv) return null;
  const depth = o.depth;
  if (depth !== undefined && !(Number.isInteger(depth) && (depth as number) >= 1 && (depth as number) <= 99)) return null;
  const lines = [];
  for (const l of o.lines as unknown[]) {
    if (!l || typeof l !== 'object') return null;
    const { pv, score } = l as { pv?: unknown; score?: { cp?: unknown; mate?: unknown } };
    if (!Array.isArray(pv) || !pv.length || pv.length > 64 || !pv.every((u) => typeof u === 'string' && UCI.test(u))) return null;
    if (!score || typeof score !== 'object') return null;
    const { cp, mate } = score;
    let s: { cp: number } | { mate: number };
    if (cp !== undefined && mate === undefined && Number.isInteger(cp) && Math.abs(cp as number) <= 100000) s = { cp: cp as number };
    else if (mate !== undefined && cp === undefined && Number.isInteger(mate) && Math.abs(mate as number) <= 250) s = { mate: mate as number };
    else return null;
    lines.push({ pv, score: s });
  }
  const out = JSON.stringify(depth === undefined ? { lines } : { lines, depth });
  return out.length <= MAX_VALUE ? out : null;
}

/** The sender's address; IPv6 by its /64, since one device can hold a whole /64. */
export function sender(req: Request): string {
  const ip = req.headers.get('cf-connecting-ip') ?? '';
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...h, ...new Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return full.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':') + '::/64';
}

async function digest(env: Env, s: string, bytes: number): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode((env.RL_SALT ?? 'rooq') + '|' + s)));
  return [...d.slice(0, bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function overLimit(env: Env, req: Request, kind: 'get' | 'put'): Promise<boolean> {
  const hour = Math.floor(Date.now() / 3_600_000);
  const h = await digest(env, sender(req) + '|' + hour + '|' + kind, 12);
  const row = await env.EVALS.prepare('INSERT INTO rl (b, h, n) VALUES (?, ?, 1) ON CONFLICT(b) DO UPDATE SET n = n + 1 RETURNING n').bind(h, hour).first<{ n: number }>();
  if (Math.random() < 0.02) await env.EVALS.prepare('DELETE FROM rl WHERE h < ?').bind(hour - 1).run();
  return (row?.n ?? 0) > LIMIT[kind];
}

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  if (!env.EVALS) return json({ error: 'off' }, 503);
  const len = +(request.headers.get('content-length') ?? '0');
  if (len > 1_000_000) return json({ error: 'too big' }, 413);
  let body: { get?: unknown; put?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  if (Array.isArray(body.get)) {
    const keys = [...new Set(body.get.filter(validKey))].slice(0, MAX_GET);
    if (!keys.length) return json({ hits: {} });
    if (await overLimit(env, request, 'get')) return json({ error: 'slow down' }, 429);
    const hits: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i += 90) {
      const part = keys.slice(i, i + 90);
      const { results } = await env.EVALS.prepare('SELECT k, v FROM evals WHERE k IN (' + part.map(() => '?').join(',') + ')').bind(...part).all<{ k: string; v: string }>();
      for (const r of results) hits[r.k] = JSON.parse(r.v);
    }
    return json({ hits });
  }
  if (Array.isArray(body.put)) {
    const rows: [string, string][] = [];
    for (const e of body.put.slice(0, MAX_PUT)) {
      if (!Array.isArray(e) || e.length !== 2 || !validKey(e[0])) continue;
      const v = cleanValue(e[1], +e[0].split('|')[2]);
      if (v) rows.push([e[0], v]);
    }
    if (!rows.length) return json({ saved: 0 });
    if (await overLimit(env, request, 'put')) return json({ error: 'slow down' }, 429);
    const w = await digest(env, 'w|' + sender(request), 3);
    const day = Math.floor(Date.now() / 86_400_000);
    // keys already served, and what other senders said about the rest
    const served = new Set<string>(), others = new Map<string, Set<string>>();
    const keys = [...new Set(rows.map(([k]) => k))];
    for (let i = 0; i < keys.length; i += 90) {
      const part = keys.slice(i, i + 90), qs = part.map(() => '?').join(',');
      const [a, b] = (await env.EVALS.batch([
        env.EVALS.prepare('SELECT k FROM evals WHERE k IN (' + qs + ')').bind(...part),
        env.EVALS.prepare('SELECT k, v FROM cand WHERE w != ? AND k IN (' + qs + ')').bind(w, ...part),
      ])) as { results: { k: string; v?: string }[] }[];
      for (const r of a.results) served.add(r.k);
      for (const r of b.results) (others.get(r.k) ?? others.set(r.k, new Set()).get(r.k)!).add(r.v!);
    }
    const stmts: D1Stmt[] = [];
    let agreed = 0;
    for (const [k, v] of rows) {
      if (served.has(k)) continue;
      if (others.get(k)?.has(v)) {
        stmts.push(env.EVALS.prepare('INSERT OR IGNORE INTO evals (k, v) VALUES (?, ?)').bind(k, v), env.EVALS.prepare('DELETE FROM cand WHERE k = ?').bind(k));
        served.add(k);
        agreed++;
      } else stmts.push(env.EVALS.prepare('INSERT OR REPLACE INTO cand (k, w, v, d) VALUES (?, ?, ?, ?)').bind(k, w, v, day));
    }
    if (Math.random() < 0.02) stmts.push(env.EVALS.prepare('DELETE FROM cand WHERE d < ?').bind(day - 7));
    if (stmts.length) await env.EVALS.batch(stmts);
    return json({ saved: rows.length, agreed });
  }
  return json({ error: 'nothing to do' }, 400);
}
