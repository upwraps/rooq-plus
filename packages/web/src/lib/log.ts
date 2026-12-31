import { B } from './base';
/**
 * The app's flight recorder: the last 200 events (routes, moves, socket messages, failed requests, errors) in memory,
 * sent to /api/log when something breaks (at most one automatic report every 5 minutes) or when you press Report a
 * bug in Settings. No names, usernames, keys or positions of other sites: event kinds, codes, moves and statuses only.
 */
export interface Ev { at: number; k: string; d?: Record<string, unknown> }

const MAX = 200;
const ring: Ev[] = [];
let lastAuto = 0;
let installed = false;
const SESSION = Math.random().toString(36).slice(2, 10);
/** a random id for this browser, kept so the server can limit reports per browser (it stores only a salted hash) */
const GUEST = (() => {
  try {
    let g = localStorage.getItem('rooq.logid.v1');
    if (!g || !/^[0-9a-z]{8,32}$/.test(g)) { g = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12); localStorage.setItem('rooq.logid.v1', g); }
    return g;
  } catch { return ''; }
})();
/** browser notices that are not faults (WebKit and Chromium report a ResizeObserver that settles in the next frame) */
const BENIGN = /ResizeObserver loop/;

/** keep an event (data is trimmed: strings to 200 characters, at most 12 fields) */
export function logEv(k: string, d?: Record<string, unknown>) {
  const clean: Record<string, unknown> = {};
  if (d) for (const [key, v] of Object.entries(d).slice(0, 12)) clean[key] = typeof v === 'string' ? v.slice(0, 200) : typeof v === 'number' || typeof v === 'boolean' || v === null ? v : JSON.stringify(v)?.slice(0, 200);
  ring.push({ at: Date.now(), k, ...(d ? { d: clean } : {}) });
  if (ring.length > MAX) ring.splice(0, ring.length - MAX);
}

export function events(): Ev[] { return ring.slice(); }

/** send the buffer: kind "error" (automatic) or "report" (Report a bug, with a note); resolves the report id */
export async function sendLog(kind: 'error' | 'report', note = ''): Promise<string | null> {
  try {
    const body = JSON.stringify({ kind, note: note.slice(0, 2000), guest: GUEST, session: SESSION, page: location.pathname.slice(0, 80), build: (import.meta as unknown as { env?: { VITE_BUILD?: string } }).env?.VITE_BUILD ?? '', ua: navigator.userAgent.slice(0, 160), w: innerWidth, h: innerHeight, events: ring.slice(-MAX) });
    const r = await origFetch(B + 'api/log', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: body.length < 60_000 });
    if (!r.ok) return null;
    const j = (await r.json()) as { id?: string };
    return j.id ?? null;
  } catch { return null; }
}

function autoSend() {
  const now = Date.now();
  if (now - lastAuto < 5 * 60_000) return;
  lastAuto = now;
  void sendLog('error');
}

let origFetch: typeof fetch = (...a) => fetch(...a);

/** a request as it may be kept: same-origin paths; other sites by host only (their paths can hold usernames) */
function where(u: string): string {
  try { const x = new URL(u, location.href); return x.origin === location.origin ? x.pathname : x.host; } catch { return '?'; }
}

/** errors, rejected promises and failed requests go into the buffer; an error sends it */
export function installLog() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  addEventListener('error', (e) => {
    if (BENIGN.test(String(e.message))) return;
    logEv('error', { msg: String(e.message), src: where(String(e.filename ?? '')), line: e.lineno, col: e.colno, stack: String((e.error as Error | undefined)?.stack ?? '').slice(0, 200) });
    autoSend();
  });
  addEventListener('unhandledrejection', (e) => {
    const r = e.reason as Error | undefined;
    logEv('rejection', { msg: String(r?.message ?? r), stack: String(r?.stack ?? '').slice(0, 200) });
    autoSend();
  });
  const f = window.fetch.bind(window);
  origFetch = f;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (u.includes(B + 'api/log')) return f(input, init);
    try {
      const r = await f(input, init);
      if (!r.ok && r.status !== 404) logEv('http', { to: where(u), status: r.status, method: init?.method ?? 'GET' });
      return r;
    } catch (err) {
      logEv('http-failed', { to: where(u), method: init?.method ?? 'GET', msg: String((err as Error)?.message ?? err) });
      throw err;
    }
  };
}
