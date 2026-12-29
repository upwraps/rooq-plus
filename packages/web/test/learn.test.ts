import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { Position } from '@rooq/rules';
import { hangingSquares } from '../src/lib/learn/attacks';
import { knightDistance, isKnightJump, knightFen, squareColour, LADDER } from '../src/lib/learn/drills';
import type { Pack } from '../src/lib/learn/types';

const PACK = 'packages/web/public/learn/v1/pack.json';

describe('learn drills', () => {
  it('knight distances', () => {
    expect(knightDistance('a1', 'b3')).toBe(1);
    expect(knightDistance('a1', 'h8')).toBe(6);
    expect(knightDistance('d4', 'd5')).toBe(3);
    expect(isKnightJump('g1', 'f3')).toBe(true);
    expect(isKnightJump('g1', 'g3')).toBe(false);
    expect(knightFen('e4')).toBe('8/8/8/8/4N3/8/8/8 w - - 0 1');
  });
  it('square colours', () => {
    expect(squareColour('a1')).toBe('dark');
    expect(squareColour('h1')).toBe('light');
    expect(squareColour('d5')).toBe('light');
    expect(squareColour('g7')).toBe('dark');
  });
  it('the ladder targets are reachable numbers', () => {
    for (const d of LADDER) expect(d.target).toBeGreaterThan(0);
  });
  it('hanging pieces', () => {
    // the knight on e5 is attacked by the pawn on d6... no: by the knight on c6 and not defended
    expect(hangingSquares('4k3/8/2n5/4N3/8/8/8/4K3 w - - 0 1').sort()).toEqual(['c6', 'e5']);
    // a defended rook attacked by a pawn still hangs (cheaper attacker)
    expect(hangingSquares('4k3/8/8/3p4/4R3/4R3/8/4K3 w - - 0 1')).toContain('e4');
    // a defended knight attacked by a knight does not hang
    // (the pawn on d4 hangs to the knight on c6 in turn)
    expect(hangingSquares('4k3/8/2n5/4N3/3P4/8/8/4K3 w - - 0 1').sort()).toEqual(['c6', 'd4']);
  });
});

describe.skipIf(!existsSync(PACK))('learn pack', () => {
  const pack: Pack = existsSync(PACK) ? JSON.parse(readFileSync(PACK, 'utf8')) : ({} as Pack);
  const lessons = existsSync(PACK) ? [...pack.units.flatMap((u) => u.lessons), ...pack.endgames] : [];
  it('has units 1 to 5, each with lessons, and a checkpoint in units 2 to 5', () => {
    expect(pack.units.map((u) => u.n)).toEqual([1, 2, 3, 4, 5]);
    for (const u of pack.units) {
      expect(u.lessons.length).toBeGreaterThan(3);
      if (u.n > 1) expect(u.lessons.at(-1)!.check).toBe(true);
    }
    expect(pack.endgames.length).toBeGreaterThanOrEqual(8);
  });
  it('step ids are unique', () => {
    const ids = lessons.flatMap((l) => l.steps.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('every position is legal, every move of every find step is legal, alternatives are legal on the last move', () => {
    for (const l of lessons) for (const s of l.steps) {
      const pos = Position.fromFen(s.fen);
      expect(pos, l.id).toBeTruthy();
      if (s.t !== 'find') continue;
      let fen = s.fen;
      s.moves.forEach((m, i) => {
        const p = Position.fromFen(fen);
        const code = p.legalCodes().find((c) => p.uci(c) === m);
        expect(code, l.id + ' ' + s.id + ' move ' + i + ' ' + m).not.toBeUndefined();
        if (i === s.moves.length - 1) for (const a of s.alts ?? []) expect(p.legalCodes().some((c) => p.uci(c) === a), s.id + ' alt ' + a).toBe(true);
        p.make(code!); p.commit(); fen = p.fen();
      });
    }
  });
  it('choose steps have exactly one right answer; squares are squares; play steps have a limit', () => {
    for (const l of lessons) for (const s of l.steps) {
      if (s.t === 'choose') expect(s.options.filter((o) => o.ok).length, s.id).toBe(1);
      if (s.t === 'squares') for (const q of s.squares) expect(q).toMatch(/^[a-h][1-8]$/);
      if (s.t === 'play') expect(s.limit).toBeGreaterThan(0);
    }
  });
  it('drill positions: every listed mate mates, every hanging list matches the rules', () => {
    expect(pack.drills.mate1.length).toBeGreaterThan(50);
    for (const m of pack.drills.mate1) for (const u of m.mates) {
      const p = Position.fromFen(m.fen);
      const c = p.legalCodes().find((x) => p.uci(x) === u)!;
      p.make(c); p.commit();
      expect(p.isCheckmate()).toBe(true);
    }
    for (const h of pack.drills.hang) expect(hangingSquares(h.fen).sort()).toEqual([...h.hanging].sort());
  });
});
