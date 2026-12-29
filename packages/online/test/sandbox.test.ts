import { describe, expect, it } from 'vitest';
import { CLAIM_MS, createSandbox, rulesFrom, Table, type SandboxGame } from '../src/sandbox';
import * as E from '../../web/src/lib/sandbox/engine';
import { fogged } from '../../web/src/lib/sandbox/record';
import { mixRules } from '../../web/src/lib/sandbox/variants';

const A = 'a'.repeat(32), B = 'b'.repeat(32), C = 'c'.repeat(32);
const make = (variant: string, rules?: unknown, color = 'white') => createSandbox({ code: 'ABCDEF', variant, rules, color, key: A, name: 'Ann', now: 1000 });
const table = (variant: string, rules?: unknown) => { const t = new Table(JSON.parse(JSON.stringify(make(variant, rules)!)) as SandboxGame); expect(t.join(B, 'Bob', 1100)).toBe(1); return t; };
const first = (t: Table) => E.legal(t.live, t.g.rules)[0];

describe('an online Sandbox game', () => {
  it('starts when the second player sits down; a third cannot', () => {
    const t = new Table(make('atomic')!);
    expect(t.g.status).toBe('waiting'); expect(t.join(A, 'Ann', 1050)).toBe(0); expect(t.g.status).toBe('waiting');
    expect(t.join(B, 'Bob', 1100)).toBe(1); expect(t.g.status).toBe('playing'); expect(t.join(C, 'Cy', 1200)).toBe(null); expect(t.join(B, 'Bob', 1300)).toBe(1);
  });
  it('only takes legal moves, in turn, from the right position', () => {
    const t = table('duck'), m = first(t);
    expect(t.move(1, m, 0, 2000)).toBeTruthy(); expect(t.move(0, m, 1, 2000)).toBeTruthy(); expect(t.move(0, 12345678, 0, 2000)).toBeTruthy(); expect(t.move(0, 'x', 0, 2000)).toBeTruthy();
    expect(t.move(0, m, 0, 2000)).toBe(null); expect(t.live.duckTurn).toBe(true); expect(t.move(0, first(t), 1, 2000)).toBe(null); expect(t.live.turn).toBe(1);
  });
  it('a whole random game on the server replays to the same position', () => {
    for (const v of ['total-chaos', 'dice', 'crazyhouse', 'fairy-lottery']) {
      const t = table(v); let x = 5;
      for (let i = 0; i < 120 && t.g.status === 'playing'; i++) { const ms = E.legal(t.live, t.g.rules); x = (x * 48271) % 2147483647; expect(t.move(t.live.turn, ms[x % ms.length], t.g.moves.length, 3000)).toBe(null); }
      const again = new Table(JSON.parse(JSON.stringify(t.g)));
      expect(E.keyOf(again.live)).toBe(E.keyOf(t.live));
    }
  });
  it('resign, draw, takeback, rematch, claim', () => {
    let t = table('torpedo');
    expect(t.offer(0, 'takeback', 'offer', 1)).toBeTruthy();
    t.move(0, first(t), 0, 1); t.move(1, first(t), 1, 1);
    expect(t.offer(0, 'takeback', 'offer', 1)).toBe(null); expect(t.offer(0, 'takeback', 'accept', 1)).toBeTruthy(); expect(t.g.moves.length).toBe(2);
    expect(t.offer(1, 'takeback', 'accept', 1)).toBe(null); expect(t.g.moves.length).toBe(0); expect(t.states.length).toBe(1);
    t.offer(0, 'draw', 'offer', 1); t.offer(1, 'draw', 'accept', 1); expect(t.g.over).toEqual({ winner: -1, why: 'agreed' }); expect(t.g.score).toEqual([0.5, 0.5]);
    const seed = t.g.seed; t.offer(1, 'rematch', 'offer', 2); t.offer(0, 'rematch', 'accept', 2);
    expect(t.g.status).toBe('playing'); expect(t.g.n).toBe(2); expect(t.g.seed).not.toBe(seed); expect(t.seat(A)).toBe(1);
    t.resign(1, 3); expect(t.g.score).toEqual([1.5, 0.5]);
    t = table('ice'); expect(t.claim(0, 5000)).toBeTruthy(); t.away(1, true, 5000); expect(t.claim(0, 5000 + CLAIM_MS - 1)).toBeTruthy(); expect(t.claim(0, 5000 + CLAIM_MS)).toBe(null); expect(t.g.over?.why).toBe('left');
  });
  it('fog: a page is never sent what its player cannot see', () => {
    const t = table('fog-of-war');
    for (let i = 0; i < 30 && t.g.status === 'playing'; i++) {
      for (const c of [0, 1] as E.Side[]) {
        const v = t.view(c, { n: 0, k: 0 }, 1);
        expect(v.moves).toBeUndefined(); expect(v.seed).toBeUndefined();
        v.fog!.states.forEach((s, k) => { const see = E.sees(t.states[k], t.g.rules, c); expect(s.seed).toBe(0); s.b.forEach((p, q) => { if (p && E.sideOf(p) !== c) expect(see.has(q)).toBe(true); else expect(p).toBe(E.sideOf(t.states[k].b[q]) === c ? t.states[k].b[q] : 0); }); });
        v.fog!.sans.forEach((x, k) => { if (t.states[k].turn !== c) expect(x.startsWith('?')).toBe(true); });
        expect(v.fog!.open.length > 0).toBe(t.live.turn === c);
      }
      const ms = E.legal(t.live, t.g.rules); t.move(t.live.turn, ms[(i * 13) % ms.length], t.g.moves.length, 1);
    }
    // only what is new is sent again
    expect(t.view(0, { n: 1, k: t.states.length - 1 }, 1).fog?.states.length ?? 1).toBe(1);
    expect(fogged(t.live, t.g.rules, 0).seed).toBe(0);
  });
});

