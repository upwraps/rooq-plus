/** What the online game server and the web app share: time controls, quick messages, names, codes, messages. */

export interface Tc { id: string; label: string; base: number; inc: number }
/** base and increment in seconds; 'none' is a friend game without a clock */
export const TCS: Tc[] = [
  { id: '1+0', label: '1 + 0', base: 60, inc: 0 },
  { id: '1+1', label: '1 + 1', base: 60, inc: 1 },
  { id: '2+1', label: '2 + 1', base: 120, inc: 1 },
  { id: '3+0', label: '3 + 0', base: 180, inc: 0 },
  { id: '3+2', label: '3 + 2', base: 180, inc: 2 },
  { id: '5+3', label: '5 + 3', base: 300, inc: 3 },
  { id: '10+0', label: '10 + 0', base: 600, inc: 0 },
  { id: '10+5', label: '10 + 5', base: 600, inc: 5 },
  { id: '15+10', label: '15 + 10', base: 900, inc: 10 },
  { id: '30+0', label: '30 + 0', base: 1800, inc: 0 },
  { id: '30+20', label: '30 + 20', base: 1800, inc: 20 },
  { id: 'none', label: 'No clock', base: 0, inc: 0 },
];
/** the clocks the quick pair lobby offers */
export const SEEK_TCS = ['1+0', '2+1', '3+0', '3+2', '5+3', '10+0', '10+5', '15+10'];
export const tcById = (id: unknown): Tc | undefined => TCS.find((t) => t.id === id);

/** the only things players can say to each other (no free chat for guests) */
export const SAY: Record<string, string> = { hi: 'Hello', gl: 'Good luck', gg: 'Good game', wp: 'Well played', ty: 'Thanks' };

/** room codes: 6 letters and digits that cannot be misread (no 0/O, 1/I/L) */
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
export function newCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return s;
}
/** a code typed or pasted by hand: any case, spaces or a whole link */
export function readCode(input: string): string | null {
  const m = input.toUpperCase().match(/([A-Z0-9]{6})(?:\/WATCH)?\/?\s*$/) ?? input.toUpperCase().replace(/[^A-Z0-9]/g, '').match(/^([A-Z0-9]{6})$/);
  const c = m?.[1] ?? null;
  return c && CODE_RE.test(c) ? c : null;
}

/** A display name: letters, digits, spaces and a little punctuation, at most 20 characters, no links. */
export function cleanName(s: unknown, fallback = 'Guest'): string {
  if (typeof s !== 'string') return fallback;
  const v = s.normalize('NFKC').replace(/[^\p{L}\p{N} _\-'.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20).trim();
  if (!v || /https?|www\.|\.(com|net|org|gg|io|co|uk|me|tv|xyz)\b/i.test(v)) return fallback;
  return v;
}

/** the largest message a socket may send, in bytes */
export const MAX_MSG = 512;

export type Seat = 'white' | 'black';
export type Role = Seat | 'watch';
export type Status = 'waiting' | 'playing' | 'over' | 'aborted';
export type Reason =
  | 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'time' | 'resign' | 'agreed' | 'abort' | 'nostart' | 'left' | 'leftdraw';

export interface PlayerView { name: string; online: boolean; awayMs: number | null }
/** One room as one socket sees it. */
export interface StateMsg {
  t: 'state';
  code: string;
  /** the game number in this room: 1, then one more per rematch */
  n: number;
  status: Status;
  tc: Tc;
  ucis: string[];
  /** each mover's clock after their move, ms */
  clk: number[];
  /** clocks as they stood when the current turn began, ms */
  clocks: { white: number; black: number };
  /** ms since the current turn began */
  elapsed: number;
  /** the clock of the side to move is running */
  running: boolean;
  /** how much of the next move's time the server is likely to give back for lag, ms (the clock waits this long) */
  comp: number;
  players: { white: PlayerView | null; black: PlayerView | null };
  you: Role;
  offers: { draw: Seat | null; takeback: Seat | null; rematch: Seat | null };
  result: { winner: Seat | null; reason: Reason } | null;
  /** ms until you may claim the win (your opponent left); null when they are here */
  claimIn: number | null;
  /** ms left for the side to move to make a first move before the game is called off */
  firstIn: number | null;
  /** series points by seat in this game (the players swap colours each rematch) */
  score: { white: number; black: number };
  watchers: number;
  /** the side to move may offer a draw again from this many plies (per side) */
  drawFrom: { white: number; black: number };
}
export type ServerMsg =
  | StateMsg
  | { t: 'say'; from: Seat; id: string }
  | { t: 'err'; msg: string }
  | { t: 'gone' }
  | { t: 'lobby'; online: number; games: number; seeks: Record<string, number>; mine: string | null }
  | { t: 'paired'; code: string };

export type ClientMsg =
  | { t: 'hello'; key: string; name: string }
  | { t: 'move'; uci: string; ply: number; lag?: number }
  | { t: 'draw' | 'takeback' | 'rematch'; a: 'offer' | 'accept' | 'decline' }
  | { t: 'resign' } | { t: 'abort' } | { t: 'flag' }
  | { t: 'claim'; a: 'win' | 'draw' }
  | { t: 'say'; id: string }
  | { t: 'name'; name: string }
  | { t: 'seek'; tc: string } | { t: 'cancel' };

/** a guest's secret key: 32 hex characters */
export const KEY_RE = /^[0-9a-f]{32}$/;
