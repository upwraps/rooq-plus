/** The game room's rules, as plain functions on a plain object, so they can be tested without a server. */
import { Position, STANDARD_FEN } from '@rooq/rules';
import { compensate, compEstimate, flagGrace, newLag, type Lag } from './clock';
import { cleanName, type Reason, type Role, type Seat, type StateMsg, type Status, type Tc } from './protocol';

export interface Player { key: string; name: string; away: number | null }
export interface Room {
  v: 1;
  code: string;
  n: number;
  tc: Tc;
  /** how the room was made: a friend's link or the quick pair lobby */
  kind: 'friend' | 'quick';
  status: Status;
  white: Player | null;
  black: Player | null;
  ucis: string[];
  clk: number[];
  clocks: { white: number; black: number };
  turnStart: number;
  lag: { white: Lag; black: Lag };
  offers: { draw: Seat | null; takeback: Seat | null; rematch: Seat | null };
  /** the ply of each side's last draw offer */
  drawPly: { white: number; black: number };
  result: { winner: Seat | null; reason: Reason } | null;
  created: number;
  started: number;
  ended: number;
  /** series points by player key */
  score: Record<string, number>;
}

/** a player who has not made a first move in this long loses the game to an abort */
export const FIRST_MOVE_MS = 60_000;
/** draw offers: one per side per this many plies */
export const DRAW_EVERY = 10;
/** rooms are removed this long after the last game ends, or after they were made if nobody joined */
export const KEEP_MS = 3 * 86_400_000;
export const WAIT_MS = 86_400_000;

export const other = (s: Seat): Seat => (s === 'white' ? 'black' : 'white');
const timed = (r: Room) => r.tc.base > 0;

function fresh(r: Room, now: number) {
  r.ucis = []; r.clk = [];
  r.clocks = { white: r.tc.base * 1000, black: r.tc.base * 1000 };
  r.lag = { white: newLag(r.tc.base, r.tc.inc), black: newLag(r.tc.base, r.tc.inc) };
  r.offers = { draw: null, takeback: null, rematch: null };
  r.drawPly = { white: -99, black: -99 };
  r.result = null;
  r.turnStart = now;
  r.started = now;
  r.ended = 0;
}

export function createRoom(o: { code: string; tc: Tc; kind: 'friend' | 'quick'; white?: Player | null; black?: Player | null; now: number }): Room {
  const r = {
    v: 1, code: o.code, n: 1, tc: o.tc, kind: o.kind, status: 'waiting', white: o.white ?? null, black: o.black ?? null,
    created: o.now, score: {},
  } as unknown as Room;
  fresh(r, o.now);
  if (r.white && r.black) r.status = 'playing';
  return r;
}

export function seatOf(r: Room, key: string): Seat | null {
  if (r.white?.key === key) return 'white';
  if (r.black?.key === key) return 'black';
  return null;
}

/** Someone opens the room: their seat, a free seat while the room waits, or watching. */
export function join(r: Room, key: string, name: string, watch: boolean, now: number): Role {
  const have = seatOf(r, key);
  if (have) { r[have]!.name = cleanName(name, r[have]!.name); return have; }
  if (watch || r.status !== 'waiting') return 'watch';
  const free: Seat | null = !r.white ? 'white' : !r.black ? 'black' : null;
  if (!free) return 'watch';
  r[free] = { key, name: cleanName(name), away: null };
  r.status = 'playing';
  fresh(r, now);
  return free;
}

export interface Replay { pos: Position; reps: Map<string, number> }
export function replay(ucis: string[]): Replay {
  const pos = Position.fromFen(STANDARD_FEN);
  const reps = new Map<string, number>([[pos.repetitionKey(), 1]]);
  for (const u of ucis) {
    const code = pos.legalCodes().find((c) => pos.uci(c) === u);
    if (code === undefined) break;
    pos.make(code);
    const k = pos.repetitionKey();
    reps.set(k, (reps.get(k) ?? 0) + 1);
  }
  return { pos, reps };
}

