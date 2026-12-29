import { describe, expect, it } from 'vitest';
import { addDays, dayOf, qualifies, streakOf, xpOf, FREEZE_EVERY } from '../src/lib/loop/core';
import { answer, newSched, Rating } from '../src/lib/loop/sched';
import { cardsOf } from '../src/lib/loop/gamecards';
import { model, weakest, todayTheme } from '../src/lib/loop/weak';
import { clockOf, inTimeTrouble, lessonSkills, phaseOf } from '../src/lib/loop/skills';
import type { DeckCard } from '../src/lib/loop/deck.svelte';
import type { Lesson } from '../src/lib/learn/types';

const NOW = new Date(2026, 10, 19, 15).getTime();
const T = dayOf(NOW);
const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => addDays(T, from + i));

describe('streak', () => {
  it('counts days in a row up to today, and yesterday until tonight', () => {
    expect(streakOf(run(-4, 0), NOW).days).toBe(5);
    const y = streakOf(run(-4, -1), NOW);
    expect(y.days).toBe(4);
    expect(y.today).toBe(false);
    expect(streakOf(run(-9, -3), NOW).days).toBe(0);
  });
  it('earns a freeze every 7 days and uses it on a missed day by itself', () => {
    // 7 days, a miss, then 3 more: the freeze covers the miss
    const days = [...run(-11, -5), ...run(-3, -1)];
    const s = streakOf(days, NOW);
    expect(s.days).toBe(10);
    expect(s.frozen).toEqual([addDays(T, -4)]);
    expect(s.freezes).toBe(0);
  });
  it('ends when a missed day has no freeze', () => {
    const s = streakOf([...run(-11, -6), ...run(-4, -1)], NOW);
    expect(s.days).toBe(4);
    expect(s.best).toBe(6);
  });
  it('holds at most 3 freezes and says when the next comes', () => {
    const s = streakOf(run(-29, 0), NOW);
    expect(s.freezes).toBe(3);
    expect(s.nextFreeze).toBe(0);
    expect(streakOf(run(-2, 0), NOW).nextFreeze).toBe(FREEZE_EVERY - 3);
  });
});

describe('XP and what counts', () => {
  it('caps each source per day and weights learning', () => {
    expect(xpOf({ card: 60 })).toBe(100);
    expect(xpOf({ puzzle: 20, solved: 10 })).toBe(30);
    expect(xpOf({ solved: 80 })).toBe(150);
    expect(xpOf({ step: 3, review: 1, game: 20 })).toBe(30 + 20 + 50);
  });
  it('a day counts with a game, 5 puzzles, a step, 10 cards or a review', () => {
    expect(qualifies({ game: 1 })).toBe(true);
    expect(qualifies({ puzzle: 4 })).toBe(false);
    expect(qualifies({ puzzle: 5 })).toBe(true);
    expect(qualifies({ card: 9 })).toBe(false);
    expect(qualifies({ card: 10 })).toBe(true);
    expect(qualifies({ step: 1 })).toBe(true);
    expect(qualifies(undefined)).toBe(false);
  });
});

describe('FSRS (ts-fsrs) schedule', () => {
  it('a new card is due now; Good sends it days away, Again brings it back sooner', () => {
    const s0 = newSched(NOW);
    expect(s0.due).toBe(NOW);
    const s1 = answer(s0, Rating.Good, NOW);
    expect(s1.due - NOW).toBeGreaterThanOrEqual(86_400_000);
    const s2 = answer(s1, Rating.Good, s1.due);
    expect(s2.due - s1.due).toBeGreaterThan(s1.due - NOW);
    const s3 = answer(s2, Rating.Again, s2.due);
    expect(s3.lapses).toBe(1);
    expect(s3.due - s2.due).toBeLessThan(s2.due - s1.due);
  });
});

