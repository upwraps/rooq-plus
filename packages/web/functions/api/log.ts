/**
 * POST /api/log: a bug report or an automatic error report from the app's flight recorder (src/lib/log.ts).
 * Stored in D1 (rooq-logs, schema-logs.sql) for 14 days, then deleted. No names, keys or IPs: rows carry a salted hash
 * (RL_SALT, changes daily) of the browser's random log id (who) and of the IP (net), nothing that can be turned back.
 * Rate limits, per hour: each browser 12 bug reports and 20 error reports, counted apart so errors never use up the
 * bug reports; and 300 of anything from one network (a school or a home shares one IP), against floods with fresh ids.
 * Bodies over 64 KB are refused.
 * Read them with scripts/logs.mjs (wrangler, so only someone logged in to the account can).
 */
interface D1Stmt { bind(...v: unknown[]): D1Stmt; first<T>(): Promise<T | null>; run(): Promise<unknown> }
interface D1 { prepare(q: string): D1Stmt }
interface Env { LOGS: D1; RL_SALT?: string }

const MAX = 65_536;
const PER_HOUR = { report: 12, error: 20 };
const PER_NET_HOUR = 300;
const DAYS = 14;
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function tag(v: string, salt: string): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + day + '|' + v));
  return [...new Uint8Array(d)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  try {
    if (+(request.headers.get('content-length') ?? 0) > MAX) return json({ error: 'Too big.' }, 413);
    const text = await request.text();
    if (text.length > MAX) return json({ error: 'Too big.' }, 413);
    let b: { kind?: string; guest?: string; note?: string; session?: string; page?: string; build?: string; ua?: string; w?: number; h?: number; events?: unknown[] };
    try { b = JSON.parse(text); } catch { return json({ error: 'Bad request.' }, 400); }
    const kind = b.kind === 'report' ? 'report' : 'error';
    const now = Date.now();
    const salt = env.RL_SALT ?? 'rooq';
    const net = await tag('ip|' + (request.headers.get('cf-connecting-ip') ?? 'unknown'), salt);
    // the browser's random log id (src/lib/log.ts); without one, the network stands in for it
    const guest = typeof b.guest === 'string' && /^[0-9a-z]{8,32}$/.test(b.guest) ? b.guest : '';
    const who = guest ? await tag('guest|' + guest, salt) : net;
    const hour = now - 3_600_000;
    const [mine, all] = await Promise.all([
      env.LOGS.prepare('SELECT COUNT(*) AS n FROM reports WHERE who = ? AND kind = ? AND at > ?').bind(who, kind, hour).first<{ n: number }>(),
      env.LOGS.prepare('SELECT COUNT(*) AS n FROM reports WHERE net = ? AND at > ?').bind(net, hour).first<{ n: number }>(),
    ]);
    if ((mine?.n ?? 0) >= PER_HOUR[kind] || (all?.n ?? 0) >= PER_NET_HOUR) {
      console.log(JSON.stringify({ scope: 'log', ev: 'limited', kind, mine: mine?.n, net: all?.n }));
      return json({ error: 'Too many reports. Try again later.' }, 429);
    }
    const id = crypto.randomUUID().slice(0, 8);
    const events = Array.isArray(b.events) ? JSON.stringify(b.events.slice(-200)).slice(0, MAX) : '[]';
    await env.LOGS.prepare('INSERT INTO reports (id, at, kind, who, net, session, page, build, ua, w, h, note, events) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, now, kind, who, net, String(b.session ?? '').slice(0, 16), String(b.page ?? '').slice(0, 80), String(b.build ?? '').slice(0, 40), String(b.ua ?? '').slice(0, 160), Number(b.w) || 0, Number(b.h) || 0, String(b.note ?? '').slice(0, 2000), events)
      .run();
    // the 14-day expiry, done as reports come in (cheap: the at index)
    await env.LOGS.prepare('DELETE FROM reports WHERE at < ?').bind(now - DAYS * 86_400_000).run();
    console.log(JSON.stringify({ scope: 'log', ev: 'report', id, kind, page: b.page, events: Array.isArray(b.events) ? b.events.length : 0 }));
    return json({ id }, 201);
  } catch (e) {
    console.error(JSON.stringify({ scope: 'log', ev: 'error', msg: String((e as Error)?.message ?? e), stack: String((e as Error)?.stack ?? '').slice(0, 1000) }));
    return json({ error: 'Could not save the report.' }, 500);
  }
};
