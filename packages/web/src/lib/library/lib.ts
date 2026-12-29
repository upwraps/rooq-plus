/**
 * The Library's data, loaded on first use (the page or the search box): the opening tree with results from lichess
 * games, the endgames, checkmates, tactics themes, glossary, rules and famous games, and one search index over all of
 * it. Facts are checked by scripts/library/qa.ts.
 */
import { Position, parseSanCode, sanOf } from '@rooq/rules';
import { buildOpenings, statsFor, statsIndex, branchTotals, remapStats, type OpeningEntry, type OpeningFamily, type Row } from './openings-index';
import { slug, british } from './slug';
import type { Endgame } from './content/endgames';
import type { Mate } from './content/mates';
import type { Term } from './content/glossary';
import type { Rule } from './content/rules';
import type { FamousGame } from './content/games';
import type { Idea, Trap } from './content/openings';
import { THEMES } from '../puzzles/themes';

export const STD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export type Sec = 'openings' | 'traps' | 'endgames' | 'checkmates' | 'tactics' | 'glossary' | 'rules' | 'games';
export const SECTIONS: { key: Sec; name: string; one: string; unit: string }[] = [
  { key: 'openings', name: 'Openings', one: 'Opening', unit: 'lines' },
  { key: 'endgames', name: 'Endgames', one: 'Endgame', unit: 'positions' },
  { key: 'checkmates', name: 'Checkmates', one: 'Checkmate', unit: 'patterns' },
  { key: 'tactics', name: 'Tactics', one: 'Tactic', unit: 'themes' },
  { key: 'glossary', name: 'Glossary', one: 'Glossary', unit: 'words' },
  { key: 'rules', name: 'Rules', one: 'Rule', unit: 'topics' },
  { key: 'games', name: 'Famous games', one: 'Famous game', unit: '' },
];
export const secName = (s: Sec) => (s === 'traps' ? 'Opening traps' : SECTIONS.find((x) => x.key === s)!.name);

export interface Example { id: string; fen: string; moves: string[]; themes: string[]; rating: number }
export interface Hit { sec: Sec; id: string; name: string; sub: string; words: string; rank: number; /** openings: the family, and the name after it */ family?: string; rest?: string; own?: string; featured?: boolean; /** where it comes in the plans, which list the best-known lines first */ order?: number }
export type Next = [san: string, white: number, draw: number, black: number];
/** the opening the trap comes from, the name it goes by in lists (a catch-all family gives the line's own name), the side that sets it */
export interface TrapInfo { opening: OpeningEntry | null; family: string; side: 'white' | 'black' }
/**
 * Catch-all families: named after a first move, holding every line without a name of its own. The Library home's most
 * played list leaves them out, and a trap from one of them goes by its line's own name (Budapest, not Indian Defence).
 */
export const BUCKETS = ["King's Pawn Game", "Queen's Pawn Game", 'Indian Defense', 'Zukertort Opening', "Van't Kruijs Opening", 'Horwitz Defense', 'Mieses Opening'];
export interface Lib {
  openings: OpeningEntry[];
  bySlug: Map<string, OpeningEntry>;
  byName: Map<string, OpeningEntry>;
  families: (OpeningFamily & { games: number; first: string })[];
  games: (name: string) => number;
  /** featured: the lines with plans written for them */
  featured: Set<string>;
  /** the lines one step under a name, most played first */
  kids: (name: string) => OpeningEntry[];
  /** the moves played next after a line of moves from the start (space-separated SAN), most played first */
  next: (line: string) => Next[] | undefined;
  /** an entry whose main line is exactly these moves */
  byLine: Map<string, OpeningEntry>;
  /** the deepest named position a line of moves passes through */
  openingAt: (moves: string[]) => OpeningEntry | null;
  /** other move orders of a name that reach the same position as its main line */
  transpositions: (e: OpeningEntry) => string[];
  trapInfo: Map<string, TrapInfo>;
  movesGames: number;
  stats: (name: string) => ReturnType<typeof statsFor>;
  ideas: Record<string, Idea[]>;
  traps: Trap[];
  endgames: Endgame[];
  endgameGroups: string[];
  mates: Mate[];
  themes: { key: string; name: string; text: string[]; group: string; example?: Example }[];
  terms: Term[];
  rules: Rule[];
  ruleGroups: string[];
  famous: FamousGame[];
  hits: Hit[];
  totalGames: number;
}

