/**
 * Library QA (19 Nov 2026): every chess fact the Library shows is checked here. Runs :
 *   npx vite-node scripts/library/qa.ts            (needs Stockfish at ~/tools/sf/sf and the network; tablebase answers
 *   are cached in content/learn/tb-cache.json (scripts/learn/lib.ts), engine scores in content/library/sf-cache.json,
 *   Wikipedia pages in content/library/verify/; report in content/library/qa-report.json)
 * What it checks:
 *   positions  every FEN is legal (one king each, no pawn on the first or last rank, the side not to move not in check)
 *   moves      every move list is legal and written as the rules package writes it (checks and mates marked)
 *   openings   all lichess names load, slugs are unique, plans name real openings, plan lines are legal, the facts in c
 *              hold (see content/openings.ts), traps end in mate or a clear engine edge for the trapper, stats names
 *   endgames   the tablebase result for the side to move is the claim; every move of line keeps it; a wrong line
 *              gives it away
 *   mates      the line ends in checkmate and the final position has the named shape
 *   themes     every theme has text and an example puzzle tagged with it, playable
 *   glossary   every chess term in the coach, review and lesson text has an entry; boards and their facts; links
 *   rules      legal and illegal moves, check, mate, stalemate, repetition, the fifty-move count, insufficient
 *              material and the timeout rule as Rooq's play code applies them, Chess960 start positions
 *   games      moves, results, key moves, final-position facts, engine refutations, and the moves, players and year
 *              against the Wikipedia articles named
 *   words      no American spellings or words the site does not use in the Library's text
 * Added 20 Nov 2026 (library-fix1): mates are forced (the engine finds mate for the mating side after each of its
 * moves); rules boards (each piece's squares are its legal moves; facts in c); glossary one-liners and Chess960; the
 * fork example wins material with no mate; famous-game notes (the move is in the game, next:, mates:, alt-mate:,
 * opening: and position facts); plan lines differ within an opening; trap names; endgame levels; shown names British
 * with no "Center"; the explorer data (every next move legal after its line).
 * Added 20 Nov 2026 (library-fix2): the opening tree follows the moves (a line's parent is the longest line of its family
 * that its moves start with, else the nearest name above it) and each line counts its own games and every line under it;
 * a trap's opening (named, its line starts the trap; the list never names a catch-all family) and facts about its final
 * position; the knight fork sentence (no piece a knight attacks can attack it back, except a knight: every square on an
 * empty board); "mate in 2" in the glossary (the engine's mate distance); endgame facts at the end of
 * the line (the Lucena bridge); endgame names without "The", nicknames in capitals, the players' short names.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Position, parseSanCode, sanOf, chess960Fen } from '@rooq/rules';
import { attackers, grid } from '../../packages/web/src/lib/learn/attacks';
import { canMate } from '../../packages/online/src/game';
import { Pool, tablebase, pieceCount } from '../learn/lib';
import { slug, british } from '../../packages/web/src/lib/library/slug';
import { buildOpenings, statsFor, branchTotals, remapStats } from '../../packages/web/src/lib/library/openings-index';
import { IDEAS, ALIASES, TRAPS } from '../../packages/web/src/lib/library/content/openings';
import { ENDGAMES } from '../../packages/web/src/lib/library/content/endgames';
import { MATES } from '../../packages/web/src/lib/library/content/mates';
import { THEME_TEXT, THEME_GROUPS_LIB } from '../../packages/web/src/lib/library/content/themes';
import { TERMS } from '../../packages/web/src/lib/library/content/glossary';
import { RULES, RULE_GROUPS } from '../../packages/web/src/lib/library/content/rules';
import { GAMES, noteIndex } from '../../packages/web/src/lib/library/content/games';
import { THEMES } from '../../packages/web/src/lib/puzzles/themes';

const OPENINGS = JSON.parse(readFileSync('packages/web/src/data/openings.json', 'utf8')) as [string, string, string][];
const STATS = JSON.parse(readFileSync('packages/web/src/data/opening-stats.json', 'utf8')) as { games: number; names: Record<string, number[]> };
const EXAMPLES = JSON.parse(readFileSync('packages/web/src/lib/library/content/theme-examples.json', 'utf8')) as Record<string, { id: string; fen: string; moves: string[]; themes: string[] }>;
const STD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** the catch-all families (as lib.ts BUCKETS) */
const BUCKETS_QA = ["King's Pawn Game", "Queen's Pawn Game", 'Indian Defense', 'Zukertort Opening', "Van't Kruijs Opening", 'Horwitz Defense', 'Mieses Opening'];

const flags: string[] = [];
const notes: string[] = [];
const flag = (where: string, what: string) => { flags.push(where + ': ' + what); };
let checks = 0;
const ok = (cond: boolean, where: string, what: string) => { checks++; if (!cond) flag(where, what); return cond; };

// ---------- rules helpers ----------
const sqIdx = (s: string) => (s.charCodeAt(0) - 97) + (+s[1] - 1) * 8;
const sqN = (i: number) => 'abcdefgh'[i & 7] + ((i >> 3) + 1);
const isW = (p: string) => p !== '' && p === p.toUpperCase();
function legalPos(fen: string, where: string, chess960 = false): boolean {
  let pos: Position;
  try { pos = Position.fromFen(fen, chess960); } catch (e) { return ok(false, where, 'bad FEN ' + fen + ' (' + (e as Error).message + ')'); }
  const g = grid(fen);
  ok(g.filter((p) => p === 'K').length === 1 && g.filter((p) => p === 'k').length === 1, where, 'not one king each: ' + fen);
  ok(!g.slice(0, 8).concat(g.slice(56)).some((p) => p.toLowerCase() === 'p'), where, 'pawn on the first or last rank: ' + fen);
  const other = pos.clone(); other.turn ^= 1;
  return ok(!other.inCheck(), where, 'the side not to move is in check: ' + fen);
}
/** play SAN moves; each must be legal and written exactly as the rules package writes it. Returns the FENs after each. */
function playSans(fen: string, sans: string[], where: string, chess960 = false, exact = true): string[] | null {
  const out: string[] = [];
  let pos = Position.fromFen(fen, chess960);
  for (const s of sans) {
    let code: number;
    try { code = parseSanCode(pos, s); } catch { flag(where, 'illegal move ' + s + ' in ' + pos.fen()); return null; }
    const want = sanOf(pos, code);
    if (exact) ok(want === s, where, 'move written ' + s + ', should be ' + want);
    pos.make(code); pos.commit();
    out.push(pos.fen());
    pos = Position.fromFen(pos.fen(), chess960);
  }
  return out;
}
const sanList = (s?: string) => (s ? s.trim().split(/\s+/).filter(Boolean) : []);
const after = (fen: string, line: string | undefined, where: string, chess960 = false) => { const f = playSans(fen, sanList(line), where, chess960); return f ? (f.at(-1) ?? fen) : null; };