/** a side with only a king, or a king and one minor piece, cannot mate */
export function canMate(pos: Position, side: Seat): boolean {
  const board = pos.fen().split(' ')[0];
  const mine = [...board].filter((ch) => /[a-z]/i.test(ch) && (side === 'white' ? ch === ch.toUpperCase() : ch === ch.toLowerCase()));
  const rest = mine.filter((ch) => ch.toLowerCase() !== 'k').map((ch) => ch.toLowerCase());
  if (!rest.length) return false;
  if (rest.length === 1 && (rest[0] === 'n' || rest[0] === 'b')) return false;
  return true;
}

function end(r: Room, winner: Seat | null, reason: Reason, now: number) {
  r.status = reason === 'abort' || reason === 'nostart' ? 'aborted' : 'over';
  r.result = { winner, reason };
  r.ended = now;
  r.offers = { draw: null, takeback: null, rematch: null };
  if (r.status === 'over' && r.white && r.black) {
    const w = winner === null ? 0.5 : winner === 'white' ? 1 : 0;
    r.score[r.white.key] = (r.score[r.white.key] ?? 0) + w;
    r.score[r.black.key] = (r.score[r.black.key] ?? 0) + (1 - w);
  }
}

function flag(r: Room, loser: Seat, pos: Position, now: number) {
  const win = other(loser);
  r.clocks[loser] = 0;
  end(r, canMate(pos, win) ? win : null, 'time', now);
}

/** The time the side to move has left now, without grace. */
export function left(r: Room, now: number): number {
  const turn: Seat = r.ucis.length % 2 === 0 ? 'white' : 'black';
  if (!timed(r) || r.status !== 'playing' || r.ucis.length < 2) return r.clocks[turn];
  return r.clocks[turn] - (now - r.turnStart);
}

/** Checks the clock and the first-move window; ends the game when either has run out. */
export function tick(r: Room, now: number): boolean {
  if (r.status !== 'playing') return false;
  const ply = r.ucis.length;
  const turn: Seat = ply % 2 === 0 ? 'white' : 'black';
  if (ply < 2 && r.white && r.black) {
    if (now - (ply === 0 ? r.started : r.turnStart) >= FIRST_MOVE_MS) { end(r, null, 'nostart', now); return true; }
    return false;
  }
  if (timed(r) && left(r, now) + flagGrace(r.lag[turn]) <= 0) { flag(r, turn, replay(r.ucis).pos, now); return true; }
  return false;
}

export type Err = string | null;

export function move(r: Room, seat: Seat, uci: string, ply: number, reportedLag: number, now: number): Err {
  if (r.status !== 'playing') return 'The game is not on.';
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return 'Not a move.';
  if (ply !== r.ucis.length) return 'That move was for another position.';
  const { pos, reps } = replay(r.ucis);
  if (pos.toMove !== seat) return 'Not your move.';
  const code = pos.legalCodes().find((c) => pos.uci(c) === uci);
  if (code === undefined) return 'Not a legal move.';
  if (timed(r) && r.ucis.length >= 2) {
    const elapsed = Math.max(0, now - r.turnStart);
    const comp = compensate(r.lag[seat], reportedLag);
    const rest = r.clocks[seat] - Math.max(0, elapsed - comp);
    if (rest <= 0) { flag(r, seat, pos, now); return null; }
    r.clocks[seat] = rest + r.tc.inc * 1000;
  }
  pos.make(code);
  r.ucis.push(uci);
  r.clk.push(r.clocks[seat]);
  r.turnStart = now;
  // a move answers the opponent's draw offer with no; any move ends a takeback request
  if (r.offers.draw === other(seat)) r.offers.draw = null;
  r.offers.takeback = null;
  const k = pos.repetitionKey();
  reps.set(k, (reps.get(k) ?? 0) + 1);
  if (pos.isCheckmate()) end(r, seat, 'checkmate', now);
  else if (pos.isStalemate()) end(r, null, 'stalemate', now);
  else if (pos.isInsufficientMaterial()) end(r, null, 'material', now);
  else if ((reps.get(k) ?? 0) >= 3) end(r, null, 'repetition', now);
  else if (+(pos.fen().split(' ')[4] ?? 0) >= 100) end(r, null, 'fifty', now);
  return null;
}

