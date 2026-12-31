import { B } from './base';
/** The shared engine result cache (functions/api/evals.ts). Optional: when the API is missing or slow the review just searches. */
import { Position } from '@rooq/rules';
import { codeOf, type PosEval } from '@rooq/review';

const API = B + 'api/evals';
let off = false;
const pending = new Map<string, PosEval>();
let timer = 0;

/** Engine results other people already computed for these keys. Lines with an illegal move are thrown away. */
export async function sharedGet(items: { key: string; fen: string }[], ms = 1500): Promise<Map<string, PosEval>> {
  const out = new Map<string, PosEval>();
  if (off || !items.length) return out;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    for (let k = 0; k < items.length; k += 400) {
      const part = items.slice(k, k + 400);
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ get: part.map((p) => p.key) }), signal: ctl.signal });
      if (!(r.headers.get('content-type') ?? '').includes('json')) { off = true; break; }
      if (!r.ok) { if (r.status === 503) off = true; break; }
      const { hits = {} } = (await r.json()) as { hits?: Record<string, PosEval> };
      for (const p of part) {
        const v = hits[p.key];
        if (v && legal(p.fen, v)) out.set(p.key, v);
      }
    }
  } catch { /* offline, slow or blocked: search instead */ } finally {
    clearTimeout(t);
  }
  return out;
}

function legal(fen: string, v: PosEval): boolean {
  if (!Array.isArray(v.lines) || !v.lines.length) return false;
  try {
    for (const l of v.lines) {
      const pos = Position.fromFen(fen);
      for (const u of l.pv) {
        const c = codeOf(pos, u);
        if (c === undefined) return false;
        pos.make(c);
        pos.commit();
      }
    }
  } catch {
    return false;
  }
  return true;
}

/** Offer a result this device searched; sent in batches. */
export function sharedPut(key: string, ev: PosEval) {
  if (off || ev.terminal) return;
  pending.set(key, ev.depth === undefined ? { lines: ev.lines } : { lines: ev.lines, depth: ev.depth });
  clearTimeout(timer);
  timer = window.setTimeout(sharedFlush, pending.size >= 100 ? 0 : 2500);
}

/** Send what is waiting. keepalive (when the page goes away) allows only about 64 KB, so that sends one small batch. */
export function sharedFlush(keepalive = false) {
  clearTimeout(timer);
  while (pending.size && !off) {
    const put = [...pending].slice(0, keepalive ? 40 : 100);
    for (const [k] of put) pending.delete(k);
    fetch(API, { method: 'POST', keepalive, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ put }) }).catch(() => undefined);
    if (keepalive) break;
  }
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', () => sharedFlush(true));