/** does the piece on from attack to (its own attack, not an x-ray behind another) */
function hitsSq(g: string[], from: number, to: number): boolean {
  const p = g[from]; if (!p) return false;
  const w = isW(p);
  const n = attackers(g, to, w).length; if (!n) return false;
  const one = g.slice(); one[from] = '';
  return attackers(one, to, w).length < n;
}
function mobility(g: string[], from: number): number {
  const p = g[from]; const w = isW(p); const role = p.toLowerCase();
  const f0 = from & 7, r0 = from >> 3; let n = 0;
  const at = (f: number, r: number) => (f < 0 || f > 7 || r < 0 || r > 7 ? null : g[r * 8 + f]);
  const step = (df: number, dr: number, slide: boolean) => { let f = f0 + df, r = r0 + dr; while (true) { const q = at(f, r); if (q === null) return; if (q && isW(q) === w) return; n++; if (q || !slide) return; f += df; r += dr; } };
  const K = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], D = [[1, 1], [1, -1], [-1, 1], [-1, -1]], O = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (role === 'n') K.forEach(([a, b]) => step(a, b, false));
  if (role === 'b' || role === 'q') D.forEach(([a, b]) => step(a, b, true));
  if (role === 'r' || role === 'q') O.forEach(([a, b]) => step(a, b, true));
  if (role === 'k') [...D, ...O].forEach(([a, b]) => step(a, b, false));
  if (role === 'p') { const d = w ? 1 : -1; if (at(f0, r0 + d) === '') { n++; if ((w ? r0 === 1 : r0 === 6) && at(f0, r0 + 2 * d) === '') n++; } for (const df of [-1, 1]) { const q = at(f0 + df, r0 + d); if (q && isW(q) !== w) n++; } }
  return n;
}
const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const matOf = (g: string[], white: boolean) => g.filter((p) => p && isW(p) === white).reduce((a, p) => a + VAL[p.toLowerCase()], 0);
const pawnsOn = (g: string[], file: number, white: boolean) => [0, 1, 2, 3, 4, 5, 6, 7].filter((r) => g[r * 8 + file] === (white ? 'P' : 'p'));
const fileOf = (c: string) => c.charCodeAt(0) - 97;

// ---------- the engine (only for fav and refute claims) ----------
let pool: Pool | null = null;
const SF_CACHE = 'content/library/sf-cache.json';
const sfCache: Record<string, { cp?: number; mate?: number }> = existsSync(SF_CACHE) ? JSON.parse(readFileSync(SF_CACHE, 'utf8')) : {};
/** score for white, in pawns (mate as +-100) */
async function whiteScore(fen: string): Promise<number> {
  const pos = Position.fromFen(fen);
  if (pos.isCheckmate()) return pos.toMove === 'white' ? -100 : 100;
  if (pos.isStalemate()) return 0;
  const key = fen.split(' ').slice(0, 4).join(' ');
  let s = sfCache[key];
  if (!s) {
    pool ??= new Pool(2, 8, 256);
    const r = await pool.search(fen, 3_000_000, 1);
    s = r.lines[0]?.score ?? { cp: 0 };
    sfCache[key] = s; writeFileSync(SF_CACHE, JSON.stringify(sfCache));
  }
  const v = s.mate !== undefined ? (s.mate > 0 ? 100 : -100) : (s.cp ?? 0) / 100;
  return pos.toMove === 'white' ? v : -v;
}

