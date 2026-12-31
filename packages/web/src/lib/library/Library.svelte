<script lang="ts">
  import { B } from '../base';
  import { newGame, Position, sanOf } from '@rooq/rules';
  import { tick, untrack } from 'svelte';
  import Info from '../Info.svelte';
  import MiniBoard from '../MiniBoard.svelte';
  import LibBoard from './LibBoard.svelte';
  import NextMoves from './NextMoves.svelte';
  import { icons } from '../icons';
  import { route, linkClick } from '../route.svelte';
  import { analysis as an } from '../analysis.svelte';
  import { review } from '../review.svelte';
  import { play } from '../play-state.svelte';
  import { history, type PlayedGame } from '../history.svelte';
  import { themeCounts } from '../puzzles/data';
  import { learnTitle } from '../learn/title.svelte';
  import { libFind, libMemo, libVisit, libToggleSave } from './state.svelte';
  import { loadLibrary, searchLib, walk, sans, pgnOf, numbered, ownerOf, libPath, secName, gameTitle, winner, BUCKETS, SECTIONS, STD, type Lib, type Sec, type Hit, type Next } from './lib';
  import type { OpeningEntry } from './openings-index';
  import { noteIndex } from './content/games';

  let { sub }: { sub: string } = $props();
  let lib = $state.raw<Lib | null>(null);
  let failed = $state(false);
  $effect(() => { void loadLibrary().then((l) => (lib = l), () => (failed = true)); });
  let counts = $state<Record<string, number>>({});
  $effect(() => { void themeCounts().then((c) => (counts = c), () => {}); });

  const parts = $derived(sub.split('/').filter(Boolean));
  const sec = $derived((parts[0] ?? '') as Sec | '');
  const given = $derived(parts.slice(1).join('/'));
  /** a section page with no entry shows its first one (the address stays the section's) */
  const id = $derived.by(() => {
    if (given || !lib || !sec) return given;
    if (sec === 'openings') return famFirst(lib.families[0]).slug;
    if (sec === 'traps') return lib.traps[0]?.id ?? '';
    if (sec === 'endgames') return lib.endgames[0]?.id ?? '';
    if (sec === 'checkmates') return lib.mates[0]?.id ?? '';
    if (sec === 'tactics') return lib.themes[0]?.key ?? '';
    if (sec === 'glossary') return lib.terms[0]?.id ?? '';
    if (sec === 'rules') return lib.rules[0]?.id ?? '';
    if (sec === 'games') return lib.famous[0]?.id ?? '';
    return '';
  });
  const go = (s: Sec | '', x = '') => route.learn(s ? libPath(s, x) : 'library');
  /** the address of a Library page, for links (Ctrl or middle click opens it in a new tab) */
  const libHref = (s: Sec | '', x = '') => B + 'learn/' + (s ? libPath(s, x) : 'library');
  const fmt = (n: number) => n.toLocaleString('en-GB');
  /** a short count for lists: 1.1m, 52k, 830 */
  const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'm' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));
  /** "c-file", "h-pawn": the hyphen does not break the line */
  const nb = (s: string) => s.replace(/\b([a-h])-(file|files|pawn|pawns|side)\b/g, '$1\u2011$2').replace(/\b(half|semi)-open\b/g, '$1\u2011open').replace(/\b(\d+\.(?:\.\.)?) (?=[KQRBNa-hO])/g, '$1\u00a0');
  const pct = (a: number, t: number) => (t ? Math.round((a / t) * 100) : 0);
  /** a move from the start with its number: "2. Nf3", "2... Nc6" (p: the moves before it) */
  const moveNo = (p: number, san: string) => Math.floor(p / 2) + 1 + (p % 2 ? '... ' : '. ') + san;
  const famFirst = (f: Lib['families'][number]) => f.entries.find((e) => e.name === f.name) ?? f.entries[0];
  $effect(() => { learnTitle.t = 'Library'; });
  // the browser tab names the entry on show
  $effect(() => { learnTitle.tab = view?.title ?? ''; return () => { learnTitle.tab = ''; }; });
  /** leaving the Library clears its search words (the top bar shows them while the results are open) */
  $effect(() => () => { libFind.q = ''; });
  const LEVELS = ['Basic', 'Intermediate', 'Advanced'];

  // ---------- the entry on show ----------
  interface View { title: string; tag?: string; fen: string; moves: string[]; start: 'end' | number; flip: boolean; shapes: string[]; zone: string[]; chess960?: boolean; board: boolean; arrows?: boolean; puzzle?: boolean }
  const opening = $derived(lib && sec === 'openings' && id ? lib.bySlug.get(id) ?? null : null);
  const trap = $derived(lib && sec === 'traps' ? lib.traps.find((t) => t.id === id) ?? null : null);
  const endgame = $derived(lib && sec === 'endgames' ? lib.endgames.find((t) => t.id === id) ?? null : null);
  const mate = $derived(lib && sec === 'checkmates' ? lib.mates.find((t) => t.id === id) ?? null : null);
  const theme = $derived(lib && sec === 'tactics' ? lib.themes.find((t) => t.key === id) ?? null : null);
  const term = $derived(lib && sec === 'glossary' ? lib.terms.find((t) => t.id === id) ?? null : null);
  const rule = $derived(lib && sec === 'rules' ? lib.rules.find((t) => t.id === id) ?? null : null);
  const famous = $derived(lib && sec === 'games' ? lib.famous.find((t) => t.id === id) ?? null : null);
  /** a glossary term with no board of its own shows the board of the entry it points to */
  const seeOf = (s?: string): View | null => { if (!s || !lib || !s.includes('/')) return null; const [a, b] = s.split('/'); return viewOf(a as Sec, b); };
  function viewOf(s: Sec, x: string): View | null {
    if (!lib) return null;
    const base = { shapes: [] as string[], zone: [] as string[], board: true, flip: false };
    if (s === 'openings') { const e = lib.bySlug.get(x); return e ? { ...base, title: e.title, tag: e.eco, fen: STD, moves: sans(e.san), start: 'end', flip: ownerOf(STD, sans(e.san)) === 'black' } : null; }
    if (s === 'traps') { const t = lib.traps.find((y) => y.id === x); return t ? { ...base, title: t.name, fen: STD, moves: sans(t.moves), start: t.at, flip: t.at % 2 === 0 } : null; }
    if (s === 'endgames') { const e = lib.endgames.find((y) => y.id === x); return e ? { ...base, title: e.name, tag: LEVELS[e.level - 1], fen: e.fen, moves: sans(e.line), start: 0, flip: !!e.flip, shapes: e.shapes ?? [], arrows: true } : null; }
    if (s === 'checkmates') { const e = lib.mates.find((y) => y.id === x); return e ? { ...base, title: e.name, fen: e.fen, moves: sans(e.line), start: 0, arrows: true } : null; }
    if (s === 'tactics') { const e = lib.themes.find((y) => y.key === x); if (!e) return null; const ex = e.example; if (!ex) return { ...base, title: e.name, fen: STD, moves: [], start: 0, board: false }; return { ...base, title: e.name, fen: ex.fen, moves: ucisToSans(ex.fen, ex.moves), start: 1, flip: ex.fen.split(' ')[1] === 'w', puzzle: true }; }
    if (s === 'glossary') { const e = lib.terms.find((y) => y.id === x); if (!e) return null; if (e.fen) return { ...base, title: e.term, fen: e.fen, moves: sans(e.line), start: 0, flip: !!e.flip, shapes: e.shapes ?? [], zone: e.zone ?? [], chess960: e.chess960 }; const v = seeOf(e.see); return v ? { ...v, title: e.term, tag: undefined, puzzle: false } : { ...base, title: e.term, fen: STD, moves: [], start: 0, board: false }; }
    if (s === 'rules') { const e = lib.rules.find((y) => y.id === x); return e ? { ...base, title: e.name, fen: e.fen, moves: sans(e.line), start: e.end === 'threefold' ? 'end' : 0, flip: e.fen.split(' ')[1] === 'b', shapes: e.shapes ?? [], zone: e.zone ?? [] } : null; }
    if (s === 'games') { const e = lib.famous.find((y) => y.id === x); return e ? { ...base, title: e.name || gameTitle(e), fen: STD, moves: sans(e.moves), start: 0 } : null; }
    return null;
  }
  /** puzzle moves come as UCI: write them as SAN for the move list */
  function ucisToSans(fen: string, ucis: string[]): string[] {
    const out: string[] = [];
    let pos = Position.fromFen(fen);
    for (const u of ucis) { const c = pos.legalCodes().find((x) => pos.uci(x) === u); if (c === undefined) break; out.push(sanOf(pos, c)); pos.make(c); pos.commit(); pos = Position.fromFen(pos.fen()); }
    return out;
  }
  const view = $derived(sec && id ? viewOf(sec, id) : null);
  const memoKey = $derived(sec && id ? sec + '/' + id : '');
  $effect(() => { const k = memoKey; if (k && view) untrack(() => libVisit(k)); });

  /** another line on the board (a plan, a move from Next moves) until the main line is asked for again */
  let alt = $state.raw<{ moves: string[]; i: number } | null>(null);
  let ply = $state(0);
  let result = $state<'' | 'wrong' | 'solved'>('');
  const startOf = (v: View) => (v.start === 'end' ? v.moves.length : v.start);
  const shown = $derived(view ? { fen: view.fen, moves: alt ? alt.moves : view.moves } : null);
  $effect(() => {
    const v = view;
    alt = null;
    result = '';
    ply = v ? startOf(v) : 0;
  });
  function mainLine() { if (!view) return; alt = null; ply = startOf(view); }
  /** the moves block follows the board: the move on show scrolled into view */
  let movesEl = $state<HTMLElement>();
  // the panel that scrolls (not the moves block) brings the move on show into view; scroll-margin keeps the Moves
  // heading above the first row in sight, so it is never left cut under the panel's title
  $effect(() => { void ply; void shown; const el = movesEl; if (el) void tick().then(() => { const b = el.querySelector('button.on') as HTMLElement | null; const sc = el.closest('.tb') as HTMLElement | null; if (b && sc) { const r = b.getBoundingClientRect(), p = sc.getBoundingClientRect(); if (r.top < p.top + 44 || r.bottom > p.bottom - 8) b.scrollIntoView({ block: 'nearest' }); } }); });

  // ---------- actions ----------
  const back = () => ({ label: 'Back to the library', key: libPath(sec as Sec, id), mode: 'learn' as const });
  function analyse(fen: string, moves: string[], at: number, label: string, flip: boolean, chess960 = false, headers: Record<string, string> = {}) {
    if (chess960) { an.games = []; an.setGame(newGame(fen, true)); }
    else if (!moves.length) an.load(fen);
    else an.load(pgnOf(fen, moves, headers));
    an.label = label;
    an.first();
    for (let i = 0; i < at; i++) an.next();
    an.orientation = flip ? 'black' : 'white';
    an.backTo = back();
    route.go('analysis');
  }
  /** the position on show, as the board shows it; a famous game keeps its players */
  function analyseShown(orientation: 'white' | 'black') {
    if (!view || !shown) return;
    const h: Record<string, string> = famous && !alt ? { White: famous.white, Black: famous.black, Result: famous.result } : {};
    analyse(shown.fen, shown.moves, ply, view.title, orientation === 'black', view.chess960, h);
  }
  function practise(fen: string, side: 'white' | 'black') { play.fromPosition(fen, side); route.go('play'); }
  function reviewGame() {
    if (!famous) return;
    an.load(pgnOf(STD, sans(famous.moves), { Event: famous.event, Site: famous.site, Date: famous.year + '.??.??', White: famous.white, Black: famous.black, Result: famous.result }));
    review.you = undefined;
    an.orientation = 'white';
    route.go('review');
  }
  function openGame(g: PlayedGame) { if (!an.load(g.pgn).ok) return; review.you = g.you; an.orientation = g.you === 'black' ? 'black' : 'white'; route.go('review'); }
  const saved = $derived(!!memoKey && libMemo.saved.includes(memoKey));

  // ---------- lists ----------
  /** the tree in groups by White's first move, most played first in each */
  const FIRSTS: [string, string][] = [['e4', '1. e4'], ['d4', '1. d4'], ['c4', '1. c4'], ['Nf3', '1. Nf3'], ['', 'Other first moves']];
  const famGroups = $derived(lib ? FIRSTS.map(([m, name]) => ({ name, fams: lib!.families.filter((f) => (m ? f.first === m : !FIRSTS.some(([x]) => x && x === f.first))) })).filter((g) => g.fams.length) : []);
  /** tree rows open: the family and every line above the one on show, plus what was opened by hand */
  let opened = $state<Record<string, boolean>>({});
  $effect(() => {
    const e = opening;
    if (!e || !lib) return;
    untrack(() => {
      // the line on show is open too, so the lines under it show
      const next = { ...opened, ['f:' + e.family]: true, [e.name]: true };
      for (let p = e.parent; p; p = lib!.byName.get(p)?.parent) next[p] = true;
      opened = next;
    });
  });
  /** the lines straight under a family header: the family's own line's lines, and lines with no named parent */
  const famRoots = (f: Lib['families'][number]) => { const own = f.entries.find((e) => e.name === f.name); return [...(own ? lib!.kids(own.name) : []), ...f.entries.filter((e) => e !== own && !e.parent)]; };
  /** what a tree row calls a line: the last part of its name ("...d6" from the data's ".. d6") */
  const label = (e: OpeningEntry) => (e.rest ? e.rest.split(',').at(-1)!.trim() : e.title);
  interface Row { id: string; name: string; sub?: string; group?: string; level?: number; fen?: string; side?: string; area?: { f: number; r: number; n: number } }
  /** a 4 x 4 window of the board round a king (the one mated, or the losing side's), so a small picture can be read */
  function around(fen: string, white: boolean): { f: number; r: number; n: number } {
    const rows = fen.split(' ')[0].split('/');
    let f = 4, r = 0;
    rows.forEach((row, y) => { let x = 0; for (const ch of row) { if (/\d/.test(ch)) x += +ch; else { if (ch === (white ? 'K' : 'k')) { f = x; r = 7 - y; } x++; } } });
    return { f: Math.max(0, Math.min(4, f - 1)), r: Math.max(3, Math.min(7, r + 2)), n: 4 };
  }
  const rows = $derived.by((): Row[] => {
    if (!lib) return [];
    if (sec === 'traps') return lib.traps.map((t) => { const ti = lib!.trapInfo.get(t.id)!; return { id: t.id, name: t.name, sub: (ti.family ? ti.family + ' · ' : '') + 'for ' + (ti.side === 'white' ? 'White' : 'Black') }; });
    if (sec === 'endgames') return lib.endgames.map((e) => { const mover = e.fen.split(' ')[1] === 'w' ? 'White' : 'Black', other = mover === 'White' ? 'Black' : 'White'; return { id: e.id, name: e.name, group: e.group, sub: LEVELS[e.level - 1] + ' · ' + (e.claim === 'draw' ? 'Draw' : (e.claim === 'win' ? mover : other) + ' wins') }; });
    if (sec === 'checkmates') return lib.mates.map((e) => { const fen = walk(e.fen, sans(e.line)).fens.at(-1)!; return { id: e.id, name: e.name, fen, area: around(fen, fen.split(' ')[1] === 'w') }; });
    if (sec === 'tactics') return lib.themes.map((e) => ({ id: e.key, name: e.name, group: e.group, sub: counts[e.key] ? fmt(counts[e.key]) + ' puzzles' : undefined }));
    if (sec === 'glossary') return lib.terms.filter((e) => (e.group === 'review') === (gmode === 'review')).map((e) => ({ id: e.id, name: e.term, sub: e.short, group: e.group === 'review' ? undefined : e.term[0].toUpperCase() }));
    if (sec === 'rules') return lib.rules.map((e) => ({ id: e.id, name: e.name, group: e.group }));
    if (sec === 'games') return lib.famous.map((e) => ({ id: e.id, name: e.short, sub: e.year + ' · ' + e.result.replace('1/2-1/2', '½-½') }));
    return [];
  });
  /** the line over a mate: who moves and mates */
  const mateLine = (fen: string) => (fen.split(' ')[1] === 'w' ? 'White' : 'Black') + ' to move and mate';
  /** the glossary: chess terms A to Z, or the words of the game review */
  let gmode = $state<'terms' | 'review'>('terms');
  $effect(() => { if (lib && sec === 'glossary' && id) { const t = lib.terms.find((x) => x.id === id); if (t) untrack(() => (gmode = t.group === 'review' ? 'review' : 'terms')); } });
  const letters = $derived(sec === 'glossary' && gmode === 'terms' ? [...new Set(rows.map((r) => r.group!))] : []);
  let listEl = $state<HTMLElement>();
  /** a letter's heading at the very top of the list (no part of the row above it shows) */
  function jump(g: string) { const el = listEl?.querySelector('[data-group="' + g + '"]') as HTMLElement | null; if (el && listEl) listEl.scrollTop = el.offsetTop - listEl.offsetTop; }
  /** the row on show is scrolled into view, clear of the fade at the bottom */
  $effect(() => {
    void id; void sec; void lib; void gmode;
    void tick().then(() => {
      const el = listEl?.querySelector('.sel') as HTMLElement | null;
      if (!el || !listEl) return;
      const r = el.getBoundingClientRect(), p = listEl.getBoundingClientRect();
      if (r.top < p.top || r.bottom > p.bottom - 44) listEl.scrollTop += r.top - p.top - p.height / 2 + r.height / 2;
    });
  });
  /** a list that runs on below its panel fades out at the bottom edge */
  function fade(node: HTMLElement) {
    const set = () => node.classList.toggle('lib-more', node.scrollHeight - node.scrollTop - node.clientHeight > 2);
    const ro = new ResizeObserver(set); ro.observe(node);
    const mo = new MutationObserver(set); mo.observe(node, { childList: true, subtree: true });
    node.addEventListener('scroll', set, { passive: true });
    set();
    return { destroy() { ro.disconnect(); mo.disconnect(); node.removeEventListener('scroll', set); } };
  }

  // ---------- opening details ----------
  const ideasOf = (e: OpeningEntry): { from: OpeningEntry; ideas: NonNullable<Lib['ideas'][string]> } | null => {
    if (!lib) return null;
    for (let x: OpeningEntry | undefined = e; x; x = x.parent ? lib.byName.get(x.parent) : undefined) if (lib.ideas[x.name]) return { from: x, ideas: lib.ideas[x.name] };
    const fam = lib.byName.get(e.family);
    return fam && lib.ideas[fam.name] ? { from: fam, ideas: lib.ideas[fam.name] } : null;
  };
  const plan = $derived(opening ? ideasOf(opening) : null);
  const st = $derived(lib && opening ? lib.stats(opening.name) : null);
  const kids = $derived(lib && opening ? lib.kids(opening.name) : []);
  let allKids = $state(false);
  /** the results by rating band, folded away until asked for */
  let bands = $state(false);
  $effect(() => { void opening; allKids = false; });
  const trapsHere = $derived(lib && opening ? lib.traps.filter((t) => (t.moves + ' ').startsWith(opening.san + ' ')) : []);
  const transp = $derived(lib && opening ? lib.transpositions(opening) : []);
  /** the explorer: what was played next in the position on the board, if the line is one the data follows */
  const nextLine = $derived(shown && opening ? shown.moves.slice(0, ply).join(' ') : '');
  const nexts = $derived(lib && opening ? lib.next(nextLine) ?? [] : []);
  function playNext(m: Next) {
    if (!lib || !shown) return;
    const moves = [...shown.moves.slice(0, ply), m[0]];
    const named = lib.byLine.get(moves.join(' '));
    if (named && named.slug !== opening?.slug) { go('openings', named.slug); return; }
    alt = { moves, i: -1 };
    ply = moves.length;
  }
  const BANDS = ['Under 1200', '1200 to 1599', '1600 to 1999', '2000 to 2399', '2400 and up'];
  /** your games that reached the position of this line (any move order), newest first */
  const posCache = new Map<string, Set<string>>();
  const k4 = (f: string) => f.split(' ').slice(0, 4).join(' ');
  function gamePositions(g: PlayedGame): Set<string> {
    let s = posCache.get(g.id);
    if (!s) {
      s = new Set();
      const body = g.pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, '');
      if (!g.fen) for (const f of walk(STD, sans(body).slice(0, 40)).fens) s.add(k4(f));
      posCache.set(g.id, s);
    }
    return s;
  }
  const mine = $derived.by(() => {
    if (!opening || !history.games.length) return [];
    const end = k4(walk(STD, sans(opening.san)).fens.at(-1)!);
    return history.games.filter((g) => gamePositions(g).has(end)).slice(0, 5);
  });

  // ---------- the index ----------
  /** the most played openings with a name of their own (the catch-all families named after a first move are left out),
      read down each column: 15 a column, two columns when the personal panels are not there */
  const PER = 15;
  const named = $derived(lib ? lib.families.filter((f) => !BUCKETS.includes(f.name)) : []);
  const recent = $derived(lib ? libMemo.recent.map(entryOf).filter((x): x is Ref => !!x).slice(0, 6) : []);
  const savedList = $derived(lib ? libMemo.saved.map(entryOf).filter((x): x is Ref => !!x).slice(0, 6) : []);
  interface Ref { sec: Sec; id: string; title: string; icon: string }
  function entryOf(k: string): Ref | null {
    const [s, x] = k.split('/') as [Sec, string];
    const v = viewOf(s, x);
    return v ? { sec: s, id: x, title: v.title, icon: SEC_ICON[s] } : null;
  }
  const SEC_ICON: Record<Sec, string> = { openings: icons.secOpenings, traps: icons.secOpenings, endgames: icons.secEndgames, checkmates: icons.secMates, tactics: icons.secTactics, glossary: icons.secGlossary, rules: icons.secRules, games: icons.secGames };
  /** the openings of your games, most played first */
  const yours = $derived.by(() => {
    if (!lib || sec || !history.games.length) return [];
    const m = new Map<string, { e: OpeningEntry; n: number; w: number; d: number; l: number }>();
    for (const g of history.games.slice(0, 60)) {
      if (g.fen) continue;
      const body = g.pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, '');
      const at = lib.openingAt(sans(body).slice(0, 30));
      if (!at) continue;
      const f = lib.byName.get(at.family) ?? at;
      const r = m.get(f.name) ?? { e: f, n: 0, w: 0, d: 0, l: 0 };
      r.n++; if (g.outcome === 'win') r.w++; else if (g.outcome === 'draw') r.d++; else r.l++;
      m.set(f.name, r);
    }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 6);
  });
  const personal = $derived(recent.length + savedList.length + yours.length > 0);
  const top = $derived(named.slice(0, personal ? PER : PER * 2));

  // ---------- search results (from the top bar) ----------
  const q = $derived(libFind.q.trim());
  const found = $derived(lib && q && !sec ? searchLib(lib, q) : []);
  /** opening hits by family, in the order the first of each was found */
  function byFamily(hs: Hit[]): [string, Hit[]][] {
    const m = new Map<string, Hit[]>();
    for (const h of hs) { const k = h.family ?? h.name; const xs = m.get(k); if (xs) xs.push(h); else m.set(k, [h]); }
    return [...m];
  }
  const groupHits = $derived.by(() => {
    const g = new Map<string, Hit[]>();
    for (const h of found) { if (h.sec === 'openings') continue; const k = secName(h.sec); const xs = g.get(k); if (xs) xs.push(h); else g.set(k, [h]); }
    return [...g.entries()];
  });
  /** opening results: by family, the families with the most played hits first, each family's lines most played first;
      lines with under 100 games in the sample stay folded away until asked for */
  const RARE = 100;
  let showRare = $state(false);
  $effect(() => { void q; showRare = false; });
  const opHits = $derived(found.filter((h) => h.sec === 'openings'));
  const famByTitle = $derived(lib ? new Map(lib.families.map((f) => [f.title, f])) : new Map<string, Lib['families'][number]>());
  const opRes = $derived.by(() => {
    const keep = opHits.filter((h) => showRare || h.rank >= RARE);
    const m = new Map<string, Hit[]>();
    for (const h of keep.slice(0, 160)) { const k = h.family ?? h.name; const xs = m.get(k); if (xs) xs.push(h); else m.set(k, [h]); }
    const groups = [...m].map(([fam, hs]) => ({ fam, f: famByTitle.get(fam), own: hs.find((h) => !h.rest), lines: hs.filter((h) => h.rest).sort((a, b) => b.rank - a.rank), top: Math.max(...hs.map((h) => h.rank)) })).sort((a, b) => b.top - a.top);
    // three columns read top to bottom; a family that runs past a column carries on in the next, under its name again
    const rowsN = groups.reduce((a, g) => a + 1 + g.lines.length, 0), per = Math.max(8, Math.ceil(rowsN / 3));
    const cols: { fam: string; f?: Lib['families'][number]; own?: Hit; lines: Hit[]; cont: boolean }[][] = [[]];
    let used = 0;
    for (const g of groups) {
      let lines = g.lines, cont = false;
      do {
        if (used >= per && cols.length < 3) { cols.push([]); used = 0; }
        const room = cols.length < 3 ? Math.max(1, per - used - 1) : lines.length;
        cols.at(-1)!.push({ fam: g.fam, f: g.f, own: cont ? undefined : g.own, lines: lines.slice(0, room), cont });
        used += 1 + Math.min(room, lines.length);
        lines = lines.slice(room);
        cont = true;
      } while (lines.length);
    }
    return { cols, rare: opHits.length - keep.length, n: keep.length };
  });
