import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { rate, START } from '../src/lib/puzzles/rating';
import { THEMES, THEME_GROUPS } from '../src/lib/puzzles/themes';
import { parseLines, bandOf } from '../src/lib/puzzles/data';
import { explain } from '../src/lib/puzzles/explain';
import { clockText } from '../src/lib/puzzles/util';

describe('puzzle rating', () => {
  it('goes up on a solve and down on a miss, more against a harder puzzle', () => {
    const up = rate(START, { rating: 1500, rd: 80 }, true);
    const down = rate(START, { rating: 1500, rd: 80 }, false);
    expect(up.r).toBeGreaterThan(1500);
    expect(down.r).toBeLessThan(1500);
    const hard = rate(START, { rating: 1900, rd: 80 }, true);
    expect(hard.r).toBeGreaterThan(up.r);
    expect(up.rd).toBeLessThan(START.rd);
  });
  it('settles: the deviation never drops under 60', () => {
    let g = START;
    for (let i = 0; i < 300; i++) g = rate(g, { rating: 1500, rd: 70 }, i % 2 === 0);
    expect(g.rd).toBeGreaterThanOrEqual(60);
    expect(Math.abs(g.r - 1500)).toBeLessThan(120);
  });
});

describe('why it works', () => {
  it('a mate in one says so, with the move number from the FEN', () => {
    const w = explain({ id: 'x', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 31', moves: ['a1a8'], start: 0, rating: 0, rd: 0, themes: [], plays: 0 });
    expect(w?.lines).toContain('Ra8# is mate.');
    expect(w?.line).toBe('31. Ra8#');
  });
  it('a lichess puzzle starts after the setup move and names the material won', () => {
    // black's king move sets it up and leaves the queen hanging; the answer takes it
    const w = explain({ id: 'y', fen: '4k3/8/8/3q4/8/8/3R4/4K3 b - - 0 40', moves: ['e8e7', 'd2d5'], start: 1, rating: 900, rd: 80, themes: [], plays: 0 });
    expect(w?.line).toBe('41. Rxd5');
    expect(w?.lines.join(' ')).toMatch(/queen/);
  });
  it('clock text', () => {
    expect(clockText(7_400)).toBe('0:07');
    expect(clockText(84_000)).toBe('1:24');
  });
});

describe('puzzle packs', () => {
  it('reads a shard line', () => {
    const [p] = parseLines('00008\tr6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24\tf2g3 e6e7 b2b1\t1819\t77\t0,2\t10446\n', ['crushing', 'x', 'long']);
    expect(p).toMatchObject({ id: '00008', rating: 1819, rd: 77, start: 1, themes: ['crushing', 'long'], plays: 10446 });
    expect(p.moves).toEqual(['f2g3', 'e6e7', 'b2b1']);
  });
  it('bands clamp to the packs', () => {
    expect(bandOf(150)).toBe(400);
    expect(bandOf(1549)).toBe(1500);
    expect(bandOf(3400)).toBe(3000);
  });
  it('every theme name is unique and every theme in the pack has a name', () => {
    const keys = THEME_GROUPS.flatMap((g) => g.themes.map((t) => t.key));
    expect(new Set(keys).size).toBe(keys.length);
    const ix = new URL('../public/puzzles/v1/index.json', import.meta.url);
    if (!existsSync(ix)) return; // the pack is built  (scripts/puzzles/build.py)
    const themes: string[] = JSON.parse(readFileSync(ix, 'utf8')).themes;
    expect(themes.filter((t) => !THEMES.has(t))).toEqual([]);
  });
});