// ---------- claims on a position ----------
async function claim(fen: string, c: string, where: string): Promise<boolean> {
  const g = grid(fen); const pos = Position.fromFen(fen);
  const [k, a, b, d] = c.split(':');
  const col = (s: string) => s === 'white';
  switch (k) {
    case 'guard': { const p = g[sqIdx(b)], t = g[sqIdx(a)]; return ok(!!p && hitsSq(g, sqIdx(b), sqIdx(a)) && (!t || isW(t) === isW(p)), where, c + ' does not hold'); }
    case 'att': return ok(!!g[sqIdx(a)] && hitsSq(g, sqIdx(a), sqIdx(b)), where, c + ' does not hold');
    case 'pin': {
      const i = sqIdx(a); const p = g[i]; if (!ok(!!p, where, c + ': no piece there')) return false;
      const w = isW(p);
      // a pin: an enemy slider attacks the piece, and with the piece gone it attacks a more valuable piece of the same colour behind
      const one = g.slice(); one[i] = '';
      const f0 = i & 7, r0 = i >> 3;
      let pinned = false;
      for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const diag = df !== 0 && dr !== 0;
        const ray = (sdf: number, sdr: number) => { let f = f0 + sdf, r = r0 + sdr; while (f >= 0 && f <= 7 && r >= 0 && r <= 7) { const q = g[r * 8 + f]; if (q) return q; f += sdf; r += sdr; } return ''; };
        const front = ray(df, dr), back = ray(-df, -dr);
        const slider = front && isW(front) !== w && (diag ? 'bq' : 'rq').includes(front.toLowerCase());
        const behind = back && isW(back) === w && (back.toLowerCase() === 'k' || VAL[back.toLowerCase()] > VAL[p.toLowerCase()]);
        if (slider && behind) pinned = true;
      }
      return ok(pinned, where, c + ' does not hold');
    }
    case 'down': { const w = col(a); return ok(matOf(g, !w) - matOf(g, w) === +b, where, c + ': material is ' + matOf(g, true) + ' to ' + matOf(g, false)); }
    case 'halfopen': { const f = fileOf(a), w = col(b); return ok(pawnsOn(g, f, w).length === 0 && pawnsOn(g, f, !w).length > 0, where, c + ' does not hold'); }
    case 'open': return ok(pawnsOn(g, fileOf(a), true).length + pawnsOn(g, fileOf(a), false).length === 0, where, c + ' does not hold');
    case 'bishops': { const w = col(a); const n = (x: boolean) => g.filter((p) => p === (x ? 'B' : 'b')).length; return ok(n(w) === 2 && n(!w) < 2, where, c + ' does not hold'); }
    case 'doubled': return ok(pawnsOn(g, fileOf(a), col(b)).length >= 2, where, c + ' does not hold');
    case 'iso': { const i = sqIdx(a); const p = g[i]; const w = isW(p); const f = i & 7; return ok(p.toLowerCase() === 'p' && [f - 1, f + 1].filter((x) => x >= 0 && x <= 7).every((x) => pawnsOn(g, x, w).length === 0), where, c + ' does not hold'); }
    case 'piece': return ok(g[sqIdx(a)] === b, where, c + ': ' + (g[sqIdx(a)] || 'empty'));
    case 'mob': return ok(!!g[sqIdx(a)] && mobility(g, sqIdx(a)) === +b, where, c + ': ' + (g[sqIdx(a)] ? mobility(g, sqIdx(a)) : 'empty'));
    case 'hole': { const i = sqIdx(a); const w = col(b); const f = i & 7, r = i >> 3; const can = [f - 1, f + 1].filter((x) => x >= 0 && x <= 7).some((x) => pawnsOn(g, x, w).some((pr) => (w ? pr < r : pr > r))); return ok(!can, where, c + ' does not hold'); }
    case 'outpost': { const i = sqIdx(a); const w = col(b); const f = i & 7, r = i >> 3; const enemy = [f - 1, f + 1].filter((x) => x >= 0 && x <= 7).some((x) => pawnsOn(g, x, !w).some((pr) => (w ? pr > r : pr < r))); const guarded = attackers(g, i, w).some((p) => p.toLowerCase() === 'p'); const half = w ? r >= 4 : r <= 3; return ok(!enemy && guarded && half, where, c + ' does not hold'); }
    case 'passed': { const i = sqIdx(a); const p = g[i]; const w = isW(p); const f = i & 7, r = i >> 3; const blocked = [f - 1, f, f + 1].filter((x) => x >= 0 && x <= 7).some((x) => pawnsOn(g, x, !w).some((pr) => (w ? pr > r : pr < r))); return ok(p.toLowerCase() === 'p' && !blocked, where, c + ' does not hold'); }
    case 'nocastle': { const cr = fen.split(' ')[2]; return ok(col(a) ? !/[KQ]/.test(cr) : !/[kq]/.test(cr), where, c + ' does not hold'); }
    case 'noqueens': return ok(!g.some((p) => p.toLowerCase() === 'q'), where, c + ' does not hold');
    case 'mate': return ok(pos.isCheckmate(), where, 'not checkmate');
    case 'unguarded': { const i = sqIdx(a); return ok(!!g[i] && attackers(g, i, col(b)).length === 0, where, c + ' does not hold'); }
    case 'pawns': { const w = col(a); return ok(b.split(',').every((s) => g[sqIdx(s)] === (w ? 'P' : 'p')), where, c + ' does not hold'); }
    case 'attackers': { const i = sqIdx(a); const p = g[i]; const n = attackers(g, i, p ? !isW(p) : true).length; return ok(n === +b, where, c + ': ' + n); }
    case 'pieces': { const w = col(a); const have = g.filter((p) => p && isW(p) === w && p.toLowerCase() !== 'p').map((p) => p.toUpperCase()).sort().join(''); return ok(have === [...b].sort().join(''), where, c + ': ' + have); }
    case 'checkers': return ok(pos.checkers().length === +a, where, c + ': ' + pos.checkers().length);
    case 'checker': return ok(pos.checkers().map(sqN).includes(a), where, c + ': ' + pos.checkers().map(sqN).join(','));
    case 'nopawns': return ok(pawnsOn(g, fileOf(a), col(b)).length === 0, where, c + ' does not hold');
    case 'matein': { await whiteScore(fen); const s = sfCache[fen.split(' ').slice(0, 4).join(' ')]; return ok(s?.mate === +a, where, c + ': the engine says ' + JSON.stringify(s)); }
    case 'fav': { const v = await whiteScore(fen); const mine = col(a) ? v : -v; return ok(mine >= 1, where, c + ': engine says ' + v.toFixed(2) + ' for White'); }
    case 'opening': return true; // checked by the caller (needs the move list)
    default: return ok(false, where, 'unknown claim ' + c);
  }
}