let p: Promise<Lib> | null = null;
export function loadLibrary(): Promise<Lib> {
  p ??= (async () => {
    const [rows, st, mv, op, eg, mt, th, ex, gl, ru, gm] = await Promise.all([
      import('../../data/openings.json').then((m) => m.default as unknown as Row[]),
      import('../../data/opening-stats.json').then((m) => m.default as unknown as { games: number; names: Record<string, number[]> }),
      import('../../data/opening-moves.json').then((m) => m.default as unknown as { games: number; p: Record<string, Next[]> }),
      import('./content/openings'), import('./content/endgames'), import('./content/mates'), import('./content/themes'),
      import('./content/theme-examples.json').then((m) => m.default as unknown as Record<string, Example>),
      import('./content/glossary'), import('./content/rules'), import('./content/games'),
    ]);
    // games per line: its own games and those of every line in its branch of the tree (the tree follows the moves)
    let gsum = new Map<string, number>();
    const games = (name: string) => gsum.get(name) ?? 0;
    const o = buildOpenings(rows, games);
    st.names = remapStats(o.list, st.names);
    const own = (name: string) => (st.names[name] ?? []).reduce((a, b) => a + b, 0);
    gsum = branchTotals(o.list, own);
    // the tree order again, now the branch totals are known
    const o2 = buildOpenings(rows, games);
    o.families = o2.families;
    // a family's games: the same number its results show (every game under the name), so the order matches the counts
    const statsOfName = statsIndex(st.names);
    const famGames = (f: OpeningFamily) => { const s = statsOfName(f.name); return s ? s.total[0] + s.total[1] + s.total[2] : 0; };
    const families = o.families.map((f) => ({ ...f, games: famGames(f), first: (f.entries.find((e) => e.name === f.name) ?? f.entries[0]).san.split(' ')[0] })).sort((a, b) => b.games - a.games || a.title.localeCompare(b.title));
    const kidMap = new Map<string, OpeningEntry[]>();
    for (const e of o.list) if (e.parent) { const k = kidMap.get(e.parent); if (k) k.push(e); else kidMap.set(e.parent, [e]); }
    for (const k of kidMap.values()) k.sort((a, b) => games(b.name) - games(a.name) || a.title.localeCompare(b.title));
    // a line's results: every game in its branch
    const statsOf = (name: string) => {
      const e = o.byName.get(name);
      if (!e || !e.rest) return statsOfName(name);
      const bands = [0, 1, 2, 3, 4].map(() => [0, 0, 0]);
      let any = false;
      const add = (x: OpeningEntry) => { const row = st.names[x.name]; if (row) { any = true; for (let b = 0; b < 5; b++) for (let k = 0; k < 3; k++) bands[b][k] += row[b * 3 + k]; } for (const y of kidMap.get(x.name) ?? []) add(y); };
      add(e);
      return any ? { bands, total: [0, 1, 2].map((k) => bands.reduce((a, r) => a + r[k], 0)) } : null;
    };
    const byLine = new Map<string, OpeningEntry>();
    for (const e of o.list) if (!byLine.has(e.san)) byLine.set(e.san, e);
    // positions to names, for "which opening is this" (famous games, your games): built the first time it is needed,
    // since it plays every line
    const key4 = (f: string) => f.split(' ').slice(0, 4).join(' ');
    let fenIdx: { name: Map<string, OpeningEntry>; end: Map<string, string> } | null = null;
    const idx = () => {
      if (fenIdx) return fenIdx;
      const name = new Map<string, OpeningEntry>(), end = new Map<string, string>();
      for (const e of [...o.list].sort((a, b) => a.depth - b.depth)) { const f = key4(walk(STD, sans(e.san)).fens.at(-1)!); end.set(e.name, f); if (!name.has(f)) name.set(f, e); }
      return (fenIdx = { name, end });
    };
    const openingAt = (moves: string[]) => { const ix = idx(); let best: OpeningEntry | null = null; for (const f of walk(STD, moves).fens) { const e = ix.name.get(key4(f)); if (e) best = e; } return best; };
    const transpositions = (e: OpeningEntry) => (e.alts.length ? e.alts.filter((a) => key4(walk(STD, sans(a)).fens.at(-1)!) === idx().end.get(e.name)) : []);
    // a trap's opening: the longest named line its moves start with
    const prefixName = (moves: string[]) => { for (let i = moves.length; i > 0; i--) { const e = byLine.get(moves.slice(0, i).join(' ')); if (e) return e; } return null; };
    const trapInfo = new Map<string, TrapInfo>(op.TRAPS.map((t) => {
      const at = (t.opening ? o.byName.get(t.opening) : null) ?? prefixName(sans(t.moves).slice(0, t.at));
      const fam = at ? (BUCKETS.includes(at.family) && at.rest ? at.rest.split(',')[0].trim().replace(/ (Accepted|Declined)$/, '') : british(at.family)) : '';
      return [t.id, { opening: at, family: fam, side: t.at % 2 === 0 ? 'black' : 'white' }];
    }));
    const themes = th.THEME_GROUPS_LIB.flatMap((g) => g.keys.map((k) => ({ key: k, name: THEMES.get(k)?.name ?? k, text: th.THEME_TEXT[k] ?? [], group: g.name, example: ex[k] })));
    const aliasOf = new Map(Object.entries(op.ALIASES));
    const plain = (s: string) => s.toLowerCase().replace(/^the /, '');
    const titleOf = (see: string) => { const [s, x] = see.split('/'); if (s === 'openings') return o.bySlug.get(x)?.title ?? ''; if (s === 'endgames') return eg.ENDGAMES.find((e) => e.id === x)?.name ?? ''; if (s === 'checkmates') return mt.MATES.find((e) => e.id === x)?.name ?? ''; if (s === 'rules') return ru.RULES.find((e) => e.id === x)?.name ?? ''; if (s === 'tactics') return THEMES.get(x)?.name ?? ''; return ''; };
    const hits: Hit[] = [
      ...o.list.map((e): Hit => ({ sec: 'openings', id: e.slug, name: e.title, sub: e.eco, words: (e.title + ' ' + e.name + ' ' + e.eco + ' ' + (aliasOf.get(e.name) ?? []).join(' ')).toLowerCase(), rank: games(e.name), family: british(e.family), rest: e.rest, own: e.rest ? e.rest.split(',').at(-1)!.trim() : british(e.family), featured: e.name in op.IDEAS, order: Object.keys(op.IDEAS).indexOf(e.name) })),
      ...op.TRAPS.map((t): Hit => { const ti = trapInfo.get(t.id)!; return { sec: 'traps', id: t.id, name: t.name, sub: (ti.family ? ti.family + ' · ' : '') + 'for ' + (ti.side === 'white' ? 'White' : 'Black'), words: (t.name + ' ' + (t.aliases ?? []).join(' ')).toLowerCase(), rank: 0 }; }),
      ...eg.ENDGAMES.map((e): Hit => ({ sec: 'endgames', id: e.id, name: e.name, sub: 'Endgame', words: (e.name + ' ' + (e.aliases ?? []).join(' ')).toLowerCase(), rank: 0 })),
      ...mt.MATES.map((e): Hit => ({ sec: 'checkmates', id: e.id, name: e.name, sub: 'Checkmate', words: (e.name + ' ' + (e.aliases ?? []).join(' ')).toLowerCase(), rank: 0 })),
      ...themes.map((t): Hit => ({ sec: 'tactics', id: t.key, name: t.name, sub: 'Tactic', words: t.name.toLowerCase(), rank: 0 })),
      // a word whose entry only points at an entry of the same name (Fork, Lucena position) is found as that entry
      ...gl.TERMS.filter((t) => !t.see || !t.see.includes('/') || plain(titleOf(t.see)) !== plain(t.term)).map((t): Hit => ({ sec: 'glossary', id: t.id, name: t.term, sub: t.short, words: (t.term + ' ' + (t.aliases ?? []).join(' ')).toLowerCase(), rank: 0 })),
      ...ru.RULES.map((r): Hit => ({ sec: 'rules', id: r.id, name: r.name, sub: 'Rule', words: (r.name + ' ' + (r.aliases ?? []).join(' ')).toLowerCase(), rank: 0 })),
      ...gm.GAMES.map((g): Hit => ({ sec: 'games', id: g.id, name: gameTitle(g), sub: (g.name ? g.name + ', ' : '') + g.year, words: (g.name + ' ' + g.white + ' ' + g.black + ' ' + g.site + ' ' + g.year + ' ' + (g.aliases ?? []).join(' ')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), rank: 0 })),
    ];
    return {
      openings: o.list, bySlug: o.bySlug, byName: o.byName, families, games, stats: statsOf, featured: new Set(Object.keys(op.IDEAS)),
      kids: (n: string) => kidMap.get(n) ?? [], next: (line: string) => mv.p[line], byLine, openingAt, transpositions, trapInfo, movesGames: mv.games,
      ideas: op.IDEAS, traps: [...op.TRAPS].sort((a, b) => (trapInfo.get(b.id)!.opening ? games(trapInfo.get(b.id)!.opening!.family) : 0) - (trapInfo.get(a.id)!.opening ? games(trapInfo.get(a.id)!.opening!.family) : 0) || a.name.localeCompare(b.name)),
      endgames: eg.ENDGAMES, endgameGroups: eg.ENDGAME_GROUPS, mates: mt.MATES, themes,
      // chess terms A to Z, then the words of the game review
      terms: [...gl.TERMS].sort((a, b) => (a.group === 'review' ? 1 : 0) - (b.group === 'review' ? 1 : 0) || a.term.localeCompare(b.term)),
      rules: [...ru.RULES].sort((a, b) => ru.RULE_GROUPS.indexOf(a.group) - ru.RULE_GROUPS.indexOf(b.group)), ruleGroups: ru.RULE_GROUPS,
      famous: [...gm.GAMES].sort((a, b) => a.year - b.year), hits, totalGames: st.games,
    };
  })();
  p.catch(() => (p = null));
  return p;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '');
