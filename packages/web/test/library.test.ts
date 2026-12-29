import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildOpenings, statsFor, branchTotals, tidy, type Row } from '../src/lib/library/openings-index';
import { slug, british } from '../src/lib/library/slug';
import { pgnOf, numbered, ownerOf, walk, STD, gameTitle, winner } from '../src/lib/library/lib';
import { LIB_COUNTS, LIB_PICKS } from '../src/lib/library/counts';
import { ENDGAMES } from '../src/lib/library/content/endgames';
import { MATES } from '../src/lib/library/content/mates';
import { TERMS } from '../src/lib/library/content/glossary';
import { RULES } from '../src/lib/library/content/rules';
import { GAMES, noteIndex } from '../src/lib/library/content/games';
import { TRAPS } from '../src/lib/library/content/openings';
import { THEME_GROUPS_LIB } from '../src/lib/library/content/themes';
import { parsePgn } from '@rooq/rules';

const rows = JSON.parse(readFileSync('packages/web/src/data/openings.json', 'utf8')) as Row[];
const stats = JSON.parse(readFileSync('packages/web/src/data/opening-stats.json', 'utf8')) as { games: number; names: Record<string, number[]> };

describe('library openings', () => {
  const o = buildOpenings(rows);
  it('one entry per name, unique slugs, British names', () => {
    expect(o.list.length).toBe(new Set(rows.map((r) => r[1])).size);
    expect(o.bySlug.size).toBe(o.list.length);
    expect(o.list.every((e) => !e.title.includes('Defense'))).toBe(true);
    expect(slug("Queen's Gambit Declined")).toBe('queens-gambit-declined');
    expect(slug(british('Grünfeld Defense'))).toBe('grunfeld-defence');
  });
  it('the main line is the shortest order, the others are kept', () => {
    const pirc = o.byName.get('Pirc Defense')!;
    expect(pirc.san).toBe('e4 d6');
    expect(pirc.alts.length).toBe(3);
  });
  it('parents and depth', () => {
    const e = o.byName.get('Sicilian Defense: Najdorf Variation, English Attack')!;
    expect(e.depth).toBe(2);
    expect(e.parent).toBe('Sicilian Defense: Najdorf Variation');
    expect(o.byName.get('Sicilian Defense: Najdorf Variation')!.parent).toBe('Sicilian Defense: Modern Variations, Main Line');
    const fam = o.families.find((f) => f.name === 'Sicilian Defense')!;
    expect(fam.entries[0].name).toBe('Sicilian Defense');
    expect(fam.ecos[0]).toBe('B20');
  });
  it('the shown part after the family is British', () => {
    expect(o.byName.get('Italian Game: Two Knights Defense')!.rest).toBe('Two Knights Defence');
  });
  it('results add up a line and the lines under it', () => {
    const s = statsFor('Sicilian Defense', stats.names)!;
    const own = stats.names['Sicilian Defense'];
    const ownTotal = own.reduce((a, b) => a + b, 0);
    expect(s.total.reduce((a, b) => a + b, 0)).toBeGreaterThan(ownTotal);
    expect(s.bands.length).toBe(5);
    expect(statsFor('No Such Opening', stats.names)).toBeNull();
  });
});

describe('library helpers', () => {
  it('pgn for analysis, from the start and from a position', () => {
    const p = pgnOf(STD, ['e4', 'e5', 'Nf3']);
    expect(p).toBe('1. e4 e5 2. Nf3 *');
    const g = parsePgn(pgnOf('4k3/8/8/8/8/8/8/4K2R b K - 0 1', ['Kd7', 'Rh7+'], { White: 'A' }))[0];
    expect(g.headers.get('FEN')).toBe('4k3/8/8/8/8/8/8/4K2R b K - 0 1');
    expect(g.root.children[0].san).toBe('Kd7');
  });
  it('numbering and the side that chose a line', () => {
    expect(numbered(STD, ['e4', 'c5']).map((m) => m.label)).toEqual(['1. e4', 'c5']);
    expect(numbered('4k3/8/8/8/8/8/8/4K2R b K - 0 5', ['Kd7', 'Rh7+']).map((m) => m.label)).toEqual(['5... Kd7', '6. Rh7+']);
    expect(ownerOf(STD, ['e4', 'c5'])).toBe('black');
    expect(ownerOf(STD, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])).toBe('white');
    expect(walk(STD, ['e4', 'Ke2']).fens.length).toBe(2);
  });
});