// ---------- 1. openings ----------
const OPS = buildOpenings(OPENINGS);
const byName = new Map<string, string>(); // lichess name -> main SAN line
const slugs = new Map<string, string>();
const fenOf = new Map<string, string>();
for (const [eco, name, san] of OPENINGS) playSans(STD, sanList(san), 'opening ' + eco + ' ' + name, false, false);
for (const e of OPS.list) {
  const w = 'opening ' + e.name;
  const f = playSans(STD, sanList(e.san), w, false, false);
  if (!f) continue;
  byName.set(e.name, e.san);
  fenOf.set(e.name, f.at(-1)!);
  ok(!slugs.has(e.slug), w, 'slug ' + e.slug + ' also used by ' + slugs.get(e.slug));
  ok(!OPS.families.some((x) => x.slug === e.slug && x.name !== e.name), w, 'slug ' + e.slug + ' is also a family with no line of its own');
  slugs.set(e.slug, e.name);
  ok(!/Defense|\bCenter\b|\bColor\b| \.\. /.test(e.title), w, 'the shown name is not British: ' + e.title);
}
// the tree: a line's parent is the longest line of its family its moves start with (else the nearest name above it);
// counts: a line's own games and those of every line under it
{
  const mains = new Map<string, string>(); for (const e of OPS.list) mains.set(e.family + '|' + e.san, e.name);
  let moved = 0;
  for (const e of OPS.list) {
    if (!e.parent) continue;
    const p = OPS.byName.get(e.parent)!;
    const w = 'tree ' + e.name;
    ok(p.family === e.family, w, 'parent in another family: ' + p.name);
    const m = e.san.split(' ');
    let longest = '';
    for (let i = m.length - 1; i > 0 && !longest; i--) { const n = mains.get(e.family + '|' + m.slice(0, i).join(' ')); if (n && n !== e.name) longest = n; }
    if (longest) { ok((e.san + ' ').startsWith(p.san + ' ') && p.name === longest, w, 'parent ' + p.name + ', but its moves grow from ' + longest); if (!e.name.startsWith(p.name + ',') && p.name !== e.family) moved++; }
    else ok(e.name.startsWith(p.name), w, 'no line leads to it, but its parent is not a name above it: ' + p.name);
  }
  for (const [n, want] of [['Sicilian Defense: Najdorf Variation', 'Sicilian Defense: Modern Variations, Main Line'], ['Sicilian Defense: Smith-Morra Gambit Accepted', 'Sicilian Defense: Smith-Morra Gambit'], ['Sicilian Defense: Najdorf Variation, Poisoned Pawn Accepted', 'Sicilian Defense: Najdorf Variation, Poisoned Pawn Variation'], ['Sicilian Defense: Taimanov Variation', 'Sicilian Defense: French Variation, Open'], ['Sicilian Defense: Accelerated Dragon', 'Sicilian Defense: Open']]) ok(OPS.byName.get(n)?.parent === want, 'tree ' + n, 'parent is ' + OPS.byName.get(n)?.parent + ', not ' + want);
  const SN = remapStats(OPS.list, STATS.names);
  const own = (n: string) => (SN[n] ?? []).reduce((a, b) => a + b, 0);
  const tot = branchTotals(OPS.list, own);
  ok(Object.values(SN).flat().reduce((a, b) => a + b, 0) === Object.values(STATS.names).flat().reduce((a, b) => a + b, 0), 'counts', 'games lost when the results data is put under the list\'s names');
  notes.push('results data: ' + Object.keys(STATS.names).filter((n) => !OPS.byName.has(n)).length + ' older names put under the current name or their family');
  const kidsOf = new Map<string, string[]>(); for (const e of OPS.list) if (e.parent) kidsOf.set(e.parent, [...(kidsOf.get(e.parent) ?? []), e.name]);
  for (const e of OPS.list) ok(tot.get(e.name) === own(e.name) + (kidsOf.get(e.name) ?? []).reduce((a, k) => a + tot.get(k)!, 0), 'count ' + e.name, 'branch count does not add up');
  for (const f of OPS.families) { const own0 = f.entries.find((e) => e.name === f.name); if (!own0) continue; const s = statsFor(f.name, STATS.names); ok(tot.get(f.name) === (s ? s.total.reduce((a, b) => a + b, 0) : 0), 'count ' + f.name, 'the family row (' + (s ? s.total.reduce((a, b) => a + b, 0) : 0) + ') and its tree (' + tot.get(f.name) + ') differ'); }
  notes.push('tree: ' + moved + ' lines sit under a line their moves grow from rather than the name above them; Najdorf ' + tot.get('Sicilian Defense: Najdorf Variation') + ' games with its lines, ' + own('Sicilian Defense: Najdorf Variation') + ' on its own');
}
notes.push(OPS.families.length + ' families; ' + OPS.list.filter((e) => e.alts.length).length + ' names with more than one move order');
{ const s = statsFor("Sicilian Defense", STATS.names)!; notes.push('stats check: Sicilian Defence and its lines ' + s.total.reduce((a, b) => a + b, 0) + ' games'); }
notes.push(OPENINGS.length + ' opening rows, ' + byName.size + ' names');
const statNames = Object.keys(STATS.names);
const unknownStats = statNames.filter((n) => !byName.has(n));
notes.push('stats: ' + statNames.length + ' names, ' + STATS.games + ' games; ' + [...byName.keys()].filter((n) => STATS.names[n]).length + ' of ' + byName.size + ' names have games; names in the stats but not in the list: ' + unknownStats.length + (unknownStats.length ? ' (' + unknownStats.slice(0, 5).join('; ') + ')' : ''));
/** the deepest named position along a line of SAN moves */
const fenToName = new Map<string, string>();
for (const [n, f] of fenOf) { const k = f.split(' ').slice(0, 4).join(' '); if (!fenToName.has(k)) fenToName.set(k, n); }
for (const [, name, san] of OPENINGS) { const f = playSans(STD, sanList(san), 'x', false, false); if (f) { const k = f.at(-1)!.split(' ').slice(0, 4).join(' '); if (!fenToName.has(k)) fenToName.set(k, name); } }
function openingOf(sans: string[]): string {
  const f = playSans(STD, sans, 'opening name', false, false) ?? [];
  let best = '';
  for (const x of f) { const n = fenToName.get(x.split(' ').slice(0, 4).join(' ')); if (n) best = n; }
  return best;
}
for (const [name, ideas] of Object.entries(IDEAS)) {
  const w = 'plans ' + name;
  if (!ok(byName.has(name), w, 'no opening has this name')) continue;
  for (const idea of ideas) {
    const f = after(fenOf.get(name)!, idea.line, w + ' / ' + idea.text.slice(0, 40));
    if (!f) continue;
    for (const c of idea.c ?? []) await claim(f, c, w + ' / ' + idea.text.slice(0, 40));
  }
}
for (const [name, ideas] of Object.entries(IDEAS)) { const ls = ideas.map((x) => x.line).filter(Boolean); ok(new Set(ls).size === ls.length, 'plans ' + name, 'two plans show the same line'); }
for (const name of Object.keys(ALIASES)) ok(byName.has(name), 'alias ' + name, 'no opening has this name');
// the explorer: every next move is legal after its line, and every line is a line of the opening data
{
  const MOVES = JSON.parse(readFileSync('packages/web/src/data/opening-moves.json', 'utf8')) as { games: number; p: Record<string, [string, number, number, number][]> };
  const pre = new Set<string>(); for (const [, , san] of OPENINGS) { const m = sanList(san); for (let i = 0; i <= m.length; i++) pre.add(m.slice(0, i).join(' ')); }
  let n = 0;
  for (const [line, rows] of Object.entries(MOVES.p)) {
    ok(pre.has(line), 'explorer ' + line, 'not a line of the opening data');
    const f = playSans(STD, sanList(line), 'explorer ' + line, false, false);
    if (!f) continue;
    const at = f.at(-1) ?? STD;
    for (const r of rows) { n++; let good = true; try { parseSanCode(Position.fromFen(at), r[0]); } catch { good = false; } ok(good && r[1] + r[2] + r[3] > 0, 'explorer ' + line, 'next move ' + r[0] + ' is not legal or has no games'); }
  }
  notes.push('explorer: ' + Object.keys(MOVES.p).length + ' lines, ' + n + ' next moves, ' + MOVES.games + ' games');
}
for (const t of TRAPS) {
  const w = 'trap ' + t.id;
  const sans = sanList(t.moves);
  const f = playSans(STD, sans, w);
  if (!f) continue;
  ok(t.at >= 0 && t.at < sans.length, w, 'at is outside the line');
  const trapper = t.at % 2 === 0 ? 'black' : 'white';
  ok(/ (Trap|Mate)$/.test(t.name), w, 'a trap is named "... Trap" or "... Mate": ' + t.name);
  // its opening: the named line, or the longest named line its moves start with; the list names the family, or the
  // line's own name when the family is a catch-all (Indian Defence, King's Pawn Game...)
  if (t.opening) { const e = OPS.byName.get(t.opening); if (ok(!!e, w, 'no opening ' + t.opening)) ok([e!.san, ...e!.alts].some((l) => (t.moves + ' ').startsWith(l + ' ')), w, 'its moves do not start with ' + t.opening); }
  { let at = t.opening ? OPS.byName.get(t.opening) : undefined; for (let i = t.at; i > 0 && !at; i--) { const n = [...byName].find(([, s]) => s === sans.slice(0, i).join(' ')); if (n) at = OPS.byName.get(n[0]); }
    const label = at ? (BUCKETS_QA.includes(at.family) && at.rest ? at.rest.split(',')[0].trim().replace(/ (Accepted|Declined)$/, '') : british(at.family)) : '';
    ok(!!label && !BUCKETS_QA.map(british).includes(label), w, 'listed under a catch-all family: ' + label); notes.push('trap ' + t.id + ': listed under ' + label); }
  for (const c of t.c ?? []) await claim(f.at(-1)!, c, w);
  ok(!t.text.some((x) => x.includes(sans[t.at])), w, 'the text names the mistake ' + sans[t.at] + ' again (the line above it already does)');
  if (t.win === 'mate') { ok(Position.fromFen(f.at(-1)!).isCheckmate(), w, 'does not end in mate'); ok((sans.length - 1) % 2 === (trapper === 'white' ? 0 : 1), w, 'the mate is not by the trapper'); }
  else { const v = await whiteScore(f.at(-1)!); ok((trapper === 'white' ? v : -v) >= 2, w, 'the trapper is not clearly better at the end: ' + v.toFixed(2) + ' for White'); }
  notes.push('trap ' + t.id + ': falls in with ' + sans[t.at] + ', opening ' + british(openingOf(sans.slice(0, t.at))));
}