describe('rules sent by a page', () => {
  const piece = { id: 'x', name: 'Comet', l: 'c', look: 'n90', steps: [{ x: 0, y: 3, n: 1, on: 3 }] };
  const none = [-1, -1, -1, -1, -1, -1], knights = [-1, -1, 0, -1, -1, -1];
  it('a mix is rebuilt, never taken as sent', () => {
    const r = rulesFrom('mix', { ...mixRules('normal', ['duck', 'explode'], true), evil: 1, checks: 0, pieces: [{ ...piece, name: '<b>Comet</b> www.x.com', look: 'n90" onload=1', extra: 1 }], swap: [knights, knights] })!;
    expect(r.duck && r.explode).toBe(true); expect(r.royal).toBe('capture'); expect('evil' in r).toBe(false);
    expect(r.pieces![0].name).toBe('Piece'); expect(r.pieces![0].look).toBe('n180'); expect(Object.keys(r.pieces![0]).sort()).toEqual(['id', 'l', 'look', 'name', 'steps']);
    expect(rulesFrom('mix', { start: 'normal', explode: true, rifle: true })!.rifle).toBeUndefined();
  });
  it('nonsense is refused', () => {
    for (const bad of [null, {}, { start: 'fen', fen: 'x' }, { start: 'normal', pieces: [piece] }, { start: 'normal', pieces: [{ ...piece, steps: [] }], swap: [none, none] }, { start: 'normal', pieces: [{ ...piece, steps: [{ x: 99, y: 0, n: 1, on: 3 }] }], swap: [none, none] }, { start: 'normal', pieces: [{ ...piece, steps: [{ x: 0, y: 0, n: 7, on: 3 }] }], swap: [none, none] }, { start: 'normal', pieces: [piece], swap: [[9, 9, 9, 9, 9, 9], none] }, { start: 'normal', pieces: Array(9).fill(piece), swap: [none, none] }]) expect(make('mix', bad)).toBe(null);
    expect(make('no-such-variant')).toBe(null);
    // a piece that hits the king from move one
    expect(make('mix', { start: 'normal', pieces: [{ ...piece, steps: [{ x: 0, y: 7, n: 1, on: 3 }] }], swap: [[-1, -1, -1, -1, -1, 0], none], kingAs: [0, -1] })).toBe(null);
  });
});
