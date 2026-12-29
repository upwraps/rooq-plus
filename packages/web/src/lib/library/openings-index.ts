/**
 * The opening tree: every named line of lichess chess-openings (CC0) as one entry per name. A name that the data lists
 * under several move orders gets one main line (the shortest: the first point the name applies) and keeps the others
 * as other move orders. Shared by the Library page and scripts/library/qa.ts.
 */
import { slug, british } from './slug';

export type Row = [eco: string, name: string, san: string];
export interface OpeningEntry {
  /** the lichess name (American spelling), the key for plans and stats */
  name: string;
  /** British spelling, as shown */
  title: string;
  slug: string;
  eco: string;
  san: string;
  /** other move orders with the same name */
  alts: string[];
  family: string;
  /** the part after the family, British: "Najdorf Variation, English Attack" */
  rest: string;
  /** 0 for a family line, 1 for a variation, 2 and up for sub-variations */
  depth: number;
  /** the nearest named line above this one (lichess name) */
  parent?: string;
}
export interface OpeningFamily { name: string; title: string; slug: string; ecos: string[]; entries: OpeningEntry[] }

/** the family: the name up to its first colon, or its first comma ("Polish Opening, with d5" is a line of the Polish) */
export const familyOf = (name: string) => name.split(/[:,]/)[0].trim();

/** a part of a name that is only an adjective reads as a variation: "Closed" is shown as "Closed Variation" */
const BARE = new Set(['Closed', 'Open', 'Normal', 'Traditional', "Queen's Knight"]);
export function tidy(shown: string): string {
  const i = shown.indexOf(':');
  if (i < 0) return shown;
  return shown.slice(0, i + 2) + shown.slice(i + 2).split(', ').map((p) => (BARE.has(p) ? p + ' Variation' : p)).join(', ');
}

/** weight: how often a name is played; the tree lists the most played lines first (by name when not given) */
export function buildOpenings(rows: Row[], weight?: (name: string) => number) {
  const by = new Map<string, Row[]>();
  for (const r of rows) { const xs = by.get(r[1]); if (xs) xs.push(r); else by.set(r[1], [r]); }
  const list: OpeningEntry[] = [];
  for (const [name, rs] of by) {
    const main = rs.reduce((a, b) => (b[2].split(' ').length < a[2].split(' ').length ? b : a));
    const fam = familyOf(name);
    const cut = name.includes(':') ? name.indexOf(':') : name.indexOf(',');
    const rest = cut >= 0 ? british(name.slice(cut + 1).trim()) : '';
    list.push({ name, title: tidy(british(name)), slug: slug(british(name)), eco: main[0], san: main[2], alts: rs.filter((r) => r !== main).map((r) => r[2]), family: fam, rest: rest ? tidy(british(fam) + ': ' + rest).slice(british(fam).length + 2) : '', depth: rest ? 1 + (rest.match(/,/g)?.length ?? 0) : 0 });
  }
  const names = new Set(list.map((e) => e.name));
  // the parent of a line is the line its moves grow from: the longest main line of the same family that its main line
  // starts with (so the Najdorf sits under 2...d6 4.Nxd4 Nf6, and "Smith-Morra Gambit Accepted" under the gambit);
  // a line no other line of its family leads to goes under the nearest name above it
  const byMain = new Map<string, OpeningEntry>();
  for (const e of list) { const k = e.family + '|' + e.san; const o = byMain.get(k); if (!o || e.depth < o.depth) byMain.set(k, e); }
  for (const e of list) {
    if (!e.rest) continue;
    const m = e.san.split(' ');
    for (let i = m.length - 1; i > 0 && !e.parent; i--) { const p = byMain.get(e.family + '|' + m.slice(0, i).join(' ')); if (p && p !== e) e.parent = p.name; }
    if (e.parent) continue;
    let p = e.name;
    while (true) {
      p = p.includes(',') ? p.slice(0, p.lastIndexOf(',')) : p.includes(':') ? familyOf(p) : '';
      if (!p) break;
      if (names.has(p)) { e.parent = p; break; }
    }
  }
  const fams = new Map<string, OpeningFamily>();
  for (const e of list) {
    let f = fams.get(e.family);
    if (!f) fams.set(e.family, (f = { name: e.family, title: british(e.family), slug: slug(british(e.family)), ecos: [], entries: [] }));
    f.entries.push(e);
    if (!f.ecos.includes(e.eco)) f.ecos.push(e.eco);
  }
  for (const f of fams.values()) {
    f.ecos.sort();
    // tree order: each line followed by the lines under it
    const kids = new Map<string, OpeningEntry[]>();
    const roots: OpeningEntry[] = [];
    const inFam = new Set(f.entries.map((x) => x.name));
    for (const e of f.entries) { if (e.parent && inFam.has(e.parent)) { const k = kids.get(e.parent); if (k) k.push(e); else kids.set(e.parent, [e]); } else roots.push(e); }
    const byDepthName = (a: OpeningEntry, b: OpeningEntry) => (weight ? weight(b.name) - weight(a.name) : a.depth - b.depth) || a.name.localeCompare(b.name);
    const out: OpeningEntry[] = [];
    const walk = (e: OpeningEntry) => { out.push(e); for (const k of (kids.get(e.name) ?? []).sort(byDepthName)) walk(k); };
    roots.sort(byDepthName).forEach(walk);
    f.entries = out;
  }
  return { list, byName: new Map(list.map((e) => [e.name, e])), bySlug: new Map(list.map((e) => [e.slug, e])), families: [...fams.values()] };
}

