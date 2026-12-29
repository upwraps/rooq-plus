import { describe, expect, it } from 'vitest';
import { readPlacement, writePlacement, START } from '../src/placement';
import { ghostDests } from '../src/ghostmoves';
import { planMotion, easeInOut } from '../src/motion';
import { layoutInk, slotOf, snapTarget } from '../src/ink';
import type { Piece } from '../src/types';

const P = (s: string) => readPlacement(s);

describe('placement strings (spec 2, vectors 75-76)', () => {
  it('reads and writes the start position', () => {
    expect(writePlacement(readPlacement('start'))).toBe(START);
    expect(writePlacement(readPlacement(START + ' w KQkq - 0 1'))).toBe(START);
  });
  it('ignores a crazyhouse pocket and keeps promoted marks', () => {
    const m = readPlacement('rnbQ~kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[Pp] w - - 0 1');
    expect(m.get('d8')).toEqual({ role: 'queen', color: 'white', promoted: true });
    expect(writePlacement(m)).toBe('rnbQ~kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  });
  it('skips unknown letters and extra ranks', () => {
    const m = readPlacement('8/8/8/8/8/8/8/4K2X/8');
    expect(m.size).toBe(1);
  });
});

describe('geometric premoves (spec 12.3, vectors 42, 43, 51, 52)', () => {
  it('pawn on its first two ranks', () => {
    expect(ghostDests('e2', P('start'), 'white', true).sort()).toEqual(['d3', 'e3', 'e4', 'f3']);
  });
  it('rook ignores blockers', () => {
    const d = ghostDests('a1', P('start'), 'white', true);
    expect(d.length).toBe(14);
    expect(d).toContain('a8');
    expect(d).toContain('h1');
  });
  it('black king with both rooks', () => {
    const d = ghostDests('e8', P('r3k2r/8/8/8/8/8/8/4K3'), 'black', true).sort();
    expect(d).toEqual(['a8', 'c8', 'd7', 'd8', 'e7', 'f7', 'f8', 'g8', 'h8']);
  });
  it('black pawn off its first ranks', () => {
    expect(ghostDests('f6', P('4k3/8/5p2/8/8/8/8/4K3'), 'black', true).sort()).toEqual(['e5', 'f5', 'g5']);
  });
  it('castle switch and host filter', () => {
    expect(ghostDests('e8', P('r3k2r/8/8/8/8/8/8/4K3'), 'black', false).sort()).toEqual(['d7', 'd8', 'e7', 'f7', 'f8']);
    expect(ghostDests('e2', P('start'), 'white', true, (c) => c.dest !== 'e4').sort()).toEqual(['d3', 'e3', 'f3']);
  });
});

describe('animation planning (spec 10.4, vectors 28, 36, 37)', () => {
  it('a single slide', () => {
    const plan = planMotion(P('start'), P('rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R'))!;
    expect([...plan.slides]).toEqual([['f3', [6, 0]]]);
    expect(plan.fades).toEqual([]);
  });
  it('pairs nearest same-type pieces, never twice', () => {
    const plan = planMotion(P('8/8/8/8/8/8/8/1N4N1'), P('8/8/8/8/8/2N2N2/8/8'))!;
    expect(plan.slides.get('c3')).toEqual([1, 0]);
    expect(plan.slides.get('f3')).toEqual([6, 0]);
  });
  it('captured piece fades', () => {
    const plan = planMotion(P('8/8/8/4p3/3P4/8/8/8'), P('8/8/8/4P3/8/8/8/8'))!;
    expect(plan.slides.get('e5')).toEqual([3, 3]);
    expect(plan.fades.map((f) => f.key)).toEqual(['e5']);
  });
  it('promotion: pawn fades, queen appears', () => {
    const plan = planMotion(P('4P3/8/8/8/8/8/8/8'), P('4Q3/8/8/8/8/8/8/8'))!;
    expect(plan.slides.size).toBe(0);
    expect(plan.fades[0].piece).toEqual<Piece>({ role: 'pawn', color: 'white' });
  });
  it('no change, no plan; easing is halfway at half time', () => {
    expect(planMotion(P('start'), P('start'))).toBeUndefined();
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
  });
  it('a jump of several moves is not animated: no slides, no fades', () => {
    const plan = planMotion(P('start'), P('r1bk3r/p2pBpNp/n4n2/1p1NP2P/6P1/3P4/P1P1K3/q5b1'))!;
    expect(plan.jump).toBe(true);
    expect(plan.slides.size).toBe(0);
    expect(plan.fades.length).toBe(0);
    // castling changes four squares and still slides
    const castle = planMotion(P('r3k2r/8/8/8/8/8/8/R3K2R'), P('r3k2r/8/8/8/8/8/8/R4RK1'))!;
    expect(castle.jump).toBeFalsy();
    expect(castle.slides.size).toBe(2);
  });
});

describe('ink layout (spec 13.4, 13.9, vectors 58, 61)', () => {
  it('converging arrows within 3 slots are shortened', () => {
    const items = layoutInk([{ orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'd2', dest: 'e4', brush: 'green' }]);
    expect(items.every((i) => i.shortened)).toBe(true);
    const apart = layoutInk([{ orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'e6', dest: 'e4', brush: 'green' }]);
    expect(apart.some((i) => i.shortened)).toBe(false);
  });
  it('the live shape counts but is not shortened', () => {
    const items = layoutInk([{ orig: 'e2', dest: 'e4', brush: 'green' }], { orig: 'd2', dest: 'e4', brush: 'red' });
    expect(items[0].shortened).toBe(true);
    expect(items[1].shortened).toBeFalsy();
  });
  it('slots are 22.5 degrees', () => {
    expect(slotOf('e2', 'e4')).toBe(4);
    expect(slotOf('e4', 'e2')).toBe(12);
    expect(slotOf('a1', 'h8')).toBe(2);
  });
  it('snapping never picks a square off the queen lines and knight jumps', () => {
    // pointer over b4 (file 1.5, rank 3.5) from a1
    const t = snapTarget('a1', 1.5, 3.5);
    expect(['a4', 'b3', 'c3', 'b2', 'a3', 'b2']).toContain(t);
    expect(t).not.toBe('b4');
    expect(snapTarget('a1', 0.5, 0.5)).toBe('a1');
  });
});