describe('library fix 1', () => {
  it('the Learn page counts match the content', () => {
    const o = buildOpenings(rows);
    expect(LIB_COUNTS.openings).toBe(o.list.length.toLocaleString('en-GB') + ' lines');
    expect(LIB_COUNTS.endgames).toBe(ENDGAMES.length + ' positions');
    expect(LIB_COUNTS.checkmates).toBe(MATES.length + ' patterns');
    expect(LIB_COUNTS.tactics).toBe(THEME_GROUPS_LIB.flatMap((g) => g.keys).length + ' themes');
    expect(LIB_COUNTS.glossary).toBe(TERMS.length + ' words');
    expect(LIB_COUNTS.rules).toBe(RULES.length + ' topics');
    const years = GAMES.map((g) => g.year).sort((a, b) => a - b);
    expect(LIB_COUNTS.games).toBe(years[0] + ' to ' + years.at(-1));
  });
  it('names: British, players\' accents, no ".." from the data', () => {
    expect(british('Center Game')).toBe('Centre Game');
    expect(british('Sicilian Defense: Najdorf Variation, Opocensky Variation')).toBe('Sicilian Defence: Najdorf Variation, Opočenský Variation');
    expect(british("English Opening: King's English Variation, Four Knights Variation, Fianchetto Line, with .. d6")).toMatch(/with \.\.\.d6$/);
    expect(slug(british('Benko Gambit'))).toBe('benko-gambit');
  });
  it('the tree lists the most played lines first', () => {
    const w = (n: string) => statsFor(n, stats.names)?.total.reduce((a, b) => a + b, 0) ?? 0;
    const o = buildOpenings(rows, w);
    const fam = o.families.find((f) => f.name === 'Sicilian Defense')!;
    const first = fam.entries.filter((e) => e.parent === 'Sicilian Defense').slice(0, 5).map((e) => w(e.name));
    expect(first).toEqual([...first].sort((a, b) => b - a));
  });
  it('traps, games and glossary read the same way throughout', () => {
    expect(TRAPS.every((t) => / (Trap|Mate)$/.test(t.name))).toBe(true);
    const opera = GAMES.find((g) => g.id === 'opera-game')!;
    expect(gameTitle(opera)).toBe('Paul Morphy vs Duke Karl of Brunswick and Count Isouard');
    expect(winner(opera)).toBe('Morphy won');
    expect(noteIndex(['e4', 'd5', 'd4', 'd5'], 'd5^2')).toBe(3);
    expect(TERMS.every((t) => t.short && !t.short.endsWith('.'))).toBe(true);
    expect(TERMS.some((t) => t.id === 'back-rank-mate')).toBe(false);
    expect(RULES.some((r) => r.id === 'chess960')).toBe(false);
  });
});

describe('library fix 2', () => {
  const own = (n: string) => (stats.names[n] ?? []).reduce((a, b) => a + b, 0);
  const o = buildOpenings(rows);
  it('the tree follows the moves: a line sits under the line it grows from', () => {
    expect(o.byName.get('Sicilian Defense: Smith-Morra Gambit Accepted')!.parent).toBe('Sicilian Defense: Smith-Morra Gambit');
    expect(o.byName.get('Sicilian Defense: Najdorf Variation, Poisoned Pawn Accepted')!.parent).toBe('Sicilian Defense: Najdorf Variation, Poisoned Pawn Variation');
    expect(o.byName.get('Sicilian Defense: Kan Variation')!.parent).toBe('Sicilian Defense: French Variation, Open');
    expect(o.byName.get('Sicilian Defense: Accelerated Dragon')!.parent).toBe('Sicilian Defense: Open');
    for (const e of o.list) {
      if (!e.parent) continue;
      const p = o.byName.get(e.parent)!;
      expect(p.family).toBe(e.family);
      expect(e.san === p.san ? false : (e.san + ' ').startsWith(p.san + ' ') || e.name.startsWith(p.name)).toBe(true);
    }
  });
  it('a line counts its own games and every line under it', () => {
    const t = branchTotals(o.list, own);
    const kids = o.list.filter((e) => e.parent === 'Sicilian Defense: Najdorf Variation');
    expect(t.get('Sicilian Defense: Najdorf Variation')).toBe(own('Sicilian Defense: Najdorf Variation') + kids.reduce((a, k) => a + t.get(k.name)!, 0));
    expect(t.get('Sicilian Defense: Najdorf Variation')!).toBeGreaterThan(own('Sicilian Defense: Najdorf Variation'));
  });
  it('a bare adjective reads as a variation', () => {
    expect(tidy('Sicilian Defence: Closed')).toBe('Sicilian Defence: Closed Variation');
    expect(tidy('Sicilian Defence: Closed, Traditional')).toBe('Sicilian Defence: Closed Variation, Traditional Variation');
    expect(tidy('Sicilian Defence: Najdorf Variation')).toBe('Sicilian Defence: Najdorf Variation');
    expect(o.byName.get('Sicilian Defense: Closed')!.slug).toBe('sicilian-defence-closed');
  });
  it('names read the same way: no "The" on endgames, nicknames in capitals, players by surname in the list', () => {
    expect(ENDGAMES.every((e) => !/^The /.test(e.name))).toBe(true);
    for (const g of GAMES) {
      if (g.name) expect(g.name.split(' ').every((w) => /^[A-Z'"]/.test(w) || ['of', 'and'].includes(w))).toBe(true);
      for (const side of g.short.split(' vs ')) for (const part of side.replace(/^(Em|Ed)\. /, '').split(/, | and /)) expect((g.white + ' ' + g.black).includes(part.trim())).toBe(true);
    }
  });
  it('the picks on the Learn page exist under those names', () => {
    const find: Record<string, (id: string) => string | undefined> = {
      openings: (id) => o.bySlug.get(id)?.title, endgames: (id) => ENDGAMES.find((e) => e.id === id)?.name, checkmates: (id) => MATES.find((e) => e.id === id)?.name,
      tactics: (id) => (THEME_GROUPS_LIB.some((g) => g.keys.includes(id)) ? 'Fork' : undefined), glossary: (id) => TERMS.find((e) => e.id === id)?.term,
      rules: (id) => RULES.find((e) => e.id === id)?.name, games: (id) => GAMES.find((e) => e.id === id)?.name,
    };
    for (const p of LIB_PICKS) { const [s, id] = p.path.split('/'); expect(find[s](id)).toBe(p.name); }
  });
});