/**
 * The results data by the names of the opening list: a name the list no longer has (an older spelling, such as
 * "Mieses-Kotroc" for "Mieses-Kotrč") goes to the name it matches without accents and punctuation, else to its family's
 * own line, so a family's games and its tree add up to the same number.
 */
export function remapStats(list: OpeningEntry[], names: Record<string, number[]>): Record<string, number[]> {
  const known = new Map(list.map((e) => [e.name, e]));
  const key = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const byKey = new Map(list.map((e) => [key(e.name), e.name]));
  const out: Record<string, number[]> = {};
  for (const [n, row] of Object.entries(names)) {
    const fam = n.split(/[:,]/)[0].trim();
    const to = known.has(n) ? n : byKey.get(key(n)) ?? (known.has(fam) ? fam : n);
    const o = out[to];
    out[to] = o ? o.map((v, i) => v + row[i]) : [...row];
  }
  return out;
}

/** games for each line: its own and those of every line under it in the tree */
export function branchTotals(list: OpeningEntry[], own: (name: string) => number): Map<string, number> {
  const kids = new Map<string, OpeningEntry[]>();
  for (const e of list) if (e.parent) { const k = kids.get(e.parent); if (k) k.push(e); else kids.set(e.parent, [e]); }
  const memo = new Map<string, number>();
  const sum = (e: OpeningEntry): number => { const m = memo.get(e.name); if (m !== undefined) return m; const v = own(e.name) + (kids.get(e.name) ?? []).reduce((a, k) => a + sum(k), 0); memo.set(e.name, v); return v; };
  for (const e of list) sum(e);
  return memo;
}

/**
 * statsFor over one prepared table: the names grouped by family once, so each call looks at its own family's names
 * only (every name statsFor counts has the same family as the asked name) instead of every name in the data.
 */
export function statsIndex(stats: Record<string, number[]>): (name: string) => ReturnType<typeof statsFor> {
  const byFam = new Map<string, Record<string, number[]>>();
  for (const [n, row] of Object.entries(stats)) {
    const f = familyOf(n);
    const g = byFam.get(f);
    if (g) g[n] = row; else byFam.set(f, { [n]: row });
  }
  return (name) => statsFor(name, byFam.get(familyOf(name)) ?? {});
}

/** results for a name and every line under it: [white wins, draws, black wins] per rating band, then the total */
export function statsFor(name: string, stats: Record<string, number[]>): { bands: number[][]; total: number[] } | null {
  const bands = [0, 1, 2, 3, 4].map(() => [0, 0, 0]);
  let any = false;
  const top = !name.includes(':');
  for (const [n, row] of Object.entries(stats)) {
    if (!(n === name || n.startsWith(name + ', ') || (top && n.startsWith(name + ':')))) continue;
    any = true;
    for (let b = 0; b < 5; b++) for (let k = 0; k < 3; k++) bands[b][k] += row[b * 3 + k];
  }
  if (!any) return null;
  const total = [0, 1, 2].map((k) => bands.reduce((a, r) => a + r[k], 0));
  return { bands, total };
}
