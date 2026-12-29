import { describe, expect, it } from 'vitest';
import {
  abort, claim, claimDelay, createRoom, draw, expired, FIRST_MOVE_MS, join, move, nextAlarm, presence, rematch, resign,
  takeback, tick, view, KEEP_MS, type Room,
} from '../src/game';
import { compensate, compEstimate, flagGrace, newLag } from '../src/clock';
import { cleanName, newCode, readCode, CODE_RE, tcById } from '../src/protocol';
import { counts, partner, RateLimit } from '../src/lobby';

const A = 'a'.repeat(32), B = 'b'.repeat(32), C = 'c'.repeat(32);
const ON = { white: true, black: true };

function friend(tc = '5+3', now = 0): Room {
  const r = createRoom({ code: 'ABCDEF', tc: tcById(tc)!, kind: 'friend', white: { key: A, name: 'Sam', away: null }, now });
  expect(join(r, B, 'Alex', false, now)).toBe('black');
  return r;
}
/** plays moves alternately, each taking ms of thinking */
function playAll(r: Room, ucis: string[], t: number, ms = 1000, lag = 0): number {
  for (const u of ucis) {
    t += ms;
    const seat = r.ucis.length % 2 === 0 ? 'white' : 'black';
    expect(move(r, seat, u, r.ucis.length, lag, t)).toBeNull();
  }
  return t;
}

describe('joining', () => {
  it('the creator keeps a seat, the friend takes the other, a third person watches', () => {
    const r = createRoom({ code: 'ABCDEF', tc: tcById('5+3')!, kind: 'friend', black: { key: A, name: 'Sam', away: null }, now: 0 });
    expect(r.status).toBe('waiting');
    expect(join(r, A, 'Sam', false, 1)).toBe('black');
    expect(r.status).toBe('waiting');
    expect(join(r, B, 'Alex', false, 2)).toBe('white');
    expect(r.status).toBe('playing');
    expect(join(r, C, 'Kim', false, 3)).toBe('watch');
    expect(join(r, A, 'Sam R', false, 4)).toBe('black');
    expect(r.black!.name).toBe('Sam R');
  });
  it('a watch link never takes a seat', () => {
    const r = createRoom({ code: 'ABCDEF', tc: tcById('5+3')!, kind: 'friend', white: { key: A, name: 'Sam', away: null }, now: 0 });
    expect(join(r, B, 'Alex', true, 1)).toBe('watch');
    expect(r.status).toBe('waiting');
  });
  it('quick pair rooms start with both seats', () => {
    const r = createRoom({ code: 'ABCDEF', tc: tcById('3+0')!, kind: 'quick', white: { key: A, name: 'x', away: null }, black: { key: B, name: 'y', away: null }, now: 0 });
    expect(r.status).toBe('playing');
  });
});