export function resign(r: Room, seat: Seat, now: number): Err {
  if (r.status !== 'playing') return 'The game is not on.';
  if (r.ucis.length < 2) return abort(r, seat, now);
  end(r, other(seat), 'resign', now);
  return null;
}

export function abort(r: Room, _seat: Seat, now: number): Err {
  if (r.status !== 'playing') return 'The game is not on.';
  if (r.ucis.length >= 2) return 'Both sides have moved: resign instead.';
  end(r, null, 'abort', now);
  return null;
}

type Answer = 'offer' | 'accept' | 'decline';

export function draw(r: Room, seat: Seat, a: Answer, now: number): Err {
  if (r.status !== 'playing') return 'The game is not on.';
  if (a === 'offer') {
    if (r.offers.draw === other(seat)) return draw(r, seat, 'accept', now);
    if (r.offers.draw === seat) return null;
    if (r.ucis.length < 2) return 'Make a move first.';
    if (r.ucis.length - r.drawPly[seat] < DRAW_EVERY) return 'One draw offer per ' + DRAW_EVERY / 2 + ' moves.';
    r.offers.draw = seat;
    r.drawPly[seat] = r.ucis.length;
    return null;
  }
  if (r.offers.draw !== other(seat)) return 'No draw offer.';
  if (a === 'accept') end(r, null, 'agreed', now);
  else r.offers.draw = null;
  return null;
}

/** Which plies a takeback asked by this side would remove: their last move, and the reply to it if there is one. */
export function takebackPlies(r: Room, seat: Seat): number {
  const ply = r.ucis.length;
  const lastBy: Seat = ply % 2 === 1 ? 'white' : 'black';
  if (lastBy === seat) return ply >= 1 ? 1 : 0;
  return ply >= 2 ? 2 : 0;
}

export function takeback(r: Room, seat: Seat, a: Answer, now: number): Err {
  if (r.status !== 'playing') return 'The game is not on.';
  if (a === 'offer') {
    if (r.offers.takeback === other(seat)) return takeback(r, seat, 'accept', now);
    if (!takebackPlies(r, seat)) return 'Nothing to take back.';
    r.offers.takeback = seat;
    return null;
  }
  const by = r.offers.takeback;
  if (by !== other(seat)) return 'No takeback request.';
  r.offers.takeback = null;
  if (a === 'decline') return null;
  const n = takebackPlies(r, by);
  if (timed(r) && r.ucis.length >= 2) {
    // the side to move stops paying for the time spent on the move that is undone
    const turn: Seat = r.ucis.length % 2 === 0 ? 'white' : 'black';
    r.clocks[turn] = Math.max(0, r.clocks[turn] - Math.max(0, now - r.turnStart));
  }
  r.ucis.splice(r.ucis.length - n, n);
  r.clk.splice(r.clk.length - n, n);
  r.turnStart = now;
  r.offers.draw = null;
  return null;
}

/** The player who left has been away this long before the other may claim: 30 s for bullet and blitz, 60 s slower. */
export function claimDelay(r: Room): number {
  const est = r.tc.base + 40 * r.tc.inc;
  return r.tc.base > 0 && est < 480 ? 30_000 : 60_000;
}

export function claim(r: Room, seat: Seat, a: 'win' | 'draw', now: number): Err {
  if (r.status !== 'playing') return 'The game is not on.';
  const opp = r[other(seat)];
  if (!opp || opp.away === null || now - opp.away < claimDelay(r)) return 'Your opponent can still come back.';
  if (r.ucis.length < 2) end(r, null, 'abort', now);
  else end(r, a === 'win' ? seat : null, a === 'win' ? 'left' : 'leftdraw', now);
  return null;
}