</script>

{#snippet bar(t: number[])}
  {@const all = t[0] + t[1] + t[2]}
  <div class="wdl tabular"><span>White wins <b>{pct(t[0], all)}%</b></span><span>Draws <b>{pct(t[1], all)}%</b></span><span>Black wins <b>{pct(t[2], all)}%</b></span></div>
  <div class="wdb" role="img" aria-label="White wins {pct(t[0], all)}%, draws {pct(t[1], all)}%, Black wins {pct(t[2], all)}%">
    <span class="w" style="width: {(t[0] / all) * 100}%"></span><span class="d" style="width: {(t[1] / all) * 100}%"></span><span class="b" style="width: {(t[2] / all) * 100}%"></span>
  </div>
{/snippet}

{#snippet node(e: OpeningEntry)}
  {@const ks = lib!.kids(e.name)}
  <div class="trow" class:sel={sec === 'openings' && id === e.slug}>
    {#if ks.length}<button class="tchev" class:open={opened[e.name]} aria-label={(opened[e.name] ? 'Fold ' : 'Open ') + label(e)} onclick={() => (opened = { ...opened, [e.name]: !opened[e.name] })}>{@html icons.chev}</button>{:else}<span class="tchev"></span>{/if}
    <a class="tlab" href={libHref('openings', e.slug)} onclick={(ev) => linkClick(ev, () => go('openings', e.slug))} data-testid="lib-row"><b>{label(e)}</b><small class="tabular">{fmt(lib!.games(e.name))}</small></a>
  </div>
  {#if ks.length && opened[e.name]}<div class="kids">{#each ks as k (k.slug)}{@render node(k)}{/each}</div>{/if}
{/snippet}

<!-- moves in pairs that never break apart: "16. Nc3 Bc5" stays on one line -->
{#snippet moveList(fen: string, moves: string[], numbersFrom = fen)}
  {@const ms = numbered(numbersFrom, moves)}
  {@const pairs = ms.reduce((a: (typeof ms)[], m) => { if (/^\d/.test(m.label) || !a.length) a.push([m]); else a.at(-1)!.push(m); return a; }, [])}
  <div class="moves" bind:this={movesEl} data-testid="lib-moves">
    {#each pairs as p (p[0].ply)}
      <span class="pair">{#each p as m (m.ply)}<button class:on={ply === m.ply} onclick={() => (ply = m.ply)}>{m.label}</button>{/each}</span>
    {/each}
  </div>
{/snippet}

{#snippet linkRow(title: string, what: string, run: () => void, testid = '')}
  <button class="row link" onclick={run} data-testid={testid || undefined}><b>{title}</b><small>{what}</small>{@html icons.chev}</button>
{/snippet}

<div class="lib" data-testid="library">
  <nav class="seg secs" aria-label="Library sections">
    <button class:on={!sec && !q} onclick={() => { libFind.q = ''; go(''); }} data-testid="lib-sec-index">Overview</button>
    {#each SECTIONS as s (s.key)}
      <button class:on={sec === s.key || (s.key === 'openings' && sec === 'traps')} onclick={() => go(s.key)} data-testid="lib-sec-{s.key}">{s.name}</button>
    {/each}
  </nav>

  {#if failed}
    <section class="panel msg"><p>The library did not load. Check the connection and reload the page.</p></section>
  {:else if !lib}
    <div aria-busy="true"></div>
  {:else if !sec}
    {#if q}
      <section class="panel results" data-testid="lib-results">
        <div class="ph"><h2>Results for “{q}”</h2><span class="cnt tabular">{found.length ? fmt(found.length) + (found.length === 1 ? ' result' : ' results') : 'No results'}</span><button class="icon-btn clr" aria-label="Clear the search" onclick={() => (libFind.q = '')} data-testid="lib-clear">{@html icons.close}</button></div>
        <div class="rlist" use:fade>
          {#each groupHits as [g, hs] (g)}
            <h3 class="rg">{g}</h3>
            <div class="rgrid">
              {#each hs.slice(0, 30) as h (h.sec + h.id)}
                <a class="row two" href={libHref(h.sec, h.id)} onclick={(ev) => linkClick(ev, () => go(h.sec, h.id))} data-testid="lib-hit"><span class="rt"><b>{h.name}</b>{#if !['Rule', 'Endgame', 'Checkmate', 'Tactic'].includes(h.sub)}<small>{h.sub}</small>{/if}</span></a>
              {/each}
            </div>
          {/each}
          {#if opRes.n || opRes.rare}
            <h3 class="rg"><span>Openings</span><small class="tabular">Games played</small></h3>
            <div class="rcols">
              {#each opRes.cols as col, ci (ci)}
                <div class="rcol">
                  {#each col as g, gi (g.fam + gi)}
                    <div class="rfam">
                      {#if g.f && !g.cont}<a class="row rfl" href={libHref('openings', famFirst(g.f!).slug)} onclick={(ev) => linkClick(ev, () => go('openings', famFirst(g.f!).slug))} data-testid="lib-hit"><b>{g.fam}</b><small class="tabular">{fmt(g.f.games)}</small></a>
                      {:else}<div class="rfl"><b>{g.fam}</b></div>{/if}
                      {#if g.lines.length}
                        <div class="rkids">
                          {#each g.lines as h (h.id)}<a class="row sub" href={libHref(h.sec, h.id)} onclick={(ev) => linkClick(ev, () => go(h.sec, h.id))} data-testid="lib-hit"><b>{h.rest}</b><small class="tabular">{fmt(h.rank)}</small></a>{/each}
                        </div>
                      {/if}
                    </div>
                  {/each}
                </div>
              {/each}
            </div>
            {#if opRes.rare}<button class="row rare" onclick={() => (showRare = true)} data-testid="lib-rare"><b>{fmt(opRes.rare)} rarely played {opRes.rare === 1 ? 'line' : 'lines'}</b>{@html icons.chev}</button>{/if}
          {/if}
        </div>
      </section>
    {:else}
      <div class="idx">
        <div class="cols" class:solo={!personal}>
          <section class="panel most" aria-label="Most played openings" data-testid="lib-most">
            <div class="ph"><h2>Most played openings</h2><Info label="Where the numbers come from"><p>Rated online games from August to October 2026, blitz and slower: {fmt(lib.totalGames)} games. An opening counts every game that reached one of its lines. Openings named only after a first move (King's Pawn Game, Queen's Pawn Game, Indian Defence...) hold every line without a name of its own, so they are not listed.</p></Info></div>
            <div class="mhead" aria-hidden="true">{#each personal ? [0] : [0, 1] as c (c)}<span class="mh"><span>Opening</span><span class="r">Games</span></span>{/each}</div>
            <ol class="mrows" style="--per: {PER}">
              {#each top as f, i (f.name)}
                <li><a class="mrow" href={libHref('openings', famFirst(f).slug)} onclick={(ev) => linkClick(ev, () => go('openings', famFirst(f).slug))}>
                  <span class="rk tabular">{i + 1}</span>
                  <b>{f.title}</b>
                  <span class="pop" aria-hidden="true"><i style="width: {(f.games / top[0].games) * 100}%"></i></span>
                  <span class="mg tabular">{fmt(f.games)}</span>
                </a></li>
              {/each}
            </ol>
          </section>
          {#if personal}
            <div class="pcol">
              {#if recent.length}
                <section class="panel" aria-label="Recently opened" data-testid="lib-recent">
                  <div class="ph"><h2>Recently opened</h2></div>
                  {#each recent as r (r.sec + r.id)}<a class="prow" href={libHref(r.sec, r.id)} onclick={(ev) => linkClick(ev, () => go(r.sec, r.id))}><span class="pi">{@html r.icon}</span><b>{r.title}</b>{@html icons.chev}</a>{/each}
                </section>
              {/if}
              {#if savedList.length}
                <section class="panel" aria-label="Saved" data-testid="lib-saved">
                  <div class="ph"><h2>Saved</h2></div>
                  {#each savedList as r (r.sec + r.id)}<a class="prow" href={libHref(r.sec, r.id)} onclick={(ev) => linkClick(ev, () => go(r.sec, r.id))}><span class="pi">{@html r.icon}</span><b>{r.title}</b>{@html icons.chev}</a>{/each}
                </section>
              {/if}
              {#if yours.length}
                <section class="panel" aria-label="Openings in your games" data-testid="lib-yours">
                  <div class="ph"><h2>Openings in your games</h2></div>
                  {#each yours as y (y.e.slug)}<a class="prow" href={libHref('openings', y.e.slug)} onclick={(ev) => linkClick(ev, () => go('openings', y.e.slug))}><span class="pi">{@html icons.secOpenings}</span><b>{y.e.title}</b><small class="tabular">{y.n} {y.n === 1 ? 'game' : 'games'} · {y.w} won</small></a>{/each}
                </section>
              {/if}
            </div>
          {/if}
        </div>
      </div>
    {/if}
  {:else}
    <div class="body" class:noboard={!view?.board}>
      <!-- the list -->
      <section class="panel list" aria-label={secName(sec === 'traps' ? 'openings' : sec)} data-testid="lib-list">
        {#if sec === 'openings' || sec === 'traps'}
          <div class="lh"><div class="seg two"><button class:on={sec === 'openings'} onclick={() => go('openings')} data-testid="lib-lines-tab">Lines</button><button class:on={sec === 'traps'} onclick={() => go('traps')} data-testid="lib-traps-tab">Traps</button></div></div>
        {:else if sec === 'glossary'}
          <div class="lh">
            <div class="seg two"><button class:on={gmode === 'terms'} onclick={() => (gmode = 'terms')} data-testid="lib-terms-tab">Chess terms</button><button class:on={gmode === 'review'} onclick={() => (gmode = 'review')} data-testid="lib-review-tab">Game review</button></div>
            {#if letters.length}<div class="letters" aria-label="Jump to a letter">{#each letters as l (l)}<button onclick={() => jump(l)}>{l}</button>{/each}</div>{/if}
          </div>
        {/if}
        <div class="scroll" bind:this={listEl} use:fade>
          {#if sec === 'openings'}
            {#each famGroups as grp (grp.name)}
              <div class="glabel tabular">{grp.name}</div>
              {#each grp.fams as f (f.name)}
                {@const own = famFirst(f)}
                <div class="trow fam" class:sel={id === own.slug && own.name === f.name}>
                  <button class="tchev" class:open={opened['f:' + f.name]} aria-label={(opened['f:' + f.name] ? 'Fold ' : 'Open ') + f.title} onclick={() => (opened = { ...opened, ['f:' + f.name]: !opened['f:' + f.name] })} data-testid="lib-family-chev">{@html icons.chev}</button>
                  <button class="tlab" onclick={() => { opened = { ...opened, ['f:' + f.name]: true }; go('openings', own.slug); }} data-testid="lib-family"><b>{f.title}</b><small class="tabular">{fmt(f.games)}</small></button>
                </div>
                {#if opened['f:' + f.name]}<div class="kids top">{#each famRoots(f) as k (k.slug)}{@render node(k)}{/each}</div>{/if}
              {/each}
            {/each}
          {:else}
            {#each rows as r, i (r.id)}
              {#if r.group && (i === 0 || rows[i - 1].group !== r.group)}<div class="glabel" data-group={r.group}>{r.group}</div>{/if}
              <a class="row" class:sel={id === r.id} class:thumb={!!r.fen} class:two={!!r.sub} href={libHref(sec as Sec, r.id)} onclick={(ev) => linkClick(ev, () => go(sec as Sec, r.id))} data-testid="lib-row">
                {#if r.fen}<MiniBoard fen={r.fen} size={72} area={r.area} />{/if}
                <span class="rt"><b>{r.name}</b>{#if r.sub}<small>{r.sub}</small>{/if}</span>
              </a>
            {/each}
          {/if}
        </div>
      </section>

      {#if view && shown}
        {#if view.board}
          <LibBoard fen={shown.fen} moves={shown.moves} bind:ply bind:result flip={view.flip} shapes={alt ? [] : view.shapes} zone={alt ? [] : view.zone} shapesAt={startOf(view)} chess960={view.chess960} arrows={!alt && view.arrows} solve={view.puzzle} onanalyse={analyseShown} />
        {/if}
        <section class="panel tp" data-testid="lib-entry" data-sec={sec} data-id={id}>
          <div class="ph">
            <h2 data-testid="lib-title">{view.title}{#if view.tag}<span class="tag tabular">{view.tag}</span>{/if}</h2>
            <button class="save" class:on={saved} aria-pressed={saved} onclick={() => libToggleSave(memoKey)} data-testid="lib-save">{@html icons.star}{saved ? 'Saved' : 'Save'}</button>
          </div>
          <!-- one order on every tab: the line that says what is going on, the moves, the text, then the rest -->
          <div class="tb" use:fade>
            {#if opening}
              <div class="blk">
                <h3>Moves{#if alt}<button class="lnk" onclick={mainLine} data-testid="lib-mainline">{@html icons.back}Main line</button>{/if}</h3>
                {@render moveList(STD, shown.moves)}
                {#if transp.length && !alt}<p class="also tabular">Also reached by {transp.slice(0, 2).map((a) => numbered(STD, sans(a)).map((m) => m.label).join(' ')).join(', or ')}.</p>{/if}
              </div>
              {#if nexts.length}
                <div class="blk"><NextMoves rows={nexts} label={(san) => moveNo(ply, san)} onpick={playNext} testid="lib-next-moves" /></div>
              {/if}
              {#if plan}
                {@const base = sans(plan.from.san)}
                <div class="blk" data-testid="lib-plans">
                  <h3>{plan.from.name === opening.name ? 'Plans' : 'Plans in the ' + plan.from.title}</h3>
                  <div class="ideas">
                    {#each plan.ideas as idea, i (i)}
                      {#if idea.line}
                        <button class="idea" class:sel={alt?.i === i} onclick={() => { const ms = [...base, ...sans(idea.line)]; alt = { moves: ms, i }; ply = ms.length; }}>
                          <span>{nb(idea.text)}</span>
                          <span class="ln tabular">{@html icons.play}{numbered(STD, [...base, ...sans(idea.line)]).slice(base.length).map((m) => m.label).join(' ')}</span>
                        </button>
                      {:else}
                        <p class="idea plain">{nb(idea.text)}</p>
                      {/if}
                    {/each}
                  </div>
                </div>
              {/if}
              {#if st}
                {@const all = st.total[0] + st.total[1] + st.total[2]}
                <div class="blk" data-testid="lib-stats">
                  <h3>Results <Info label="Where the results come from"><p>Rated online games from August to October 2026, blitz and slower, that reached this line or a line under it. The band is the average rating of the two players.</p></Info><span class="sum tabular"><b>{fmt(all)}</b> games</span></h3>
                  {@render bar(st.total)}
                  <button class="lnk wide" aria-expanded={bands} onclick={() => (bands = !bands)} data-testid="lib-bands">By rating{@html icons.chev}</button>
                  {#if bands}
                    <table class="bands tabular">
                      <thead><tr><th>Rating</th><th>Games</th><th>White</th><th>Draw</th><th>Black</th></tr></thead>
                      <tbody>
                        {#each st.bands as b, i (i)}
                          {@const n = b[0] + b[1] + b[2]}
                          {#if n}<tr><td>{BANDS[i]}</td><td>{fmt(n)}</td><td>{pct(b[0], n)}%</td><td>{pct(b[1], n)}%</td><td>{pct(b[2], n)}%</td></tr>{/if}
                        {/each}
                      </tbody>
                    </table>
                  {/if}
                </div>
              {/if}
              {#if kids.length}
                <div class="blk" data-testid="lib-kids"><h3>Lines from here</h3>
                  <div class="links">
                    {#each allKids ? kids : kids.slice(0, 8) as k (k.slug)}<a class="row link" href={libHref('openings', k.slug)} onclick={(ev) => linkClick(ev, () => go('openings', k.slug))}><b>{label(k)}</b><small class="tabular">{fmt(lib.games(k.name))}</small>{@html icons.chev}</a>{/each}
                    {#if kids.length > 8 && !allKids}<button class="row link more" onclick={() => (allKids = true)}><b>{kids.length - 8} more</b></button>{/if}
                  </div>
                </div>
              {/if}
              {#if trapsHere.length}
                <div class="blk"><h3>Traps in this line</h3><div class="links">{#each trapsHere as t (t.id)}{@render linkRow(t.name, 'for ' + (lib.trapInfo.get(t.id)?.side === 'white' ? 'White' : 'Black'), () => go('traps', t.id))}{/each}</div></div>
              {/if}
              {#if mine.length}
                <div class="blk" data-testid="lib-mine"><h3>Your games in this line</h3><div class="links">{#each mine as g (g.id)}{@render linkRow('You vs ' + g.oppName, g.outcome === 'win' ? 'Won' : g.outcome === 'loss' ? 'Lost' : 'Drawn', () => openGame(g))}{/each}</div></div>
              {/if}
            {:else if trap}
              {@const ti = lib.trapInfo.get(trap.id)}
              {@const before = lib.next(view.moves.slice(0, trap.at).join(' '))}
              <div class="blk">
                <p class="res">{trap.at % 2 === 0 ? 'White' : 'Black'} goes wrong with {numbered(STD, view.moves)[trap.at].label}.</p>
                <h3>Moves</h3>
                {@render moveList(STD, shown.moves)}
              </div>
              <div class="blk">{#each trap.text as t, i (i)}<p>{nb(t)}</p>{/each}</div>
              {#if before?.length}
                <div class="blk"><NextMoves rows={before} label={(san) => moveNo(trap.at, san)} onpick={(m) => { if (m[0] === view.moves[trap.at]) ply = trap.at + 1; }} testid="lib-trap-moves" title="How often it happens" mark={view.moves[trap.at]} limit={4} /></div>
              {/if}
              {#if ti?.opening}<div class="blk"><div class="links">{@render linkRow(ti.opening.title, 'Opening', () => go('openings', ti.opening!.slug))}</div></div>{/if}
            {:else if endgame}
              <div class="blk">
                <p class="res" data-testid="lib-result">{endgame.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move {endgame.claim === 'win' ? 'wins' : endgame.claim === 'draw' ? 'draws' : 'loses'}.</p>
                {#if view.moves.length}<h3>Moves</h3>{@render moveList(view.fen, view.moves)}{/if}
              </div>
              <div class="blk">{#each endgame.text as t, i (i)}<p>{nb(t)}</p>{/each}</div>
            {:else if mate}
              <div class="blk">
                <p class="res">{mateLine(mate.fen)}.</p>
                <h3>Moves</h3>{@render moveList(view.fen, view.moves)}
              </div>
              <div class="blk">{#each mate.text as t, i (i)}<p>{nb(t)}</p>{/each}</div>
            {:else if theme}
              {#if theme.example}
                <div class="blk" data-testid="lib-puzzle">
                  <div class="pz">
                    <p class="res">{result === 'solved' ? 'Solved.' : result === 'wrong' ? 'Not that one. Try again.' : (view.flip ? 'Black' : 'White') + ' to move. Solve it on the board.'}</p>
                    {#if result !== 'solved'}<button class="btn small" onclick={() => { result = 'solved'; ply = view.moves.length; }} data-testid="lib-answer">{@html icons.eye}Show the answer</button>{/if}
                  </div>
                  {#if result === 'solved'}<h3>Moves</h3>{@render moveList(view.fen, view.moves)}{/if}
                </div>
              {/if}
              <div class="blk">{#each theme.text as t, i (i)}<p>{nb(t)}</p>{/each}</div>
            {:else if term}
              {#if term.line && view.moves.length}<div class="blk"><h3>Moves</h3>{@render moveList(view.fen, view.moves)}</div>{/if}
              <div class="blk">{#each term.text as t, i (i)}<p>{nb(t)}</p>{/each}</div>
              {#if term.see && term.see.includes('/')}
                {@const [s2, x2] = term.see.split('/')}
                <div class="blk"><div class="links">{@render linkRow(viewOf(s2 as Sec, x2)?.title ?? '', secName(s2 as Sec), () => go(s2 as Sec, x2), 'lib-see')}</div></div>
              {:else if term.see}
                <div class="blk"><div class="links">{@render linkRow(secName(term.see as Sec), 'Section', () => go(term.see as Sec), 'lib-see')}</div></div>
              {/if}
            {:else if rule}
              {#if view.moves.length}<div class="blk"><h3>Moves</h3>{@render moveList(view.fen, view.moves)}</div>{/if}
              <div class="blk">{#each rule.text as t, i (i)}<p>{nb(t)}</p>{/each}</div>
            {:else if famous}
              <div class="blk facts">
                {#if famous.name}<p><b>{famous.white}</b> (White) vs <b>{famous.black}</b> (Black)</p>{/if}
                <p class="tabular">{famous.site}, {famous.year} · {winner(famous)}, {famous.result.replace('1/2-1/2', '½-½')}</p>
              </div>
              <div class="blk"><h3>Moves</h3>{@render moveList(STD, view.moves)}</div>
              <div class="blk">{#each famous.text as t, i (i)}<p>{nb(t)}</p>{/each}</div>
              {#if famous.notes.length}
                <div class="blk" data-testid="lib-notes"><h3>Notes</h3>
                  <div class="notes">
                    {#each famous.notes as n, i (i)}
                      {@const at = noteIndex(view.moves, n.at) + 1}
                      <button class="note" class:sel={ply === at} onclick={() => (ply = at)}><b class="tabular">{moveNo(at - 1, view.moves[at - 1])}</b><span>{nb(n.text)}</span></button>
                    {/each}
                  </div>
                </div>
              {/if}
              {@const go2 = lib.openingAt(sans(famous.moves))}
              {#if go2}<div class="blk"><div class="links">{@render linkRow(go2.title, 'Opening', () => go('openings', go2.slug))}</div></div>{/if}
            {/if}
          </div>
          {#if famous || theme || mate?.theme || opening || trap || endgame}
            <div class="acts" role="toolbar" aria-label="Actions">
              {#if famous}
                <button class="pri" onclick={reviewGame} data-testid="lib-review">{@html icons.review}Review the game</button>
              {:else if theme}
                <button class="pri" onclick={() => route.puzzles('theme/' + theme.key)} data-testid="lib-puzzles">{@html icons.puzzle}Solve {counts[theme.key] ? fmt(counts[theme.key]) + ' ' : ''}puzzles</button>
              {:else if mate?.theme}
                <button class="pri" onclick={() => route.puzzles('theme/' + mate.theme)} data-testid="lib-puzzles">{@html icons.puzzle}Solve {counts[mate.theme] ? fmt(counts[mate.theme]) + ' ' : ''}puzzles</button>
              {:else if opening}
                {@const side = ownerOf(STD, view.moves)}
                <button class="pri" onclick={() => practise(walk(STD, view.moves).fens.at(-1)!, side)} data-testid="lib-practise">{@html icons.play}Practise as {side === 'white' ? 'White' : 'Black'}</button>
              {:else if trap}
                {@const side = trap.at % 2 === 0 ? 'black' : 'white'}
                <button class="pri" onclick={() => practise(walk(STD, view.moves.slice(0, trap.at + 1)).fens.at(-1)!, side)} data-testid="lib-practise">{@html icons.play}Practise as {side === 'white' ? 'White' : 'Black'}</button>
              {:else if endgame}
                {#if endgame.lesson}<button class="pri" onclick={() => route.learn('lesson/' + endgame.lesson)} data-testid="lib-lesson">{@html icons.learn}Lesson</button>{/if}
                <button class:pri={!endgame.lesson} onclick={() => { play.practiseMax(endgame.fen, endgame.fen.split(' ')[1] === 'w' ? 'white' : 'black'); route.go('play'); }} data-testid="lib-practise">{@html icons.play}Play it out</button>
              {/if}
            </div>
          {/if}
        </section>
      {/if}
    </div>
  {/if}
</div>

<style>
  .lib {
    height: 100%; overflow: hidden; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 16px;
    padding: 22px max(24px, calc((100% - 1600px) / 2)) 24px;
    /* the list, the board (from the height, and from the width once the list and a text column of 320 are taken off;
       whole multiples of 8, at most 800), and the text panel */
    --lw: clamp(256px, 18vw, 330px);
    --lg: 16px;
    --lb: min(calc(100vh - var(--top) - 22px - 40px - 16px - 24px - 48px - 3px), calc(min(100vw - var(--sb) - 48px, 1600px) - var(--lw) - 2 * var(--lg) - 320px - 2px), 800px);
  }
  @supports (width: round(down, 10px, 8px)) { .lib { --lb: round(down, min(calc(100vh - var(--top) - 22px - 40px - 16px - 24px - 48px - 3px), calc(min(100vw - var(--sb) - 48px, 1600px) - var(--lw) - 2 * var(--lg) - 320px - 2px), 800px), 8px); } }
  .secs { justify-self: start; }
  .secs button { flex: none; padding: 0 16px; }
  /* selected, everywhere in the Library: the solid gold of the primary buttons, dark text, no line round it */
  .lib :global(.seg button.on) { background: var(--acc); color: var(--accOn); }
  .msg { padding: 20px; font-size: 14.5px; }
  .icon-btn { appearance: none; border: 0; background: none; color: var(--t1); width: 32px; height: 32px; display: grid; place-items: center; border-radius: 6px; cursor: pointer; flex: none; }
  .icon-btn:hover { background: var(--c2); }
  .icon-btn :global(svg) { width: 18px; height: 18px; }
  .save { appearance: none; border: 0; background: none; color: var(--t1); margin-left: auto; flex: none; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px; border-radius: 6px; cursor: pointer; font: 600 13.5px/1 var(--font); }
  .save:hover { background: var(--c2); }
  .save :global(svg) { width: 16px; height: 16px; }
  .save.on :global(svg) { fill: var(--acc); color: var(--acc); }

  /* a list that runs on below its panel fades out at the bottom */
  :global(.lib-more) { mask-image: linear-gradient(to bottom, #000 calc(100% - 36px), transparent); }

  /* index: the most played list fills the page */
  .idx { min-height: 0; height: 100%; }
  .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 400px); gap: 20px; align-items: stretch; height: 100%; min-height: 0; }
  .cols.solo { grid-template-columns: minmax(0, 1fr); }
  .most { overflow: hidden; display: flex; flex-direction: column; min-height: 0; }
  .mhead { display: grid; grid-template-columns: minmax(0, 1fr); border-bottom: 1px solid var(--hl); flex: none; }
  .solo .mhead { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mh { display: grid; grid-template-columns: 26px minmax(0, 1fr) 84px; gap: 14px; padding: 9px 18px; font-size: 13px; font-weight: 650; }
  .mh span:first-child { grid-column: 2; }
  .mh + .mh { border-left: 1px solid var(--hl); }
  .r { text-align: right; }
  /* read down each column, then the next */
  .mrows { list-style: none; margin: 0; padding: 0; flex: 1; min-height: 0; display: grid; grid-auto-flow: column; grid-template-rows: repeat(var(--per), minmax(40px, 1fr)); grid-template-columns: minmax(0, 1fr); }
  .solo .mrows { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mrows li { display: grid; border-top: 1px solid var(--hl); }
  .mrows li:nth-child(15n + 1) { border-top: 0; }
  .solo .mrows li:nth-child(n + 16) { border-left: 1px solid var(--hl); }
  .mrow { appearance: none; border: 0; background: transparent; color: var(--t1); display: grid; grid-template-columns: 26px minmax(0, 1fr) minmax(60px, 30%) 84px; align-items: center; gap: 14px; padding: 0 18px; cursor: pointer; text-align: left; }
  .mrow:hover { background: var(--hov); }
  .rk { font-weight: 650; font-size: 14px; }
  .mrow b { font-size: 15px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pop { height: 8px; border-radius: 4px; background: var(--c2); overflow: hidden; }
  .pop i { display: block; height: 100%; border-radius: 4px; background: var(--acc); }
  .mg { font-size: 14px; font-weight: 600; text-align: right; }
  .pcol { display: grid; gap: 20px; align-content: start; min-height: 0; overflow-y: auto; }
  .pcol .panel { overflow: hidden; }
  .prow { appearance: none; border: 0; border-top: 1px solid var(--hl); width: 100%; background: transparent; color: var(--t1); display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 16px; cursor: pointer; text-align: left; }
  .prow:first-of-type { border-top: 0; }
  .prow:hover { background: var(--hov); }
  .prow b { flex: 1; min-width: 0; font-size: 14.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .prow small { font-size: 13.5px; font-weight: 550; flex: none; }
  .pi { color: var(--acc); display: grid; place-items: center; }
  .pi :global(svg) { width: 18px; height: 18px; }
  .prow > :global(svg) { width: 16px; height: 16px; flex: none; }

  /* search results: the full width, three columns read top to bottom */
  .results { min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
  .results .ph h2 { font-size: 17px; }
  .cnt { font-size: 15px; font-weight: 600; }
  .clr { margin-left: auto; }
  .rlist { overflow-y: auto; padding: 4px 12px 14px; min-height: 0; }
  .rg { font-size: 15.5px; font-weight: 700; padding: 16px 10px 8px; display: flex; align-items: baseline; gap: 12px; }
  .rg small { font-size: 13px; font-weight: 650; margin-left: auto; }
  .rgrid { columns: 3; column-gap: 24px; }
  .rgrid .row { break-inside: avoid; }
  .rcols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; align-items: start; }
  .rfam { padding-bottom: 8px; }
  .rfl { font-size: 14.5px; font-weight: 700; padding: 8px 10px; min-height: 38px; display: flex; align-items: center; }
  .rfl b { font-weight: 700; }
  .rkids { margin-left: 18px; padding-left: 8px; border-left: 1px solid var(--hl2); }
  .row.sub b { font-weight: 550; }
  .row.rare { margin-top: 8px; max-width: 420px; }
  .row.rare b { font-weight: 650; }

  /* the section page */
  .body { display: grid; grid-template-columns: var(--lw) calc(var(--lb) + 2px) minmax(0, 1fr); gap: var(--lg); min-height: 0; align-items: start; }
  .body.noboard { grid-template-columns: var(--lw) minmax(0, 760px); }
  .list { display: flex; flex-direction: column; min-height: 0; max-height: 100%; overflow: hidden; }
  .lh { display: grid; gap: 10px; padding: 12px; border-bottom: 1px solid var(--hl); flex: none; }
  .lh .seg button { padding: 0 6px; }
  /* the letters: plain, in even columns, never wrapping into a ragged row */
  .letters { display: grid; grid-template-columns: repeat(13, minmax(0, 1fr)); gap: 2px; }
  .letters button { appearance: none; border: 0; background: transparent; color: var(--t1); font: 650 13.5px/1 var(--font); height: 26px; border-radius: 5px; cursor: pointer; padding: 0; }
  .letters button:hover { background: var(--c2); }
  /* the same inset on every side (the scrollbar's gutter is the right one), so a selected row sits evenly in the panel */
  .scroll { overflow-y: auto; padding: 8px 0 8px 8px; scrollbar-gutter: stable; flex: 1; min-height: 0; overscroll-behavior: contain; }
  .scroll::-webkit-scrollbar { width: 8px; }
  .glabel { font-size: 14.5px; font-weight: 700; padding: 6px 10px 6px; color: var(--t1); }
  /* the panel's corner radius less the 8 px inset, so a selected row follows the panel's corner */
  a.row, a.prow, a.mrow, a.tlab { text-decoration: none; }
  .row { appearance: none; border: 0; width: 100%; background: transparent; color: var(--t1); display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 6px 10px; border-radius: calc(var(--r) - 8px); cursor: pointer; text-align: left; font-size: 14px; }
  .row:hover { background: var(--c2); }
  .row.sel, .row.sel:hover { background: var(--acc); color: var(--accOn); }
  .row b { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row small { flex: none; font-size: 13px; font-weight: 550; }
  .row :global(svg) { width: 16px; height: 16px; flex: none; }
  .rt { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .rt b { white-space: normal; }
  .rt small { font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .row.two { min-height: 50px; }
  .row.thumb { gap: 14px; padding: 6px 8px; }

  /* the opening tree: a line down the left of each level, a chevron on every line that has lines under it */
  .trow { display: flex; align-items: center; border-radius: 6px; min-height: 34px; }
  .trow:hover { background: var(--c2); }
  .trow.sel, .trow.sel:hover { background: var(--acc); color: var(--accOn); }
  .trow.sel .tchev, .trow.sel .tlab { color: var(--accOn); }
  .trow.fam { min-height: 38px; }
  .tchev { appearance: none; border: 0; background: none; color: var(--t1); width: 26px; height: 30px; flex: none; display: grid; place-items: center; cursor: pointer; padding: 0; border-radius: 5px; }
  .tchev :global(svg) { width: 15px; height: 15px; transition: transform 120ms ease; }
  .tchev.open :global(svg) { transform: rotate(90deg); }
  .tlab { appearance: none; border: 0; background: none; color: var(--t1); flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 6px 10px 6px 2px; cursor: pointer; text-align: left; font-size: 14px; }
  /* a long name wraps rather than being cut */
  .tlab b { flex: 1; min-width: 0; font-weight: 550; line-height: 1.3; }
  .fam .tlab b { font-weight: 650; }
  .tlab small { flex: none; font-size: 12.5px; font-weight: 550; align-self: center; }
  /* each level steps in a little, so deep lines keep room for their names */
  .kids { margin-left: 10px; padding-left: 2px; border-left: 1px solid var(--hl2); }

  .tp { display: flex; flex-direction: column; min-height: 0; max-height: 100%; overflow: hidden; }
  .noboard .tp { align-self: start; }
  .tp .ph { height: auto; min-height: 52px; padding-top: 10px; padding-bottom: 10px; align-items: flex-start; }
  .tp .ph h2 { font-size: 18px; line-height: 1.3; padding-top: 3px; }
  /* the opening code runs on with the name, so a long name wraps with it */
  .tag { background: none; padding: 0 0 0 10px; font-size: 14px; font-weight: 650; color: var(--acc); white-space: nowrap; }
  /* never sideways: long text wraps, and the panel guards against anything wider */
  .tb { min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; }
  .tb > * + * { border-top: 1px solid var(--hl); }
  .blk { padding: 14px 16px; display: grid; gap: 10px; }
  .blk h3 { font-size: 16px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
  .blk p { font-size: 14.5px; line-height: 1.5; max-width: 70ch; }
  .also { font-size: 14px; }
  .res { font-weight: 650; }
  .pz { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .pz .res { flex: 1; min-width: 180px; }
  .lnk { appearance: none; border: 0; background: none; color: var(--t1); font: 600 13.5px/1 var(--font); margin-left: auto; display: inline-flex; align-items: center; gap: 4px; padding: 6px 8px; border-radius: 6px; cursor: pointer; }
  .lnk:hover { background: var(--c2); }
  .lnk :global(svg) { width: 15px; height: 15px; }
  .lnk.wide { margin: 0 -8px; justify-content: space-between; padding: 8px; font-size: 14px; }
  .lnk.wide :global(svg) { transition: transform 120ms ease; }
  .lnk.wide[aria-expanded='true'] :global(svg) { transform: rotate(90deg); }
  .moves { display: flex; flex-wrap: wrap; gap: 2px 4px; margin: 0 -7px; }
  .pair { display: inline-flex; white-space: nowrap; }
  .moves button { appearance: none; border: 0; background: transparent; color: var(--t1); font: 600 14px/1 var(--font); font-variant-numeric: tabular-nums; padding: 7px 7px; border-radius: 5px; cursor: pointer; scroll-margin: 44px 0 8px; }
  .moves button:hover { background: var(--c2); }
  .moves button.on, .moves button.on:hover { background: var(--acc); color: var(--accOn); }
  /* plans: rows of the panel, edge to edge, not boxes inside it */
  .ideas { display: grid; margin: 0 -16px; }
  .idea { appearance: none; border: 0; background: transparent; color: var(--t1); text-align: left; font: 500 14.5px/1.5 var(--font); padding: 10px 16px; cursor: pointer; display: grid; gap: 6px; }
  .idea:hover { background: var(--c2); }
  .idea.sel, .idea.sel:hover { background: var(--acc); color: var(--accOn); }
  .idea .ln { display: inline-flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 650; }
  .idea .ln :global(svg) { width: 14px; height: 14px; color: var(--acc); flex: none; }
  .idea.sel .ln :global(svg) { color: var(--accOn); }
  .idea.plain { cursor: default; }
  .idea.plain:hover { background: transparent; }
  .sum { font-size: 14px; font-weight: 550; margin-left: auto; }
  .sum b { font-weight: 700; }
  /* results: the three numbers with their names, a thin bar under them */
  .wdl { display: flex; justify-content: space-between; gap: 8px; font-size: 14px; font-weight: 550; color: var(--t1); }
  .wdl b { font-weight: 700; }
  .wdb { display: flex; height: 8px; border-radius: 4px; overflow: hidden; }
  .wdb span { display: block; }
  .wdb .w { background: #ece4d6; }
  .wdb .d { background: #9a8f80; }
  .wdb .b { background: #3a342e; }
  .bands { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  .bands th { text-align: right; font-weight: 650; padding: 4px 0 6px; }
  .bands td { text-align: right; padding: 5px 0; border-top: 1px solid var(--hl); font-weight: 550; }
  .bands th:first-child, .bands td:first-child { text-align: left; }
  .links { display: grid; margin: 0 -10px; }
  .row.link { width: 100%; }
  /* a link's name wraps; it is never cut */
  .row.link b { white-space: normal; }
  .row.more b { font-weight: 650; }
  .facts p b { font-weight: 650; }
  .notes { display: grid; margin: 0 -16px; }
  .note { appearance: none; border: 0; background: transparent; color: var(--t1); text-align: left; display: grid; grid-template-columns: 86px minmax(0, 1fr); gap: 10px; padding: 9px 16px; cursor: pointer; font: 500 14.5px/1.45 var(--font); }
  .note:hover { background: var(--c2); }
  .note.sel, .note.sel:hover { background: var(--acc); color: var(--accOn); }
  .note b { font-weight: 650; white-space: nowrap; }
  /* the entry's own actions: cells of the panel itself, like the step buttons under the board */
  .acts { display: flex; border-top: 1px solid var(--hl); flex: none; min-height: 48px; }
  .acts button { appearance: none; border: 0; border-left: 1px solid var(--hl); background: transparent; color: var(--t1); flex: 1 1 0; min-width: 0; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 0 12px; cursor: pointer; font: 600 14px/1.2 var(--font); white-space: nowrap; }
  .acts button:first-child { border-left: 0; }
  .acts button:hover { background: var(--c2); }
  .acts button.pri { background: var(--acc); color: var(--accOn); }
  .acts button.pri:hover { background: var(--accH); }
  .acts :global(svg) { width: 17px; height: 17px; flex: none; }
  .acts button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
</style>
