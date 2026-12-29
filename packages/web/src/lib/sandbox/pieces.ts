/**
 * Fairy pieces: our own table of how each one goes. Looks follow the old convention of chess problem diagrams: a fairy
 * piece is an ordinary piece turned on its side or upside down; a piece that joins two others wears a badge.
 */
import { K, typeOf, X, type Fairy, type Rules, type State, type Step } from './engine';

/** the same step in every direction */
export function around(x: number, y: number, n = 1, on: 1 | 2 | 3 = 3, hop?: Step['hop']): Step[] {
  const seen = new Set<string>(), out: Step[] = [];
  for (const [a, b] of [[x, y], [y, x]]) for (const sx of [1, -1]) for (const sy of [1, -1]) {
    const k = a * sx + ',' + b * sy;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ x: a * sx || 0, y: b * sy || 0, n, on, ...(hop ? { hop } : {}) });
  }
  return out;
}
const one = (x: number, y: number, n = 1, on: 1 | 2 | 3 = 3): Step => ({ x, y, n, on });
const ROOK = around(1, 0, 7), BISHOP = around(1, 1, 7), KNIGHT = around(1, 2), QUEEN = [...ROOK, ...BISHOP];
const FERZ = around(1, 1), WAZIR = around(1, 0), KING = [...FERZ, ...WAZIR];
const as = (s: Step[], on: 1 | 2): Step[] => s.map((x) => ({ ...x, on }));

const f = (id: string, l: string, name: string, look: string, line: string, steps: Step[]): Fairy => ({ id, l, name, look, line, steps });
export const FAIRIES: Fairy[] = [
  f('chancellor', 'c', 'Chancellor', 'r0+n', 'Rook and knight in one', [...ROOK, ...KNIGHT]),
  f('archbishop', 'a', 'Archbishop', 'b0+n', 'Bishop and knight in one', [...BISHOP, ...KNIGHT]),
  f('amazon', 'm', 'Amazon', 'q0+n', 'Queen and knight in one', [...QUEEN, ...KNIGHT]),
  f('nightrider', 'h', 'Nightrider', 'n180', 'Keeps making knight jumps in a straight line', around(1, 2, 7)),
  f('grasshopper', 'g', 'Grasshopper', 'q180', 'Jumps over the first piece in its line and lands right behind it', [...around(1, 0, 7, 3, 'over'), ...around(1, 1, 7, 3, 'over')]),
  f('cannon', 'o', 'Cannon', 'r180', 'Moves like a rook, but has to jump one piece to take', around(1, 0, 7, 3, 'cannon')),
  f('vao', 'v', 'Vao', 'b180', 'Moves like a bishop, but has to jump one piece to take', around(1, 1, 7, 3, 'cannon')),
  f('camel', 'l', 'Camel', 'n90', 'A longer knight: three squares and one', around(1, 3)),
  f('zebra', 'z', 'Zebra', 'n270', 'A longer knight: three squares and two', around(2, 3)),
  f('giraffe', 'i', 'Giraffe', 'n90+p', 'A much longer knight: four squares and one', around(1, 4)),
  f('gnu', 'u', 'Gnu', 'n180+n', 'Knight and camel in one', [...KNIGHT, ...around(1, 3)]),
  f('squirrel', 's', 'Squirrel', 'p180+n', 'Jumps to any square two away', [...KNIGHT, ...around(2, 0), ...around(2, 2)]),
  f('guard', 'd', 'Guard', 'p0+k', 'Moves like a king, but can be taken', KING),
  f('centaur', 't', 'Centaur', 'n0+k', 'King and knight moves, but can be taken', [...KING, ...KNIGHT]),
  f('wizard', 'w', 'Wizard', 'b90', 'Camel jumps, and one square diagonally', [...around(1, 3), ...FERZ]),
  f('champion', 'j', 'Champion', 'r90', 'One square straight, or jumps two any way but a knight’s', [...WAZIR, ...around(2, 0), ...around(2, 2)]),
  f('dragon', 'e', 'Dragon', 'r0+k', 'Rook, and one square diagonally', [...ROOK, ...FERZ]),
  f('unicorn', 'x', 'Unicorn', 'b0+k', 'Bishop, and one square straight', [...BISHOP, ...WAZIR]),
];
export const fairy = (id: string): Fairy => FAIRIES.find((x) => x.id === id)!;
const pick = (...ids: string[]) => ids.map(fairy);
/** a fairy under another letter or name, for games whose letters would clash */
const also = (id: string, l: string, name?: string): Fairy => ({ ...fairy(id), l, ...(name ? { name } : {}) });

