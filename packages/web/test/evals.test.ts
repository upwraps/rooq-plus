import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { onRequestPost, sender } from '../functions/api/evals';

// D1 on top of node:sqlite, enough for the function's statements
async function fakeD1() {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const stmt = (q: string, args: unknown[] = []) => ({
    bind: (...v: unknown[]) => stmt(q, v),
    all: async () => ({ results: db.prepare(q).all(...(args as never[])) }),
    first: async () => db.prepare(q).get(...(args as never[])) ?? null,
    run: async () => db.prepare(q).run(...(args as never[])),
    _q: q, _a: args,
  });
  return {
    db,
    prepare: (q: string) => stmt(q),
    batch: async (s: ReturnType<typeof stmt>[]) => {
      const out = [];
      for (const x of s) out.push(/^\s*SELECT/i.test(x._q) ? { results: db.prepare(x._q).all(...(x._a as never[])) } : db.prepare(x._q).run(...(x._a as never[])));
      return out;
    },
  };
}

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0';
const KEY = 'sf19-lite|150000|3|' + FEN;
const VAL = { lines: [{ pv: ['e7e5', 'g1f3'], score: { cp: -30 } }, { pv: ['c7c5'], score: { cp: -35 } }], depth: 14 };

async function call(env: object, body: unknown, ip = '1.2.3.4') {
  const req = new Request('https://x/api/evals', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) });
  const r = await onRequestPost({ request: req, env: env as never });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
}

describe('shared eval cache', () => {
  it('serves a value only once two senders agree on it, and never replaces it', async () => {
    const env = { EVALS: await fakeD1(), RL_SALT: 't' };
    expect((await call(env, { put: [[KEY, VAL]] }, '1.1.1.1')).body).toEqual({ saved: 1, agreed: 0 });
    expect((await call(env, { put: [[KEY, VAL]] }, '1.1.1.1')).body.agreed).toBe(0);
    expect((await call(env, { get: [KEY] })).body.hits).toEqual({});
    // a different value from someone else does not count
    const other = { lines: [{ pv: ['e7e5'], score: { cp: 900 } }] };
    expect((await call(env, { put: [[KEY, other]] }, '2.2.2.2')).body.agreed).toBe(0);
    expect((await call(env, { put: [[KEY, VAL]] }, '3.3.3.3')).body.agreed).toBe(1);
    expect((await call(env, { get: [KEY, 'junk'] })).body.hits).toEqual({ [KEY]: VAL });
    // once served, the waiting values are gone and later ones are not kept
    await call(env, { put: [[KEY, other]] }, '4.4.4.4');
    await call(env, { put: [[KEY, other]] }, '2.2.2.2');
    expect((await call(env, { get: [KEY] })).body.hits).toEqual({ [KEY]: VAL });
    expect(env.EVALS.db.prepare('SELECT count(*) n FROM cand WHERE k = ?').get(KEY)).toEqual({ n: 0 });
  });
  it('treats one IPv6 /64 as one sender', async () => {
    expect(sender(new Request('https://x', { headers: { 'cf-connecting-ip': '2001:db8:0:5::1' } }))).toBe(sender(new Request('https://x', { headers: { 'cf-connecting-ip': '2001:0db8:0000:0005:ffff:1:2:3' } })));
    const env = { EVALS: await fakeD1() };
    await call(env, { put: [[KEY, VAL]] }, '2001:db8:0:5::1');
    expect((await call(env, { put: [[KEY, VAL]] }, '2001:db8:0:5::2')).body.agreed).toBe(0);
    expect((await call(env, { put: [[KEY, VAL]] }, '2001:db8:0:6::2')).body.agreed).toBe(1);
  });
  it('drops bad keys and values', async () => {
    const env = { EVALS: await fakeD1() };
    const bad: unknown[] = [
      ['sf19-lite|150000|3|8/8/8 w - - 0', VAL],
      ['sf19-lite|12345|3|' + FEN, VAL],
      ['other|150000|3|' + FEN, VAL],
      [KEY, { lines: [{ pv: ['e7e9'], score: { cp: 1 } }] }],
      [KEY, { lines: [{ pv: ['e7e5'], score: { cp: 1, mate: 2 } }] }],
      [KEY, { lines: [{ pv: ['e7e5'], score: { cp: 1 } }], terminal: 'checkmate' }],
      [KEY, { lines: new Array(4).fill({ pv: ['e7e5'], score: { cp: 1 } }) }],
      [KEY, { lines: [{ pv: new Array(65).fill('e7e5'), score: { cp: 1 } }] }],
      [KEY, { lines: [], depth: 3 }],
      [KEY, { lines: [{ pv: ['e7e5'], score: { cp: 1 }, who: 'me' }], depth: 1.5 }],
    ];
    expect((await call(env, { put: bad })).body).toEqual({ saved: 0 });
    // extra fields are stripped, never stored
    await call(env, { put: [[KEY, { ...VAL, user: 'x' }]] }, '5.5.5.5');
    await call(env, { put: [[KEY, VAL]] }, '6.6.6.6');
    expect((await call(env, { get: [KEY] })).body.hits).toEqual({ [KEY]: VAL });
    expect((await call(env, { nope: 1 })).status).toBe(400);
  });
  it('rate-limits writes per sender per hour', async () => {
    const env = { EVALS: await fakeD1() };
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await call(env, { put: [[KEY, VAL]] }, '7.7.7.7')).status;
    expect(last).toBe(429);
    expect((await call(env, { put: [[KEY, VAL]] }, '8.8.8.8')).status).toBe(200);
  });
});