/**
 * what a search finds: the exact name first (a glossary word before the openings that use it), then names that start
 * with the words, then openings whose own name (the family, or the last part of the name) holds them, most played first
 */
export function searchLib(lib: Lib, q: string): Hit[] {
  const t = norm(q.trim()).replace(/^the /, '');
  if (!t) return [];
  const words = t.split(/\s+/);
  const out: { h: Hit; s: number }[] = [];
  for (const h of lib.hits) {
    const w = h.words.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '');
    if (!words.every((x) => w.includes(x))) continue;
    const name = norm(h.name).replace(/^the /, '');
    const own = h.sec === 'openings' && words.every((x) => norm(h.own ?? '').includes(x) || norm(h.family ?? '').includes(x));
    // openings: the lines with plans of their own (the well-known ones) first, in the order the plans list them (best
    // known first), then the rest, most played first
    const s = (name === t ? 1e12 : 0) + (name.startsWith(t) ? 1e11 : 0) + (h.sec === 'openings' ? (own ? 3e10 : 0) + (h.featured ? 1.5e10 + (2000 - (h.order ?? 0)) * 1e7 : Math.min(h.rank, 1e10)) - (name.split(/[:,]/).length - 1) * 1e3 : 2e10);
    out.push({ h, s });
  }
  return out.sort((a, b) => b.s - a.s).map((x) => x.h);
}