/** A player's sockets come and go. */
export function presence(r: Room, seat: Seat, online: boolean, now: number) {
  const p = r[seat];
  if (!p) return;
  if (online) p.away = null;
  else if (p.away === null) p.away = now;
}

export function rematch(r: Room, seat: Seat, a: Answer, now: number): Err {
  if (r.status !== 'over' && r.status !== 'aborted') return 'The game is still on.';
  if (!r.white || !r.black) return 'Nobody to play.';
  if (a === 'offer') {
    if (r.offers.rematch === other(seat)) return rematch(r, seat, 'accept', now);
    r.offers.rematch = seat;
    return null;
  }
  if (r.offers.rematch !== other(seat)) return 'No rematch offer.';
  if (a === 'decline') { r.offers.rematch = null; return null; }
  // colours swap every game
  const w = r.white;
  r.white = r.black;
  r.black = w;
  r.n++;
  r.status = 'playing';
  fresh(r, now);
  return null;
}

export function rename(r: Room, seat: Seat, name: string) {
  const p = r[seat];
  if (p) p.name = cleanName(name, p.name);
}

/** When the room next needs waking: a flag, a first move running out, or tidying away. */
export function nextAlarm(r: Room): number | null {
  if (r.status === 'waiting') return r.created + WAIT_MS;
  if (r.status !== 'playing') return r.ended + KEEP_MS;
  const ply = r.ucis.length;
  if (!r.white || !r.black) return null;
  if (ply < 2) return (ply === 0 ? r.started : r.turnStart) + FIRST_MOVE_MS;
  if (!timed(r)) return null;
  const turn: Seat = ply % 2 === 0 ? 'white' : 'black';
  return r.turnStart + r.clocks[turn] + flagGrace(r.lag[turn]);
}

/** The room has nothing left to keep. */
export function expired(r: Room, now: number): boolean {
  if (r.status === 'waiting') return now >= r.created + WAIT_MS;
  if (r.status === 'playing') return false;
  return now >= r.ended + KEEP_MS;
}

export function view(r: Room, you: Role, now: number, online: { white: boolean; black: boolean }, watchers: number): StateMsg {
  const ply = r.ucis.length;
  const turn: Seat = ply % 2 === 0 ? 'white' : 'black';
  const pv = (s: Seat) => {
    const p = r[s];
    return p ? { name: p.name, online: online[s], awayMs: p.away === null ? null : now - p.away } : null;
  };
  let claimIn: number | null = null;
  if (you !== 'watch' && r.status === 'playing') {
    const opp = r[other(you)];
    if (opp && opp.away !== null && !online[other(you)]) claimIn = Math.max(0, claimDelay(r) - (now - opp.away));
  }
  const running = r.status === 'playing' && timed(r) && ply >= 2;
  return {
    t: 'state', code: r.code, n: r.n, status: r.status, tc: r.tc, ucis: r.ucis, clk: r.clk,
    clocks: { ...r.clocks }, elapsed: Math.max(0, now - r.turnStart), running,
    comp: running ? compEstimate(r.lag[turn]) : 0,
    players: { white: pv('white'), black: pv('black') }, you,
    offers: { ...r.offers }, result: r.result, claimIn,
    firstIn: r.status === 'playing' && ply < 2 && r.white && r.black ? Math.max(0, (ply === 0 ? r.started : r.turnStart) + FIRST_MOVE_MS - now) : null,
    score: { white: r.white ? r.score[r.white.key] ?? 0 : 0, black: r.black ? r.score[r.black.key] ?? 0 : 0 },
    watchers,
    drawFrom: { white: r.drawPly.white + DRAW_EVERY, black: r.drawPly.black + DRAW_EVERY },
  };
}