const flip = (row: string) => row.toUpperCase();
const full = (row: string, middle = 'pppppppp/8/8/8/8/PPPPPPPP') => row + '/' + middle + '/' + flip(row);
const SWAP = (o: Partial<Record<'p' | 'n' | 'b' | 'r' | 'q', number>>): [number[], number[]] => { const a = [-1, o.p ?? -1, o.n ?? -1, o.b ?? -1, o.r ?? -1, o.q ?? -1]; return [a, a]; };

const FERS = f('ferz', 'f', 'Ferz', 'q180', 'One square diagonally', FERZ);
const ALFIL = f('alfil', 'e', 'Alfil', 'b180', 'Jumps two squares diagonally', around(2, 2));
const SILVER = f('silver', 's', 'Khon', 'b180', 'One square diagonally or straight ahead', [...FERZ, one(0, 1)]);

/** the rules of the fairy variants (variants.ts has their words) */
export const FAIRY_RULES: Record<string, Partial<Rules>> = {
  almost: { pieces: pick('chancellor'), swap: SWAP({ q: 0 }) },
  power: { pieces: pick('chancellor', 'archbishop', 'amazon'), swap: SWAP({ r: 0, b: 1, q: 2 }), castle: false },
  nightriders: { pieces: pick('nightrider'), swap: SWAP({ n: 0 }) },
  zoo: { pieces: pick('camel', 'zebra'), swap: SWAP({ n: 0, b: 1 }) },
  cannons: { pieces: pick('cannon', 'vao'), start: 'fen', castle: false, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', swap: SWAP({ b: 1, n: 0 }) },
  grasshoppers: { pieces: pick('grasshopper'), start: 'fen', castle: true, single: true, fen: 'rnbqkbnr/gggggggg/pppppppp/8/8/PPPPPPPP/GGGGGGGG/RNBQKBNR' },
  hoppel: {
    pieces: [f('hop-n', 'h', 'Knight', 'n0+b', 'Moves like a knight, takes like a bishop', [...as(KNIGHT, 1), ...as(BISHOP, 2)]), f('hop-b', 'o', 'Bishop', 'b0+n', 'Moves like a bishop, takes like a knight', [...as(BISHOP, 1), ...as(KNIGHT, 2)])],
    swap: SWAP({ n: 0, b: 1 }),
  },
  zealand: {
    pieces: [f('nz-n', 'h', 'Knight', 'n0+r', 'Moves like a knight, takes like a rook', [...as(KNIGHT, 1), ...as(ROOK, 2)]), f('nz-r', 'o', 'Rook', 'r0+n', 'Moves like a rook, takes like a knight', [...as(ROOK, 1), ...as(KNIGHT, 2)])],
    swap: SWAP({ n: 0, r: 1 }), castle: false,
  },
  knightmate: { pieces: [also('guard', 'd'), f('royal', 'y', 'King', 'k0+n', 'Moves only like a knight', KNIGHT)], swap: SWAP({ n: 0 }), kingAs: [1, 1] },
  shatranj: { pieces: [FERS, ALFIL], start: 'fen', castle: false, fen: full('rnekfenr'), single: true, promoTo: 'f', bareLoses: true, staleLoses: true },
  makruk: { pieces: [{ ...FERS, l: 'm', name: 'Met' }, SILVER], start: 'fen', castle: false, fen: 'rnsmksnr/8/pppppppp/8/8/PPPPPPPP/8/RNSKMSNR', single: true, promoRank: 5, promoTo: 'm' },
  orda: {
    pieces: [
      f('lancer', 'l', 'Lancer', 'r0+n', 'Moves like a knight, takes like a rook', [...as(KNIGHT, 1), ...as(ROOK, 2)]),
      f('kheshig', 'h', 'Kheshig', 'n0+k', 'King and knight moves', [...KING, ...KNIGHT]),
      f('archer', 'a', 'Archer', 'b0+n', 'Moves like a knight, takes like a bishop', [...as(KNIGHT, 1), ...as(BISHOP, 2)]),
      f('yurt', 'y', 'Yurt', 'b180', 'One square diagonally or straight ahead', [...FERZ, one(0, 1)]),
    ],
    start: 'fen', fen: 'lhaykahl/8/pppppppp/8/8/8/PPPPPPPP/RNBQKBNR', camp: true, promoTo: 'qh',
  },
  different: {
    start: 'different', castle: false,
    armies: [{ name: 'Normal army', row: 'rnbqkbnr' }, { name: 'Clobberers', row: 'dwfakfwd' }, { name: 'Nutty Knights', row: 'gihlkhig' }, { name: 'Rookies', row: 'soeckeos' }],
    pieces: [
      f('bede', 'd', 'Bede', 'r0+b', 'Bishop, or jumps two squares straight', [...BISHOP, ...around(2, 0)]),
      f('waffle', 'w', 'Waffle', 'n180', 'One square straight, or jumps two diagonally', [...WAZIR, ...around(2, 2)]),
      f('fad', 'f', 'Fad', 'b180', 'One square diagonally, or jumps two straight or diagonally', [...FERZ, ...around(2, 2), ...around(2, 0)]),
      fairy('archbishop'),
      f('charging-rook', 'g', 'Charging rook', 'r180', 'Rook forwards and sideways, king backwards', [one(0, 1, 7), one(1, 0, 7), one(-1, 0, 7), one(0, -1), one(1, -1), one(-1, -1)]),
      f('fibnif', 'i', 'Fibnif', 'n90', 'One square diagonally, or the tall knight jumps', [...FERZ, one(1, 2), one(-1, 2), one(1, -2), one(-1, -2)]),
      f('charging-knight', 'h', 'Charging knight', 'b90', 'Knight forwards, king sideways and backwards', [one(1, 2), one(-1, 2), one(2, 1), one(-2, 1), one(1, 0), one(-1, 0), one(0, -1), one(1, -1), one(-1, -1)]),
      f('colonel', 'l', 'Colonel', 'q180', 'Rook forwards and sideways, knight forwards, and king', [one(0, 1, 7), one(1, 0, 7), one(-1, 0, 7), one(1, 2), one(-1, 2), one(2, 1), one(-2, 1), ...FERZ, one(0, -1)]),
      f('short-rook', 's', 'Short rook', 'r90', 'Rook, up to four squares', around(1, 0, 4)),
      f('woody', 'o', 'Woody rook', 'n270', 'One or two squares straight, jumping', [...WAZIR, ...around(2, 0)]),
      f('half-duck', 'e', 'Half-duck', 'b270', 'One square diagonally, or jumps two or three straight', [...FERZ, ...around(2, 0), ...around(3, 0)]),
      fairy('chancellor'),
    ],
  },
  lottery: { start: 'lottery', castle: false, pieces: FAIRIES },
};

// ---- on the board ----
export interface Look { base: string; turn: number; badge: string }
export function lookOf(look: string): Look {
  const m = /^([pnbrqk])(\d+)(?:\+([pnbrqk]))?$/.exec(look);
  return m ? { base: m[1], turn: +m[2] % 360, badge: m[3] ?? '' } : { base: 'p', turn: 0, badge: '' };
}
/** the pieces of a game that are not ordinary, for the guide: those on the board or in hand at the start */
export function strangers(s: State, r: Rules): Fairy[] {
  if (!r.pieces) return [];
  const on = new Set<number>();
  for (const p of s.b) if (p && (p & 7) === X) on.add(typeOf(p) - X);
  for (const l of s.promo) for (const p of l) if ((p & 7) === X) on.add(typeOf(p) - X);
  if (r.kingAs && s.b.some((p) => (p & 7) === K)) for (const i of r.kingAs) if (i >= 0) on.add(i);
  return [...on].sort((a, b) => a - b).map((i) => r.pieces![i]);
}
export const BADGE_ROLE: Record<string, number> = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