/** a famous game as the list and the page name it: the players */
export const gameTitle = (g: { white: string; black: string }) => g.white + ' vs ' + g.black;
/** the side that won, by name */
export const winner = (g: { white: string; black: string; result: string }) => (g.result === '1-0' ? g.white.split(' ').at(-1) + ' won' : g.result === '0-1' ? surname(g.black) + ' won' : 'Drawn');
const surname = (n: string) => (n.includes(' and ') ? n : n.split(' ').at(-1)!);

/** SAN moves from a position: the FEN after each, and the UCI of each (for the last-move squares) */
export function walk(fen: string, sans: string[], chess960 = false): { fens: string[]; ucis: string[] } {
  const fens = [fen], ucis: string[] = [];
  let pos = Position.fromFen(fen, chess960);
  for (const s of sans) {
    let code: number;
    try { code = parseSanCode(pos, s); } catch { break; }
    ucis.push(pos.uci(code));
    pos.make(code); pos.commit();
    fens.push(pos.fen());
    pos = Position.fromFen(pos.fen(), chess960);
  }
  return { fens, ucis };
}
export const sans = (s?: string) => (s ? s.trim().split(/\s+/).filter(Boolean) : []);

/** a PGN for the analysis board or a review */
export function pgnOf(fen: string, moves: string[], headers: Record<string, string> = {}): string {
  const h = { ...headers };
  if (fen !== STD) { h.FEN = fen; h.SetUp = '1'; }
  const pos = Position.fromFen(fen);
  let n = pos.fullmove, black = pos.toMove === 'black';
  const parts: string[] = [];
  moves.forEach((m, i) => {
    if (!black) parts.push(n + '.');
    else if (i === 0) parts.push(n + '...');
    parts.push(m);
    if (black) n++;
    black = !black;
  });
  const res = headers.Result ?? '*';
  return Object.entries(h).map(([k, v]) => '[' + k + ' "' + v.replace(/"/g, "'") + '"]').join('\n') + (Object.keys(h).length ? '\n\n' : '') + parts.join(' ') + ' ' + res;
}

/** move pairs for showing a line: "1. e4 e5 2. Nf3" */
export function numbered(fen: string, moves: string[]): { label: string; ply: number }[] {
  const pos = Position.fromFen(fen);
  let n = pos.fullmove, black = pos.toMove === 'black';
  return moves.map((m, i) => { const label = (!black ? n + '. ' : i === 0 ? n + '... ' : '') + m; if (black) n++; black = !black; return { label, ply: i + 1 }; });
}

/** the side that chose the line: the side that made its last move */
export const ownerOf = (fen: string, moves: string[]): 'white' | 'black' => { const first = Position.fromFen(fen).toMove; return moves.length % 2 === 1 ? first : first === 'white' ? 'black' : 'white'; };
export const libPath = (sec: Sec, id = '') => 'library/' + sec + (id ? '/' + id : '');
export { slug, british, sanOf };
