import { describe, expect, it } from 'vitest';
import { Voice, classifyMove, coach, gameSummary, gameType, retryText, type MoveReview, type PlyMove, type PosEval } from '../src';

const mv = (over: Partial<PlyMove> = {}): PlyMove => ({
  ply: 1, color: 'white', uci: 'e2e4', san: 'e4', fenBefore: '', fenAfter: '', legal: 20, book: false, recapture: false, ...over,
});
const NO_NUMBERS = /[+−-]\d|\d\.\d|\(\s*[+-]?\d|%|centipawn|eval/i;

describe('coach: bad moves name what goes wrong', () => {
  const m = mv({ ply: 1, uci: 'h1h5', san: 'Qh5', fenBefore: '4k3/8/5n2/8/8/8/8/4K2Q w - - 0 1', fenAfter: '4k3/8/5n2/7Q/8/8/8/4K3 b - - 1 1' });
  const before: PosEval = { lines: [{ pv: ['e1d2'], score: { cp: 900 } }] };
  const after: PosEval = { lines: [{ pv: ['f6h5', 'e1d2'], score: { cp: 300 } }] };
  const r = classifyMove(m, before, after, undefined);
  it('hanging queen, you form', () => {
    expect(r.label).toBe('blunder');
    const c = coach({ move: m, review: r, before, after, you: 'white' });
    expect(c.text).toMatch(/Nxh5/);
    expect(c.text).toMatch(/queen on h5/);
    expect(c.text).toMatch(/\b(you|your|Your)\b/);
    expect(c.tags).toContain('hung-piece');
    expect(c.headline).toBe('Hung a piece');
    expect(c.line?.from).toBe('after');
    expect(c.mood).toBe('concerned');
    expect(c.text).not.toMatch(NO_NUMBERS);
  });
  it('the same move, neutral form, names the colour or you as the one who gains', () => {
    const c = coach({ move: m, review: r, before, after, you: 'black' });
    expect(c.text).not.toMatch(/\byour\b/i);
    expect(c.text).toMatch(/queen on h5/);
    const s = coach({ move: m, review: r, before, after });
    expect(s.text).not.toMatch(/\byou\b/i);
  });
  it('allowed mate, no numbers in the speech', () => {
    const m2 = mv({ uci: 'a1b1', san: 'Rb1', fenBefore: '6k1/8/8/8/8/8/5PPP/R5K1 w - - 0 1', fenAfter: '6k1/8/8/8/8/8/5PPP/1R4K1 b - - 1 1' });
    const b2: PosEval = { lines: [{ pv: ['h2h3'], score: { cp: 0 } }] };
    const a2: PosEval = { lines: [{ pv: ['g8f8'], score: { mate: 2 } }] };
    const c = coach({ move: m2, review: classifyMove(m2, b2, a2, undefined), before: b2, after: a2, you: 'white' });
    expect(c.text).toMatch(/forced mate|mating attack|force mate/);
    expect(c.text).not.toMatch(NO_NUMBERS);
    expect(c.tags).toEqual(['allowed-mate']);
  });
  it('allowed mate in one names the mating move', () => {
    // Kg1 with no luft; Ra2?? leaves the back rank and lets Rd1 mate
    const m3 = mv({ uci: 'a1a2', san: 'Ra2', fenBefore: '3r2k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', fenAfter: '3r2k1/5ppp/8/8/8/8/R4PPP/6K1 b - - 1 1' });
    const b3: PosEval = { lines: [{ pv: ['h2h3'], score: { cp: 0 } }] };
    const a3: PosEval = { lines: [{ pv: ['d8d1'], score: { mate: 1 } }] };
    const c = coach({ move: m3, review: classifyMove(m3, b3, a3, undefined), before: b3, after: a3, you: 'white' });
    expect(c.text).toMatch(/Rd1#/);
    expect(c.text).toMatch(/mate/);
  });
  it('missed fork: the best move idea goes in the speech or the explanation', () => {
    const fen = 'r3k3/8/8/1N6/8/8/P7/4K3 w - - 0 1';
    const m4 = mv({ uci: 'a2a3', san: 'a3', fenBefore: fen, fenAfter: 'r3k3/8/8/1N6/8/P7/8/4K3 b - - 0 1' });
    const b4: PosEval = { lines: [{ pv: ['b5c7', 'e8d7', 'c7a8'], score: { cp: 600 } }, { pv: ['a2a3', 'a8a3'], score: { cp: 0 } }] };
    const a4: PosEval = { lines: [{ pv: ['e8d7'], score: { cp: 0 } }] };
    const r4 = classifyMove(m4, b4, a4, undefined);
    const c = coach({ move: m4, review: r4, before: b4, after: a4, you: 'white' });
    expect(c.text + ' ' + (c.explain ?? '')).toMatch(/Nc7\+.* (forks|attacks|hits) the king and the rook on a8/);
    expect(c.tags[0]).toBe('missed-fork');
    expect(c.text).toMatch(/A fork is/);
  });
});

describe('coach: good moves', () => {
  it('names the fork and does not repeat the definition', () => {
    const v = new Voice(0);
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    const m = mv({ uci: 'b5c7', san: 'Nc7+', fenBefore: fen, fenAfter: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 1 1' });
    const before: PosEval = { lines: [{ pv: ['b5c7', 'e8d7', 'c7a8'], score: { cp: 600 } }] };
    const after: PosEval = { lines: [{ pv: ['e8d7', 'c7a8'], score: { cp: -600 } }] };
    const r = classifyMove(m, before, after, undefined);
    const c1 = coach({ move: m, review: r, before, after, you: 'white', voice: v });
    expect(c1.idea).toBe('fork');
    expect(c1.text).toMatch(/the king and the rook on a8/);
    expect(c1.text).toMatch(/A fork is/);
    const c2 = coach({ move: { ...m, ply: 21 }, review: { ...r, ply: 21 }, before, after, you: 'white', voice: v });
    expect(c2.text).not.toMatch(/A fork is/);
    expect(c2.text).not.toBe(c1.text);
    // same spot again: same words
    expect(coach({ move: m, review: r, before, after, you: 'white', voice: v }).text).toBe(c1.text);
  });
  it('a recapture is called a recapture, without praise', () => {
    const m = mv({ ply: 4, color: 'black', uci: 'd8d5', san: 'Qxd5', recapture: true, fenBefore: 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', fenAfter: 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3' });
    const before: PosEval = { lines: [{ pv: ['d8d5', 'b1c3'], score: { cp: -30 } }] };
    const after: PosEval = { lines: [{ pv: ['b1c3'], score: { cp: 30 } }] };
    const r = classifyMove(m, before, after, undefined);
    const c = coach({ move: m, review: r, before, after });
    expect(c.text).toMatch(/takes back the pawn|recaptures the pawn|wins the pawn back/);
    expect(c.text).not.toMatch(/!/);
  });
  it('forced moves are never praised', () => {
    const m = mv({ legal: 1, uci: 'a1b2', san: 'Kb2', fenBefore: 'k7/8/8/8/8/8/8/K6r w - - 0 1', fenAfter: 'k7/8/8/8/8/8/1K6/7r b - - 1 1' });
    const before: PosEval = { lines: [{ pv: ['a1b2'], score: { cp: 0 } }] };
    const after: PosEval = { lines: [{ pv: ['h1h2'], score: { cp: 0 } }] };
    for (const you of ['white', 'black', undefined] as const) {
      const c = coach({ move: m, review: classifyMove(m, before, after, undefined), before, after, you });
      expect(c.text).toMatch(/only|Forced|nothing else/i);
      expect(c.text).not.toMatch(/!|Nice|Great|Good/);
    }
  });
  it('a long mating run does not repeat itself', () => {
    const v = new Voice(0);
    const fen = '6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1';
    const seen = new Set<string>();
    for (let k = 0; k < 4; k++) {
      const m = mv({ ply: 41 + 2 * k, uci: 'a1a2', san: 'Ra2', fenBefore: fen, fenAfter: '6k1/5ppp/8/8/8/8/R7/4R1K1 b - - 1 1' });
      const before: PosEval = { lines: [{ pv: ['a1a2'], score: { mate: 3 } }] };
      const after: PosEval = { lines: [{ pv: ['h7h6'], score: { mate: -3 } }] };
      const r: MoveReview = { ...classifyMove(m, before, after, undefined), ply: m.ply };
      const c = coach({ move: m, review: r, before, after, you: 'white', voice: v });
      expect(c.text).toMatch(/mate/i);
      seen.add(c.text);
    }
    expect(seen.size).toBe(4);
  });
  it('the side being mated is not praised', () => {
    const m = mv({ color: 'black', ply: 2, uci: 'g8f8', san: 'Kf8', fenBefore: '6k1/5ppp/8/8/8/8/8/R5K1 b - - 0 1', fenAfter: '5k2/5ppp/8/8/8/8/8/R5K1 w - - 1 2' });
    const before: PosEval = { lines: [{ pv: ['g8f8'], score: { mate: -2 } }, { pv: ['h7h6'], score: { mate: -1 } }] };
    const after: PosEval = { lines: [{ pv: ['a1a8'], score: { mate: 2 } }] };
    const c = coach({ move: m, review: classifyMove(m, before, after, undefined), before, after, you: 'white' });
    expect(c.text).toMatch(/mated|defence|Nothing saves/);
    expect(c.text).not.toMatch(/!/);
  });
  it('book moves say the idea and the opening', () => {
    const m = mv({ book: true, uci: 'e2e4', san: 'e4', fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' });
    const before: PosEval = { lines: [{ pv: ['e2e4'], score: { cp: 30 } }] };
    const after: PosEval = { lines: [{ pv: ['e7e5'], score: { cp: -30 } }] };
    const c = coach({ move: m, review: classifyMove(m, before, after, undefined), before, after, you: 'white', opening: "King's Pawn Game", newOpening: true });
    expect(c.text).toMatch(/book|theory/);
    expect(c.text).toMatch(/centre|middle/);
    expect(c.text).toMatch(/King's Pawn Game/);
  });
});

describe('voice', () => {
  it('rotates variants and keeps a pick stable', () => {
    const v = new Voice(0);
    const list = ['a', 'b', 'c'];
    expect([v.pick(list, 'k', '1'), v.pick(list, 'k', '2'), v.pick(list, 'k', '3'), v.pick(list, 'k', '4')]).toEqual(['a', 'b', 'c', 'a']);
    expect(v.pick(list, 'k', '2')).toBe('b');
  });
});

describe('retry', () => {
  it('names the idea of a found move', () => {
    expect(retryText({ fenBefore: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', uci: 'b5c7', san: 'Nc7+', cont: ['e8d7', 'c7a8'], found: true })).toMatch(/Nc7\+ .*king and the rook on a8/);
    expect(retryText({ fenBefore: '4k3/8/5n2/8/8/8/8/4K2Q w - - 0 1', uci: 'h1h5', san: 'Qh5', cont: ['f6h5'], found: false })).toMatch(/Nxh5/);
  });
});

describe('game summary', () => {
  const series = (eps: number[]): MoveReview[] => eps.map((e, i) => ({
    ply: i + 1, color: i % 2 ? 'black' : 'white', label: 'best', loss: 0, epBest: i % 2 ? 1 - (eps[i - 1] ?? 0.5) : (eps[i - 1] ?? 0.5), epAfter: i % 2 ? 1 - e : e, accuracy: 100, rank: 0,
  }));
  it('types', () => {
    expect(gameType([0.5, 0.52, 0.48, 0.55, 0.5], '1/2-1/2')).toBe('balanced');
    expect(gameType([0.5, 0.6, 0.7, 0.8, 0.9, 1], '1-0')).toBe('smooth');
    expect(gameType([0.5, 0.7, 0.85, 0.6, 0.3, 0.1, 0], '0-1')).toBe('giveaway');
    expect(gameType([0.5, 0.7, 0.5, 0.3, 0.5, 0.7, 0.5, 0.3, 0.5, 0.7, 1], '1-0')).toBe('wild');
    expect(gameType([0.5, 0.7, 0.75, 0.5, 0.3, 0.25, 0.5, 0.5], '1/2-1/2')).toBe('tense');
    expect(gameType([0.5, 0.7, 0.85, 0.6, 0.3, 0.15], '0-1')).toBe('giveaway');
    expect(gameType([0.5, 0.7, 0.6, 0.3, 0.1, 0], '0-1')).toBe('sharp');
    const flat = Array.from({ length: 30 }, () => 0.5);
    expect(gameType([...flat, 0.9, 0.95, 1], '1-0')).toBe('sudden');
  });
  it('a line for you, and one for a spectator', () => {
    const s = gameSummary(series([0.6, 0.7, 0.8, 0.9, 1]), { you: 'white', result: '1-0' });
    expect(s?.title).toBe('Smooth');
    expect(s?.line).toMatch(/you/i);
    const n = gameSummary(series([0.6, 0.7, 0.8, 0.9, 1]), { result: '1-0' });
    expect(n?.line).toMatch(/White/);
    const t = gameSummary(series([0.4, 0.3, 0.2, 0.15, 0.1]), { you: 'white', result: '1-0', termination: 'won on time' });
    expect(t?.line).toMatch(/clock/);
  });
});