describe('moves', () => {
  it('only legal moves, only on your turn, only for the current ply', () => {
    const r = friend();
    expect(move(r, 'black', 'e7e5', 0, 0, 1)).toBe('Not your move.');
    expect(move(r, 'white', 'e2e5', 0, 0, 1)).toBe('Not a legal move.');
    expect(move(r, 'white', 'hello', 0, 0, 1)).toBe('Not a move.');
    expect(move(r, 'white', 'e2e4', 3, 0, 1)).toBe('That move was for another position.');
    expect(move(r, 'white', 'e2e4', 0, 0, 1)).toBeNull();
    expect(move(r, 'white', 'e2e4', 0, 0, 2)).toBe('That move was for another position.');
    expect(r.ucis).toEqual(['e2e4']);
  });
  it('checkmate ends the game (fool\'s mate)', () => {
    const r = friend();
    playAll(r, ['f2f3', 'e7e5', 'g2g4', 'd8h4'], 0);
    expect(r.status).toBe('over');
    expect(r.result).toEqual({ winner: 'black', reason: 'checkmate' });
    expect(r.score[B]).toBe(1);
  });
  it('threefold repetition is a draw', () => {
    const r = friend();
    playAll(r, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'], 0);
    expect(r.result).toEqual({ winner: null, reason: 'repetition' });
  });
});

describe('clocks', () => {
  it('do not run until both sides have moved, then add the increment', () => {
    const r = friend('5+3');
    let t = playAll(r, ['e2e4', 'e7e5'], 0, 20_000);
    expect(r.clocks).toEqual({ white: 300_000, black: 300_000 });
    t = playAll(r, ['g1f3'], t, 10_000);
    expect(r.clocks.white).toBe(300_000 - 10_000 + 3000);
    expect(r.clk.at(-1)).toBe(293_000);
  });
  it('give back the reported lag, from a quota that refills a little each move', () => {
    const l = newLag(180, 0);
    expect(l.gain).toBe(870);
    expect(l.quota).toBe(2610);
    expect(compensate(l, 300)).toBe(300);
    expect(l.quota).toBe(2610 + 870 - 300);
    // a spike is rationed by the quota
    const s = newLag(60, 0);
    expect(compensate(s, 2000)).toBe(1170);
    expect(s.quota).toBe(390);
    expect(compensate(s, 2000)).toBe(390);
    expect(flagGrace(s)).toBeLessThanOrEqual(2000);
  });
  it('the estimate stays low so the clock waits rather than jumps', () => {
    const l = newLag(300, 3);
    for (const v of [200, 220, 180, 210, 190]) compensate(l, v);
    const e = compEstimate(l);
    expect(e).toBeGreaterThan(100);
    expect(e).toBeLessThan(200);
  });
  it('lag is taken off the move time', () => {
    const r = friend('3+0');
    let t = playAll(r, ['e2e4', 'e7e5'], 0);
    t = playAll(r, ['g1f3'], t, 5000, 400);
    expect(r.clocks.white).toBe(180_000 - 4600);
  });
  it('a flag falls with grace when no move comes, and the win needs mating material', () => {
    const r = friend('1+0');
    let t = playAll(r, ['e2e4', 'e7e5'], 0);
    expect(tick(r, t + 60_000)).toBe(false);
    const alarm = nextAlarm(r)!;
    expect(alarm).toBeGreaterThan(t + 60_000);
    expect(tick(r, alarm)).toBe(true);
    expect(r.result).toEqual({ winner: 'black', reason: 'time' });
  });
  it('a move that arrives after the time is up loses on time', () => {
    const r = friend('1+0');
    const t = playAll(r, ['e2e4', 'e7e5'], 0);
    expect(move(r, 'white', 'g1f3', 2, 0, t + 61_000)).toBeNull();
    expect(r.result?.reason).toBe('time');
    expect(r.ucis.length).toBe(2);
  });
  it('a game with no clock never flags', () => {
    const r = friend('none');
    const t = playAll(r, ['e2e4', 'e7e5'], 0);
    expect(nextAlarm(r)).toBeNull();
    expect(tick(r, t + 10 * 3_600_000)).toBe(false);
  });
  it('no first move in time calls the game off', () => {
    const r = friend('5+3', 1000);
    expect(nextAlarm(r)).toBe(1000 + FIRST_MOVE_MS);
    expect(tick(r, 1000 + FIRST_MOVE_MS)).toBe(true);
    expect(r.status).toBe('aborted');
    expect(r.result?.reason).toBe('nostart');
  });
});

describe('offers', () => {
  it('draw: offer, a move declines it, offer again later, accept', () => {
    const r = friend();
    let t = playAll(r, ['e2e4', 'e7e5'], 0);
    expect(draw(r, 'white', 'offer', t)).toBeNull();
    expect(r.offers.draw).toBe('white');
    t = playAll(r, ['g1f3'], t);
    expect(r.offers.draw).toBe('white');
    t = playAll(r, ['b8c6'], t);
    expect(r.offers.draw).toBeNull();
    expect(draw(r, 'white', 'offer', t)).toMatch(/One draw offer/);
    t = playAll(r, ['f1c4', 'f8c5', 'd2d3', 'd7d6', 'c2c3', 'g8f6', 'h2h3', 'h7h6'], t);
    expect(draw(r, 'white', 'offer', t)).toBeNull();
    expect(draw(r, 'white', 'accept', t)).toBe('No draw offer.');
    expect(draw(r, 'black', 'accept', t)).toBeNull();
    expect(r.result).toEqual({ winner: null, reason: 'agreed' });
    expect(r.score).toEqual({ [A]: 0.5, [B]: 0.5 });
  });
  it('takeback: the asker\'s last move, and the reply when there is one', () => {
    const r = friend();
    let t = playAll(r, ['e2e4', 'e7e5', 'g1f3'], 0);
    expect(takeback(r, 'white', 'offer', t)).toBeNull();
    expect(takeback(r, 'black', 'accept', t)).toBeNull();
    expect(r.ucis).toEqual(['e2e4', 'e7e5']);
    t = playAll(r, ['g1f3'], t);
    expect(takeback(r, 'black', 'offer', t)).toBeNull();
    expect(takeback(r, 'white', 'decline', t)).toBeNull();
    expect(r.ucis.length).toBe(3);
    expect(takeback(r, 'black', 'offer', t)).toBeNull();
    expect(takeback(r, 'white', 'accept', t)).toBeNull();
    expect(r.ucis).toEqual(['e2e4']);
    expect(r.clk.length).toBe(1);
  });
  it('resign before both moved is an abort; abort after is refused', () => {
    const r = friend();
    playAll(r, ['e2e4'], 0);
    expect(resign(r, 'black', 1)).toBeNull();
    expect(r.status).toBe('aborted');
    const s = friend();
    playAll(s, ['e2e4', 'e7e5'], 0);
    expect(abort(s, 'white', 5000)).toMatch(/resign/);
    expect(resign(s, 'white', 5000)).toBeNull();
    expect(s.result).toEqual({ winner: 'black', reason: 'resign' });
  });
  it('rematch swaps colours and keeps the series score', () => {
    const r = friend();
    playAll(r, ['e2e4', 'e7e5'], 0);
    resign(r, 'black', 5000);
    expect(rematch(r, 'white', 'accept', 6000)).toBe('No rematch offer.');
    expect(rematch(r, 'black', 'offer', 6000)).toBeNull();
    expect(rematch(r, 'white', 'accept', 7000)).toBeNull();
    expect(r.n).toBe(2);
    expect(r.status).toBe('playing');
    expect(r.white!.key).toBe(B);
    expect(r.black!.key).toBe(A);
    expect(r.ucis).toEqual([]);
    const v = view(r, 'black', 7000, ON, 0);
    expect(v.score).toEqual({ white: 0, black: 1 });
  });
});

describe('leaving', () => {
  it('the other side may claim after the wait, not before; coming back cancels it', () => {
    const r = friend('3+2');
    let t = playAll(r, ['e2e4', 'e7e5'], 0);
    expect(claimDelay(r)).toBe(30_000);
    presence(r, 'black', false, t);
    const v = view(r, 'white', t + 10_000, { white: true, black: false }, 0);
    expect(v.claimIn).toBe(20_000);
    expect(v.players.black!.online).toBe(false);
    expect(claim(r, 'white', 'win', t + 10_000)).toMatch(/still come back/);
    presence(r, 'black', true, t + 20_000);
    expect(claim(r, 'white', 'win', t + 40_000)).toMatch(/still come back/);
    presence(r, 'black', false, t + 50_000);
    expect(claim(r, 'white', 'win', t + 80_000)).toBeNull();
    expect(r.result).toEqual({ winner: 'white', reason: 'left' });
  });
  it('rapid games wait a minute', () => {
    expect(claimDelay(friend('15+10'))).toBe(60_000);
  });
  it('rooms are tidied away after a few days', () => {
    const r = friend();
    playAll(r, ['e2e4', 'e7e5'], 0);
    resign(r, 'white', 10_000);
    expect(nextAlarm(r)).toBe(10_000 + KEEP_MS);
    expect(expired(r, 10_000 + KEEP_MS)).toBe(true);
  });
});

describe('view', () => {
  it('shows clocks, whose seat, and hides keys', () => {
    const r = friend('5+3');
    const t = playAll(r, ['e2e4', 'e7e5'], 0);
    const v = view(r, 'white', t + 1500, ON, 2);
    expect(v.running).toBe(true);
    expect(v.elapsed).toBe(1500);
    expect(v.watchers).toBe(2);
    expect(JSON.stringify(v)).not.toContain(A);
    expect(JSON.stringify(v)).not.toContain(B);
  });
});

describe('protocol', () => {
  it('codes and names', () => {
    for (let i = 0; i < 50; i++) expect(CODE_RE.test(newCode())).toBe(true);
    expect(readCode(' abcdef ')).toBe('ABCDEF');
    expect(readCode('https://rooq.pages.dev/online/K7QF2M')).toBe('K7QF2M');
    expect(readCode('https://rooq.pages.dev/online/K7QF2M/watch')).toBe('K7QF2M');
    expect(readCode('ABC')).toBeNull();
    expect(cleanName('  Sam   the <b>rook</b> ')).toBe('Sam the brookb');
    expect(cleanName('visit www.spam.com')).toBe('Guest');
    expect(cleanName('x'.repeat(40)).length).toBe(20);
    expect(cleanName('')).toBe('Guest');
  });
});

describe('lobby', () => {
  it('limits new rooms per address', () => {
    const l = new RateLimit(3, 5);
    expect([1, 2, 3, 4].map((i) => l.hit('1.1.1.1', i))).toEqual([true, true, true, false]);
    expect(l.hit('2.2.2.2', 5)).toBe(true);
    expect(l.hit('1.1.1.1', 61_000)).toBe(true);
    expect(l.hit('1.1.1.1', 122_000)).toBe(true);
    expect(l.hit('1.1.1.1', 183_000)).toBe(false);
  });
  it('pairs two people at one clock, never someone with themselves', () => {
    const s = [{ id: 1, key: A, name: 'x', seek: '3+0' }, { id: 2, key: A, name: 'x', seek: null }, { id: 3, key: B, name: 'y', seek: '5+3' }];
    expect(partner(s, s[1], '3+0')).toBeNull();
    expect(partner(s, { id: 4, key: C, name: 'z', seek: null }, '3+0')!.id).toBe(1);
    const c = counts(s, 2, s[2]);
    expect(c.online).toBe(2 + 4);
    expect(c.seeks).toEqual({ '3+0': 1 });
  });
});