// ---------- 2. endgames ----------
const tbWhite = async (fen: string) => { const r = await tablebase(fen); const cat = r.category; const v = cat === 'win' ? 1 : cat === 'loss' ? -1 : 0; return Position.fromFen(fen).toMove === 'white' ? v : -v; };
for (const e of ENDGAMES) {
  const w = 'endgame ' + e.id;
  if (!legalPos(e.fen, w)) continue;
  ok(pieceCount(e.fen) <= 7, w, 'more than 7 pieces: the tablebase cannot check it');
  ok([1, 2, 3].includes(e.level), w, 'no level');
  const r = await tablebase(e.fen);
  const cat = r.category === 'cursed-win' || r.category === 'blessed-loss' ? 'draw' : r.category;
  ok(cat === e.claim, w, 'tablebase says ' + r.category + ' for the side to move, the text says ' + e.claim);
  if (e.id === 'bishop-knight') notes.push('bishop and knight: this start is mate in ' + r.dtm + ' (tablebase dtm)');
  const v0 = await tbWhite(e.fen);
  const f = playSans(e.fen, sanList(e.line), w);
  if (f) for (const [i, x] of f.entries()) ok((await tbWhite(x)) === v0, w, 'move ' + (i + 1) + ' of the line (' + sanList(e.line)[i] + ') changes the result');
  if (f) for (const c of e.c ?? []) await claim(f.at(-1) ?? e.fen, c, w);
  ok(!/^The /.test(e.name), w, 'the name starts with "The"');
  for (const wl of e.wrong ?? []) { const ff = playSans(e.fen, sanList(wl), w + ' wrong'); if (ff) ok((await tbWhite(ff.at(-1)!)) !== v0, w, 'the wrong line ' + wl + ' keeps the result'); }
}
// the fifty-move example would win without the count
{ const fr = RULES.find((r) => r.id === 'fifty-move')!; const z = fr.fen.split(' '); z[4] = '0'; ok((await tablebase(z.join(' '))).category === 'win', 'rule fifty-move', 'White does not win this with a fresh count'); }