describe('cards from a reviewed game', () => {
  // White missed Nc7+, a fork of king and rook; Kd2 was as good (within 0.03), Ke2 was the move played
  const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 40';
  const after = 'r3k3/8/8/1N6/8/8/4K3/8 b - - 1 40';
  const g = {
    id: 'game1', title: 'You vs Bot', you: 'white' as const,
    moves: [{ ply: 79, color: 'white' as const, uci: 'e1e2', san: 'Ke2', fenBefore: fen, fenAfter: after, legal: 10, book: false, recapture: false }],
    reviews: [{ ply: 79, color: 'white' as const, label: 'mistake' as const, loss: 0.3, epBest: 0.86, epAfter: 0.5, accuracy: 40, best: 'b5c7', rank: -1 }],
    final: [
      { lines: [{ pv: ['b5c7', 'e8d7', 'c7a8'], score: { cp: 500 } }, { pv: ['e1d2'], score: { cp: 480 } }, { pv: ['e1e2'], score: { cp: 0 } }] },
      { lines: [{ pv: ['a8a2'], score: { cp: 0 } }] },
    ],
    clocks: [12], base: 180,
  };
  const { cards } = cardsOf(g, (s) => 'h' + s.length);
  it('makes one card: the best move, the moves as good, the move played', () => {
    expect(cards).toHaveLength(1);
    const c = cards[0];
    expect(c.moves).toEqual(['b5c7']);
    expect(c.ok).toEqual(['e1d2']);
    expect(c.bad).toEqual(['e1e2']);
    expect(c.src).toBe('game');
    expect(c.from).toBe('You vs Bot, move 40');
    expect(c.label).toBe('Mistake');
  });
  it('tags the tactic, the phase and time trouble', () => {
    const c = cards[0];
    expect(c.themes).toContain('fork');
    expect(c.themes).toContain('endgame');
    expect(c.themes).toContain('time');
    expect(c.time).toBe(true);
  });
  it('skips the other side and good moves', () => {
    const other = cardsOf({ ...g, you: 'black' }, (s) => s);
    expect(other.cards).toHaveLength(0);
  });
});

describe('weakness model and mastery', () => {
  const card = (themes: string[], src: DeckCard['src'] = 'game'): DeckCard => ({ id: 'x' + themes.join(), src, fen: '', moves: [], start: 0, ok: [], bad: [], themes, from: '', at: NOW - 86_400_000, f: newSched(NOW), log: [] });
  const base = { cards: [], themes: {}, lessons: [], used: {}, drills: {}, now: NOW };
  it('nothing known: level 0 and nothing to work on', () => {
    const s = model(base);
    expect(s.every((x) => x.level === 0)).toBe(true);
    expect(weakest(s)).toHaveLength(0);
    expect(todayTheme(s, [], 0)).toBe('fork');
    expect(todayTheme(s, ['pin'], 0)).toBe('pin');
  });
  it('a miss in a real game puts the skill first', () => {
    const s = model({ ...base, cards: [card(['skewer', 'middlegame'])], themes: { fork: { n: 10, ok: 4 } } });
    expect(weakest(s)[0].key).toBe('skewer');
    expect(todayTheme(s, [], 0)).toBe('skewer');
  });
  it('strong puzzle results outweigh an old miss: 93% of 40 mate in 1 is not ahead of 39% of 18 pins', () => {
    const s = model({ ...base, cards: [card(['mateIn1']), card(['mateIn1', 'opening'])], themes: { mateIn1: { n: 40, ok: 37 }, pin: { n: 18, ok: 7 } } });
    expect(weakest(s)[0].key).toBe('pin');
    // phases are never picked: you cannot practise "opening" on its own
    expect(weakest(s).some((x) => x.group === 'Phases')).toBe(false);
  });
  it('puzzles, lessons and real use raise the level; real use most', () => {
    const p = model({ ...base, themes: { pin: { n: 20, ok: 20 } } }).find((x) => x.key === 'pin')!;
    expect(p.level).toBe(2);
    const u = model({ ...base, themes: { pin: { n: 20, ok: 20 } }, used: { pin: { n: 3, at: NOW } }, lessons: [{ id: 'a', skills: ['pin'], done: true, mastered: true }] }).find((x) => x.key === 'pin')!;
    expect(u.level).toBe(4);
  });
  it('drills are measured against their target', () => {
    const s = model({ ...base, drills: { coords: { best: 15 } } }).find((x) => x.key === 'v:coords')!;
    expect(s.level).toBe(3);
  });
});

describe('skills', () => {
  const L = (title: string, about = ''): Lesson => ({ id: 'x', title, about, steps: [] });
  it('reads a lesson for what it teaches', () => {
    expect(lessonSkills(L('Forks with other pieces'))).toContain('fork');
    expect(lessonSkills(L('The board and its squares'))).not.toContain('pawnEndgame');
    expect(lessonSkills(L('The rule of the square'), true)).toEqual(expect.arrayContaining(['pawnEndgame', 'endgame']));
  });
  it('reads clocks and time trouble', () => {
    expect(clockOf(['[%clk 0:04:32]'])).toBe(272);
    expect(clockOf(['[%eval 0.3] [%clk 0:00:09.4]'])).toBeCloseTo(9.4);
    expect(clockOf(['no clock'])).toBeUndefined();
    expect(inTimeTrouble(25, 600)).toBe(true);
    expect(inTimeTrouble(50, 600)).toBe(true);
    expect(inTimeTrouble(90, 600)).toBe(false);
    expect(inTimeTrouble(undefined, 600)).toBe(false);
  });
  it('tells the phases apart', () => {
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1)).toBe('opening');
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 40)).toBe('middlegame');
    expect(phaseOf('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 60)).toBe('endgame');
  });
});