// ---------- 3. checkmate patterns ----------
const kingOf = (g: string[], white: boolean) => g.indexOf(white ? 'K' : 'k');
const around = (i: number) => [-1, 0, 1].flatMap((df) => [-1, 0, 1].map((dr) => [df, dr])).filter(([a, b]) => a || b).map(([df, dr]) => [(i & 7) + df, (i >> 3) + dr]).filter(([f, r]) => f >= 0 && f <= 7 && r >= 0 && r <= 7).map(([f, r]) => r * 8 + f);
const edge = (i: number) => (i & 7) === 0 || (i & 7) === 7 || (i >> 3) === 0 || (i >> 3) === 7;
const corner = (i: number) => [0, 7, 56, 63].includes(i);
const backRank = (i: number, white: boolean) => (i >> 3) === (white ? 0 : 7);
const SHAPES: Record<string, (g: string[], to: number, mover: string, k: number, white: boolean, pos: Position) => boolean> = {
  'back-rank': (g, to, m, k, w) => 'RQ'.includes(m) && backRank(k, w) && (to >> 3) === (k >> 3) && around(k).filter((s) => (s >> 3) !== (k >> 3)).every((s) => g[s] && isW(g[s]) === w),
  smothered: (g, to, m, k, w) => m === 'N' && around(k).every((s) => g[s] && isW(g[s]) === w),
  anastasia: (g, to, m, k, w) => 'RQ'.includes(m) && edge(k) && (to & 7) === (k & 7) && g.some((p, i) => p === 'N' && around(k).filter((s) => !g[s]).some((s) => hitsSq(g, i, s))),
  arabian: (g, to, m, k) => m === 'R' && corner(k) && around(k).includes(to) && g.some((p, i) => p === 'N' && hitsSq(g, i, to)),
  boden: (g, to, m) => m === 'B' && g.filter((p) => p === 'B').length === 2,
  epaulette: (g, to, m, k, w) => m === 'Q' && (to & 7) === (k & 7) && Math.abs((to >> 3) - (k >> 3)) === 2 && [k - 1, k + 1].every((s) => (g[s] ?? '').toLowerCase() === 'r' && isW(g[s]) === w),
  morphy: (g, to, m, k) => m === 'B' && corner(k) && g.some((p, i) => p === 'R' && Math.abs((i & 7) - (k & 7)) === 1),
  opera: (g, to, m, k, w) => m === 'R' && backRank(k, w) && around(k).includes(to) && g.some((p, i) => p === 'B' && hitsSq(g, i, to)),
  lolli: (g, to, m, k) => m === 'Q' && around(k).includes(to) && attackers(g, to, true).includes('P'),
  greco: (g, to, m, k) => 'QR'.includes(m) && corner(k) && (to & 7) === (k & 7) && g.some((p, i) => p === 'B' && around(k).some((s) => !g[s] && hitsSq(g, i, s))),
  damiano: (g, to, m, k) => m === 'Q' && around(k).includes(to) && edge(to) && attackers(g, to, true).includes('P'),
  anderssen: (g, to, m, k) => m === 'R' && around(k).includes(to) && attackers(g, to, true).includes('P'),
  ladder: (g, to, m, k, w) => m === 'R' && edge(k) && g.filter((p) => p === 'R').length === 2 && backRank(k, w),
  'blind-swine': (g, to, m, k) => m === 'R' && g.filter((p, i) => p === 'R' && (i >> 3) === 6).length === 2,
};
for (const m of MATES) {
  const w = 'mate ' + m.id;
  if (!legalPos(m.fen, w)) continue;
  const f = playSans(m.fen, sanList(m.line), w);
  if (!f) continue;
  const last = Position.fromFen(f.at(-1)!);
  if (!ok(last.isCheckmate(), w, 'the line does not end in checkmate')) continue;
  // the build-up is forced: after every move of the mating side the engine finds mate for it
  const mater = Position.fromFen(m.fen).toMove;
  for (let i = 0; i < f.length - 1; i += 2) { const v = await whiteScore(f[i]); ok((mater === 'white' ? v : -v) >= 100, w, 'after ' + sanList(m.line)[i] + ' the mate is not forced (' + v + ' for White)'); }
  const g = grid(f.at(-1)!);
  const lastSan = sanList(m.line).at(-1)!;
  const toSq = /([a-h][1-8])(=[QRBN])?[+#]?$/.exec(lastSan)![1];
  const mover = g[sqIdx(toSq)].toUpperCase();
  const shape = SHAPES[m.id];
  ok(!!shape && shape(g, sqIdx(toSq), mover, kingOf(g, false), false, last), w, 'the final position is not a ' + m.name);
  if (m.theme) ok(THEMES.has(m.theme), w, 'no puzzle theme ' + m.theme);
}

// ---------- 4. tactics themes ----------
const libKeys = THEME_GROUPS_LIB.flatMap((x) => x.keys);
ok(new Set(libKeys).size === libKeys.length, 'themes', 'a theme is listed twice');
for (const k of libKeys) {
  const w = 'theme ' + k;
  ok(THEMES.has(k), w, 'not a puzzle theme');
  ok(!!THEME_TEXT[k]?.length, w, 'no text');
  const ex = EXAMPLES[k];
  if (!ok(!!ex, w, 'no example puzzle')) continue;
  ok(ex.themes.includes(k), w, 'the example is not tagged ' + k);
  if (!legalPos(ex.fen, w)) continue;
  let pos = Position.fromFen(ex.fen);
  const seen: string[] = [];
  for (const u of ex.moves) { const code = pos.legalCodes().find((c) => pos.uci(c) === u); if (!ok(code !== undefined, w, 'illegal puzzle move ' + u)) break; pos.make(code!); pos.commit(); pos = Position.fromFen(pos.fen()); seen.push(pos.fen()); }
  if (k === 'fork' && seen.length === ex.moves.length) {
    // a fork that wins material, not a mating attack
    ok(!ex.themes.some((x) => /mate/i.test(x)) && !pos.isCheckmate(), w, 'the fork example is a mate');
    const solver = seen[0].split(' ')[1] === 'w';
    const gain = (matOf(grid(seen.at(-1)!), solver) - matOf(grid(seen.at(-1)!), !solver)) - (matOf(grid(seen[0]), solver) - matOf(grid(seen[0]), !solver));
    ok(gain >= 3, w, 'the fork example wins ' + gain + ' points');
    const forker = Position.fromFen(seen[0]).pieceAt(ex.moves[1].slice(0, 2))?.role;
    notes.push('fork example: a ' + forker + ' fork, wins ' + gain + ' points');
    // the example's forked pieces cannot hit the knight back
    if (forker === 'knight') { const g = grid(seen[1]); const kn = sqIdx(ex.moves[1].slice(2, 4)); const hit = g.map((p, i) => i).filter((i) => g[i] && isW(g[i]) !== isW(g[kn]) && hitsSq(g, kn, i)); ok(hit.length >= 2, w, 'the knight attacks ' + hit.length + ' pieces'); for (const i of hit) if (g[i].toLowerCase() !== 'n') ok(!hitsSq(g, i, kn), w, 'the forked ' + g[i] + ' on ' + sqN(i) + ' attacks the knight'); }
  }
}

// the fork text: "the pieces a knight attacks cannot attack it back, unless one of them is a knight", on an empty board,
// every square, every piece of the other side (pawns both ways)
{
  let bad = 0;
  for (let s = 0; s < 64; s++) for (const t of [6, 10, 15, 17, -6, -10, -15, -17].map((d) => s + d)) {
    if (t < 0 || t > 63 || Math.abs((t & 7) - (s & 7)) > 2) continue;
    for (const p of ['q', 'r', 'b', 'k', 'p', 'n']) {
      const g = Array<string>(64).fill(''); g[s] = 'N'; g[t] = p;
      if (!hitsSq(g, s, t)) continue;
      checks++;
      if (hitsSq(g, t, s) !== (p === 'n')) bad++;
    }
  }
  ok(bad === 0, 'theme fork', bad + ' cases where a piece a knight attacks can attack it back (or a knight cannot)');
}
// names read the same way: nicknames in capitals; the list's short names are the players' surnames
for (const g of GAMES) {
  if (g.name) ok(g.name.split(' ').every((x) => /^[A-Z'"]/.test(x) || ['of', 'and'].includes(x)), 'game ' + g.id, 'the nickname is not in capitals: ' + g.name);
  for (const side of g.short.split(' vs ')) for (const part of side.replace(/^(Em|Ed)\. /, '').split(/, | and /)) ok((g.white + ' ' + g.black).includes(part.trim()), 'game ' + g.id, 'short name ' + part + ' is not a player');
}

// ---------- 5. glossary ----------
const target = (s: string) => {
  const [sec, id] = s.split('/');
  if (sec === 'openings') return !id || [...slugs.keys()].includes(id);
  if (sec === 'endgames') return !id || ENDGAMES.some((e) => e.id === id);
  if (sec === 'checkmates') return !id || MATES.some((e) => e.id === id);
  if (sec === 'rules') return !id || RULES.some((e) => e.id === id);
  if (sec === 'tactics') return !id || libKeys.includes(id);
  if (sec === 'games') return !id || GAMES.some((e) => e.id === id);
  return false;
};
const termIds = new Set<string>();
for (const t of TERMS) {
  const w = 'term ' + t.term;
  ok(!termIds.has(t.id), w, 'id used twice'); termIds.add(t.id);
  ok(!!t.short && t.short.length <= 45 && !/\.$/.test(t.short), w, 'the one line for the list is missing, too long or ends in a full stop: ' + t.short);
  if (t.see) ok(target(t.see), w, 'links to ' + t.see + ', which does not exist');
  if (t.fen) {
    if (!legalPos(t.fen, w, t.chess960)) continue;
    if (t.id === 'chess960') check960(t.fen, w);
    const f = after(t.fen, t.line, w, t.chess960);
    if (f) for (const c of t.c ?? []) await claim(t.line ? (c === 'fav:white' ? f : t.fen) : t.fen, c, w);
    for (const z of t.zone ?? []) ok(/^[a-h][1-8]$/.test(z), w, 'bad zone square ' + z);
  } else ok(!t.c?.length, w, 'facts without a board');
}
// every chess term the coach, reviews and lessons use
const TERM_WORDS = 'fork,pin,skewer,discovered attack,discovered check,double check,check,checkmate,mate,stalemate,draw,castle,castling,en passant,promotion,promote,underpromotion,sacrifice,gambit,opening,middlegame,endgame,tempo,development,develop,centre,center,fianchetto,outpost,hole,weak square,isolated pawn,doubled pawns,passed pawn,passed,backward pawn,pawn chain,open file,half-open file,seventh rank,back rank,bishop pair,initiative,zugzwang,opposition,triangulation,tablebase,blunder,mistake,inaccuracy,brilliant,great move,best move,excellent,good move,book move,book,miss,material,exchange,trade,trading,hanging,free piece,defender,attacker,overloaded,deflection,decoy,attraction,clearance,interference,intermezzo,in-between move,zwischenzug,x-ray,battery,quiet move,threat,counterattack,prophylaxis,space,king safety,pawn storm,minority attack,trapped piece,desperado,perpetual check,repetition,threefold,fifty-move,insufficient material,flag,time control,increment,rating,accuracy,evaluation,eval,engine,expected points,notation,file,rank,diagonal,long diagonal,kingside,queenside,minor piece,major piece,rule of the square,key square,lucena,philidor,vancura,bridge,wrong bishop,rook pawn,knight pawn,outside passed pawn,breakthrough,smothered,back-rank,luft,escape square,windmill,fortress,mate in,forced,only move'.split(',');
const SOURCES = ['packages/review/src/phrases.ts', 'packages/review/src/coach.ts', 'packages/review/src/ideas.ts', 'packages/review/src/summary.ts', 'packages/review/src/classify.ts', 'content/learn/path.ts', 'packages/web/src/lib/learn/words.ts', 'packages/web/src/lib/puzzles/explain.ts', 'packages/web/src/lib/CoachCard.svelte', 'packages/web/src/lib/ReviewHead.svelte'];
const srcText = SOURCES.filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n').toLowerCase();
const known = new Set(TERMS.flatMap((t) => [t.term, ...(t.aliases ?? [])].map((s) => s.toLowerCase())));
for (const word of TERM_WORDS) {
  const re = new RegExp('\\b' + word.replace(/-/g, '[- ]') + '\\b');
  if (re.test(srcText)) ok(known.has(word), 'glossary', '"' + word + '" is used by the coach or the lessons but has no entry');
}

// ---------- 6. rules ----------
for (const r of RULES) {
  const w = 'rule ' + r.id;
  if (!legalPos(r.fen, w, r.chess960)) continue;
  const pos0 = Position.fromFen(r.fen, r.chess960);
  for (const m of r.legal ?? []) { let good = true; try { parseSanCode(Position.fromFen(r.fen, r.chess960), m); } catch { good = false; } ok(good, w, m + ' should be legal'); }
  for (const m of r.illegal ?? []) { let good = true; try { parseSanCode(Position.fromFen(r.fen, r.chess960), m); } catch { good = false; } ok(!good, w, m + ' should be illegal'); }
  const fens = playSans(r.fen, sanList(r.line), w, r.chess960);
  if (!fens) continue;
  const end = Position.fromFen(fens.at(-1) ?? r.fen, r.chess960);
  if (r.end === 'check') ok(end.inCheck() && !end.isCheckmate(), w, 'not check');
  if (r.end === 'checkmate') ok(end.isCheckmate(), w, 'not checkmate');
  if (r.end === 'stalemate') ok(end.isStalemate(), w, 'not stalemate');
  if (r.end === 'threefold') { const keys = [pos0.repetitionKey(), ...fens.map((f) => Position.fromFen(f).repetitionKey())]; ok(keys.filter((k) => k === end.repetitionKey()).length >= 3, w, 'the position does not come up three times'); }
  if (r.end === 'fifty') ok(end.halfmove >= 100 && !end.isCheckmate(), w, 'the count is ' + end.halfmove + ' half-moves');
  if (r.end === 'insufficient') { ok(end.isInsufficientMaterial(), w, 'not insufficient by the rules package'); for (const f of r.also ?? []) ok(Position.fromFen(f).isInsufficientMaterial(), w, f + ' should be insufficient'); for (const f of r.notAlso ?? []) ok(!Position.fromFen(f).isInsufficientMaterial(), w, f + ' should not be insufficient'); }
  if (r.end === 'timeout-draw') { ok(!canMate(end, 'white'), w, 'White can mate here by the online rule'); for (const f of r.also ?? []) ok(!canMate(Position.fromFen(f), 'white'), w, f + ': White should not be able to mate'); for (const f of r.notAlso ?? []) ok(canMate(Position.fromFen(f), 'white'), w, f + ': White should be able to mate'); }
  if (r.id === 'castling') { const a = Position.fromFen(fens.at(-1)!); ok(a.pieceAt('c1')?.role === 'king' && a.pieceAt('d1')?.role === 'rook', w, 'long castling does not end with king c1 and rook d1'); }
  if (r.id === 'en-passant') { const a = grid(fens.at(-1)!); ok(a[sqIdx('d5')] === '' && a[sqIdx('d6')] === 'P', w, 'the d5 pawn is not taken'); }
  if (r.piece) {
    const p0 = Position.fromFen(r.fen);
    const dests = new Set(p0.legalCodes().map((c) => p0.uci(c)).filter((u) => u.startsWith(r.piece!)).map((u) => u.slice(2, 4)));
    const zone = new Set(r.zone ?? []);
    ok(dests.size === zone.size && [...dests].every((d) => zone.has(d)), w, 'the marked squares are not the moves of the piece on ' + r.piece + ': ' + [...dests].sort().join(' '));
  }
  for (const c of r.c ?? []) await claim(r.fen, c, w);
  ok(RULE_GROUPS.includes(r.group), w, 'no group');
}
function check960(fen: string, w: string) {
  ok(fen.split(' ')[0] === chess960Fen(0).split(' ')[0], w, 'the example is not start position 0');
  for (let n = 0; n < 960; n++) {
    const row = chess960Fen(n).split(' ')[0].split('/')[7];
    const b = [...row].map((ch, i) => (ch === 'B' ? i % 2 : -1)).filter((x) => x >= 0);
    const k = row.indexOf('K'), r1 = row.indexOf('R'), r2 = row.lastIndexOf('R');
    if (!(b.length === 2 && b[0] !== b[1] && r1 < k && k < r2 && chess960Fen(n).split(' ')[0].split('/')[0] === row.toLowerCase())) { flag(w, 'start position ' + n + ' breaks the rules: ' + row); break; }
    checks++;
  }
  ok(new Set(Array.from({ length: 960 }, (_, n) => chess960Fen(n).split(' ')[0])).size === 960, w, 'the 960 positions are not all different');
}

// ---------- 7. games ----------
mkdirSync('content/library/verify', { recursive: true });
async function wiki(title: string): Promise<string> {
  const file = 'content/library/verify/' + slug(title) + '.txt';
  if (existsSync(file)) return readFileSync(file, 'utf8');
  const r = await fetch('https://en.wikipedia.org/w/index.php?action=raw&title=' + encodeURIComponent(title), { headers: { 'user-agent': 'rooq-library-check/1.0' } });
  const t = r.ok ? await r.text() : '';
  writeFileSync(file, t);
  return t;
}
const bare = (s: string) => s.replace(/[+#!?]/g, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O');
for (const gm of GAMES) {
  const w = 'game ' + gm.id;
  ok(gm.year < 1950, w, 'not before 1950');
  const sans = sanList(gm.moves);
  const f = playSans(STD, sans, w);
  if (!f) continue;
  const last = Position.fromFen(f.at(-1)!);
  if (last.isCheckmate()) ok(gm.result === (last.toMove === 'black' ? '1-0' : '0-1'), w, 'mate, but the result says ' + gm.result);
  for (const k of gm.keys) ok(sans.includes(k), w, 'the key move ' + k + ' is not in the game');
  for (const n of gm.notes) {
    const i = noteIndex(sans, n.at);
    if (!ok(i >= 0, w, 'note on ' + n.at + ': no such move')) continue;
    const wn = w + ' note ' + n.at;
    for (const c of n.c ?? []) {
      if (c.startsWith('next:')) ok(sans[i + 1] === c.slice(5), wn, c + ': the next move is ' + sans[i + 1]);
      else if (c.startsWith('mates:')) { const g2 = playSans(f[i], sanList(c.slice(6)), wn, false, true); ok(!!g2 && Position.fromFen(g2.at(-1)!).isCheckmate(), wn, c + ' is not mate'); }
      else if (c.startsWith('alt-mate:')) { const g2 = playSans(i ? f[i - 1] : STD, [c.slice(9)], wn, false, false); ok(!!g2 && Position.fromFen(g2[0]).isCheckmate(), wn, c + ' is not mate'); }
      else if (c.startsWith('opening:')) { const nm = openingOf(sans.slice(0, i + 1)); ok(nm === c.slice(8), wn, 'the opening is ' + nm); }
      else await claim(f[i], c, wn);
    }
  }
  for (const c of gm.c ?? []) {
    if (c.startsWith('opening:')) { const n = openingOf(sans); ok(n.startsWith(c.slice(8)), w, 'the opening is ' + n); notes.push(w + ': opening ' + n); continue; }
    if (c.startsWith('@')) {
      const [at, ...rest] = c.slice(1).split(':');
      const i = sans.indexOf(at);
      if (!ok(i >= 0, w, c + ': no move ' + at)) continue;
      const fen = f[i];
      if (rest[0] === 'refute') { const g2 = playSans(fen, [rest[1]], w + ' ' + c, false, false); if (g2) { const v = await whiteScore(g2[0]); ok((rest[2] === 'white' ? v : -v) >= 3, w, c + ': after ' + rest[1] + ' the engine says ' + v.toFixed(2) + ' for White'); } }
      else if (rest[0] === 'mate-threat') { const p = Position.fromFen(fen); const pass = fen.split(' '); pass[1] = pass[1] === 'w' ? 'b' : 'w'; pass[3] = '-'; const q = Position.fromFen(pass.join(' ')); const hit = q.legalCodes().some((code) => { const x = Position.fromFen(q.fen()); x.make(code); x.commit(); return Position.fromFen(x.fen()).isCheckmate() && sqN((code >> 6) & 63) === rest[1]; }); ok(!p.isCheckmate() && hit, w, c + ' does not hold'); }
      else await claim(fen, rest.join(':'), w + ' ' + c);
      continue;
    }
    await claim(f.at(-1)!, c, w);
  }
  // Wikipedia: the whole move list in order, the surnames and the year
  let confirmed = false;
  for (const title of gm.wiki) {
    const t = await wiki(title);
    if (!t) { notes.push(w + ': no Wikipedia article ' + title); continue; }
    const toks = [...t.matchAll(/\b(O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=?[QRBN])?|[a-h][1-8](?:=?[QRBN])?)/g)].map((m) => bare(m[1].replace(/=?([QRBN])$/, (x, p) => '=' + p)));
    let j = 0, gap = 0, maxGap = 0;
    for (const tok of toks) { if (j < sans.length && tok === bare(sans[j])) { j++; maxGap = Math.max(maxGap, gap); gap = 0; } else gap++; }
    const surnames = [gm.white, gm.black].map((n) => n.split(' ').at(-1)!.replace('Brunswick', 'Brunswick'));
    const named = surnames.every((s) => t.includes(s));
    const year = t.includes(String(gm.year));
    if (j === sans.length && named && year) { confirmed = true; notes.push(w + ': moves, players and year match ' + title + ' (largest gap ' + maxGap + ' tokens)'); break; }
    notes.push(w + ': ' + title + ' matched ' + j + ' of ' + sans.length + ' moves' + (j < sans.length ? ' (stuck at ' + sans[j] + ')' : '') + ', players ' + named + ', year ' + year);
  }
  ok(confirmed, w, 'not confirmed by Wikipedia');
}

// ---------- 8. words ----------
const texts: [string, string][] = [
  ...Object.entries(IDEAS).flatMap(([n, xs]) => xs.map((x): [string, string] => ['plans ' + n, x.text])),
  ...TRAPS.flatMap((t) => [t.name, ...t.text].map((x): [string, string] => ['trap ' + t.id, x])),
  ...ENDGAMES.flatMap((e) => [e.name, ...e.text].map((x): [string, string] => ['endgame ' + e.id, x])),
  ...MATES.flatMap((e) => [e.name, ...e.text].map((x): [string, string] => ['mate ' + e.id, x])),
  ...Object.entries(THEME_TEXT).flatMap(([k, xs]) => xs.map((x): [string, string] => ['theme ' + k, x])),
  ...TERMS.flatMap((e) => [e.term, e.short, ...e.text].map((x): [string, string] => ['term ' + e.id, x])),
  ...RULES.flatMap((e) => [e.name, ...e.text].map((x): [string, string] => ['rule ' + e.id, x])),
  ...GAMES.flatMap((e) => [e.name, ...e.text, ...e.notes.map((n) => n.text)].map((x): [string, string] => ['game ' + e.id, x])),
];
for (const [w, x] of texts) {
  const bad = /\b(defense|center|color|colored|maneuver|ship|ships|shipped|shipping|simply|just|basically|obviously|stockfish|lichess|chess\.com|syzygy)\b/i.exec(x);
  ok(!bad, w, 'uses "' + bad?.[0] + '": ' + x);
}

pool?.quit();
writeFileSync('content/library/qa-report.json', JSON.stringify({ checks, flags, notes }, null, 1));
for (const n of notes) console.log('  ' + n);
console.log(checks + ' checks, ' + flags.length + ' flags');
for (const f of flags) console.log('FLAG ' + f);
process.exit(flags.length ? 1 : 0);
