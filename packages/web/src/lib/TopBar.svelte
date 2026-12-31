<script lang="ts">
  import { B } from './base';
  import { icons } from './icons';
  import { loadPack } from './learn/progress.svelte';
  import { LADDER } from './learn/drills';
  import { ALL_OPPONENTS, isEngine, bandText } from './engines';
  import { history } from './history.svelte';
  import { settings } from './settings.svelte';
  import Avatar from './Avatar.svelte';
  import { route, type Mode } from './route.svelte';
  import { THEME_GROUPS } from './puzzles/themes';
  import { themeCounts } from './puzzles/data';
  import type { Action } from './types';
  import { loadLibrary, searchLib, libPath, type Lib } from './library/lib';
  import { libFind } from './library/state.svelte';

  let { crumbs, onnav, onpick, onaction, onopen }: {
    crumbs: string[];
    onnav: (m: Mode) => void;
    onpick: (id: string) => void;
    onaction: (a: Action) => void;
    onopen: (pgn: string, you: 'white' | 'black') => void;
  } = $props();

  interface Hit { key: string; label: string; sub: string; group: string; run: () => void; av?: { name: string; id?: string; band?: number; kind: 'bot' | 'engine' }; icon?: string }
  const PAGE_ICON: Record<Mode, string> = { home: icons.home, play: icons.play, online: icons.link, puzzles: icons.puzzle, sandbox: icons.dice, learn: icons.learn, today: icons.calendar, progress: icons.progress, bots: icons.bots, review: icons.review, analysis: icons.analysis, settings: icons.settings, credits: icons.credits, notfound: icons.info };
  const MODE_ICON: Record<string, string> = { rated: icons.puzzle, daily: icons.calendar, storm: icons.storm, survival: icons.survival, streak: icons.streak, blind: icons.blind, themes: icons.themes, custom: icons.sets, woodpecker: icons.cycle, mine: icons.review, history: icons.clock };
  const SEC_ICON: Record<string, string> = { openings: icons.secOpenings, traps: icons.secOpenings, endgames: icons.secEndgames, checkmates: icons.secMates, tactics: icons.secTactics, glossary: icons.secGlossary, rules: icons.secRules, games: icons.secGames };
  const ACTION_ICON: Record<string, string> = { import: icons.import, paste: icons.paste, chess960: icons.analysis, looks: icons.settings };
  let counts = $state<Record<string, number>>({});
  let asked = false;
  $effect(() => { if (open && !asked) { asked = true; themeCounts().then((c) => (counts = c), () => {}); } });

  let q = $state('');
  let open = $state(false);
  let sel = $state(0);
  let input = $state<HTMLInputElement>();
  /** the list shuts a moment after the box loses focus (so a click on a result lands first); focusing again cancels it */
  let shutT: ReturnType<typeof setTimeout> | undefined;

  const pages: [Mode, string, string][] = [
    ['home', 'Home', ''], ['play', 'Play', ''], ['online', 'Play online', 'Play a friend, quick pair'], ['puzzles', 'Puzzles', ''], ['sandbox', 'Sandbox', 'Chess with other rules'], ['learn', 'Learn', 'Lessons, endgames, visualisation'], ['today', 'Today', 'The daily session'], ['progress', 'Progress', 'XP, streak, mastery map'], ['bots', 'Bots', ''], ['review', 'Review', ''],
    ['analysis', 'Analysis', ''], ['settings', 'Settings', ''], ['credits', 'Credits', ''],
  ];
  const actions: [Action, string, string][] = [
    ['import', 'Review a game', 'Chess.com, Lichess, PGN, FEN or picture'],
    ['paste', 'Paste PGN or FEN', 'Opens in Analysis'],
    ['chess960', 'New Chess960 position', 'Analysis'],
    ['looks', 'Board and pieces', 'Settings'],
  ];
  const puzzleModes: [string, string, string][] = [
    ['rated', 'Rated puzzles', 'Your rating'], ['daily', 'Daily puzzle', 'One a day'], ['storm', 'Puzzle Storm', '3 or 5 minutes'], ['survival', 'Survival', 'Three lives'],
    ['streak', 'Streak', 'One miss ends it'], ['blind', 'Blind tactics', 'From the moves'], ['themes', 'Puzzle themes', 'All 70'], ['custom', 'Custom sets', 'Theme and rating'],
    ['woodpecker', 'Woodpecker', 'Cycles'], ['mine', 'Puzzles from your games', 'Your missed wins'], ['history', 'Puzzle history', 'What you solved'],
    ...THEME_GROUPS.filter((g) => g.name !== 'Source').flatMap((g) => g.themes.map((th): [string, string, string] => ['theme/' + th.key, th.name, ''])),
  ];
  /** lessons, endgames and drills, once the Learn pack is in (it loads the first time search opens) */
  let lessons = $state<[string, string, string][]>([]);
  function loadLessons() {
    if (lessons.length) return;
    void loadPack().then((p) => {
      lessons = [
        ...p.units.flatMap((u) => u.lessons.map((l): [string, string, string] => ['lesson/' + l.id, l.title, 'Unit ' + u.n + ' · ' + u.title])),
        ...p.endgames.map((l): [string, string, string] => ['lesson/' + l.id, l.title, 'Endgame school']),
        ...LADDER.map((d): [string, string, string] => ['drill/' + d.id, d.name, 'Visualisation drill']),
      ];
    }).catch(() => {});
  }
  /** the Library (openings, endgames, rules...), loaded the first time search opens */
  let lib = $state.raw<Lib | null>(null);
  function loadLib() { if (!lib) void loadLibrary().then((l) => (lib = l)).catch(() => {}); }
  /** the Sandbox's variants, loaded the same way */
  let variants = $state.raw<[string, string, string, string][]>([]);
  function loadVariants() { if (!variants.length) void import('./sandbox/variants').then((m) => (variants = [...m.LISTED.map((v): [string, string, string, string] => [v.id, v.name, v.line, v.group]), ['mix', 'Mix your own variant', m.MIX.line, 'custom'], ['pieces/new', 'Piece maker', 'Decide how a piece moves', 'custom fairy']])).catch(() => {}); }
  const subOf = (k: string, sub: string) => (k.startsWith('theme/') ? (counts[k.slice(6)] ? counts[k.slice(6)].toLocaleString('en-GB') + ' puzzles' : '') : sub);
  const fmt = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  const hits = $derived.by((): Hit[] => {
    const t = q.trim().toLowerCase();
    if (!t) {
      // nothing typed yet (Ctrl K or a click): what the sidebar does not hold (puzzle modes, actions, your last games)
      const out: Hit[] = puzzleModes.filter(([k]) => ['daily', 'rated', 'storm', 'themes'].includes(k)).map(([k, label, sub]) => ({ key: 'z' + k, label, sub, group: 'Puzzles', run: () => route.puzzles(k), icon: MODE_ICON[k] }));
      for (const [m, label, sub] of pages.filter(([m]) => m === 'today' || m === 'learn' || m === 'progress')) out.push({ key: 'p' + m, label, sub, group: 'Pages', run: () => onnav(m), icon: PAGE_ICON[m] });
      out.push({ key: 'plibrary', label: 'Library', sub: 'Openings, endgames, rules', group: 'Pages', run: () => route.learn('library'), icon: icons.library });
      for (const [a, label, sub] of actions.slice(0, 2)) out.push({ key: 'a' + a, label, sub, group: 'Actions', run: () => onaction(a), icon: ACTION_ICON[a] });
      for (const g of history.games.slice(0, 3)) out.push({ key: 'g' + g.id, label: 'You vs ' + g.oppName, sub: (g.outcome === 'win' ? 'Won' : g.outcome === 'loss' ? 'Lost' : 'Draw') + ' · ' + fmt(g.at), group: 'Your games', run: () => onopen(g.pgn, g.you), icon: icons.play });
      return out;
    }
    const has = (s: string) => s.toLowerCase().includes(t);
    const out: Hit[] = [];
    for (const p of ALL_OPPONENTS) {
      if (has(p.name) || (!isEngine(p) && String(p.band).startsWith(t)) || (isEngine(p) && (has('engine') || has('stockfish') || has('computer')))) {
        out.push({ key: 'o' + p.id, label: p.name, sub: isEngine(p) ? 'Engine, levels 1 to Max' : 'Bot, rated ' + bandText(p), group: 'Bots', run: () => onpick(p.id), av: { name: p.name, id: p.id, band: p.band, kind: isEngine(p) ? 'engine' : 'bot' } });
      }
    }
    for (const [m, label, sub] of pages) if (has(label)) out.push({ key: 'p' + m, label, sub, group: 'Pages', run: () => onnav(m), icon: PAGE_ICON[m] });
    // lessons before puzzle themes: a learner who types "mate" wants the mate lessons first
    // drills are not lessons: the sprint keeps its clock, the other drills the eye of Visualisation
    for (const [id, label, sub] of lessons) if (has(label) && !id.startsWith('drill/')) out.push({ key: 'l' + id, label, sub, group: 'Lessons', run: () => route.learn(id), icon: icons.learn });
    for (const [id, label, sub] of lessons) if (has(label) && id.startsWith('drill/')) out.push({ key: 'l' + id, label, sub, group: 'Drills', run: () => route.learn(id), icon: id === 'drill/mate' ? icons.clock : icons.eye });
    for (const [id, label, sub, group] of variants) if (has(label) || (t.length > 3 && ('variants'.startsWith(t) || group.toLowerCase().startsWith(t)))) out.push({ key: 'v' + id, label, sub, group: 'Sandbox', run: () => route.sandbox(id), icon: icons.dice });
    if (has('library')) out.push({ key: 'plibrary', label: 'Library', sub: 'Openings, endgames, rules', group: 'Pages', run: () => route.learn('library'), icon: icons.library });
    if (has('mistake deck') || has('deck') || has('mistakes')) out.push({ key: 'ldeck', label: 'Mistake Deck', sub: 'Your mistakes, to solve again', group: 'Pages', run: () => route.learn('deck'), icon: icons.deck });
    const themeHits = puzzleModes.filter(([k, label]) => k.startsWith('theme/') && has(label));
    for (const [k, label, sub] of puzzleModes) if (!k.startsWith('theme/') && has(label)) out.push({ key: 'z' + k, label, sub: subOf(k, sub), group: 'Puzzles', run: () => route.puzzles(k), icon: MODE_ICON[k] ?? icons.puzzle });
    for (const [k, label, sub] of themeHits.slice(0, 5)) out.push({ key: 'z' + k, label, sub: subOf(k, sub), group: 'Puzzle themes', run: () => route.puzzles(k), icon: icons.themes });
    if (themeHits.length > 5) out.push({ key: 'zmore', label: themeHits.length - 5 + ' more puzzle themes', sub: 'All themes', group: 'Puzzle themes', run: () => route.puzzles('themes'), icon: icons.themes });
    // the Library, after the puzzles ("storm" means Puzzle Storm before the Pawn Storm Variation): openings by how
    // often they are played, then the rest
    if (lib) {
      // an endgame the endgame school teaches is found as its lesson and as its Library page (the lesson is above, under Lessons)
      const lh = searchLib(lib, t);
      const ops = lh.filter((h) => h.sec === 'openings');
      for (const h of ops.slice(0, 5)) out.push({ key: 'yo' + h.id, label: h.name, sub: h.sub, group: 'Openings', run: () => route.learn(libPath('openings', h.id)), icon: SEC_ICON.openings });
      const rest = lh.filter((x) => x.sec !== 'openings');
      for (const h of rest.slice(0, 6)) out.push({ key: 'y' + h.sec + h.id, label: h.name, sub: h.sub, group: 'Library', run: () => route.learn(libPath(h.sec, h.id)), icon: SEC_ICON[h.sec] });
      if (ops.length > 5 || rest.length > 6) out.push({ key: 'ymore', label: 'See all ' + lh.length.toLocaleString('en-GB') + ' in the library', sub: '', group: 'Library', run: () => { libFind.q = q.trim(); route.learn('library'); }, icon: icons.search });
    }
    for (const [a, label, sub] of actions) if (has(label)) out.push({ key: 'a' + a, label, sub, group: 'Actions', run: () => onaction(a), icon: ACTION_ICON[a] });
    for (const g of history.games) {
      if (has(g.oppName)) out.push({ key: 'g' + g.id, label: 'You vs ' + g.oppName, sub: (g.outcome === 'win' ? 'Won' : g.outcome === 'loss' ? 'Lost' : 'Draw') + ' · ' + fmt(g.at), group: 'Your games', run: () => onopen(g.pgn, g.you), icon: icons.play });
    }
    return out.slice(0, 40);
  });

  $effect(() => { q; sel = 0; });
  /** the Library's results page shows its words here, so the box says what was searched for (and clears with it) */
  $effect(() => { const lq = libFind.q; if (!open) q = lq; });

  function choose(h: Hit | undefined) {
    if (!h) return;
    h.run();
    q = '';
    open = false;
    input?.blur();
  }

  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { sel = Math.min(hits.length - 1, sel + 1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); e.preventDefault(); }
    else if (e.key === 'Enter') { choose(hits[sel]); e.preventDefault(); }
    else if (e.key === 'Escape') { q = ''; open = false; input?.blur(); e.preventDefault(); e.stopPropagation(); }
  }


  function global(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); clearTimeout(shutT); input?.focus(); input?.select(); open = true; loadLessons(); loadLib(); }
  }
</script>

<svelte:window onkeydown={global} />

{#if open && hits.length}<div class="dim" aria-hidden="true"></div>{/if}
<header class="top">
  <div class="in">
  <h1 data-testid="page-title">{crumbs.at(-1) ?? ''}</h1>
  <div class="search" class:open={open && hits.length > 0}>
    {@html icons.search}
    <input
      bind:this={input}
      bind:value={q}
      placeholder="Search openings, puzzles, bots, games"
      spellcheck="false"
      autocomplete="off"
      aria-label="Search"
      data-testid="search"
      onfocus={() => { clearTimeout(shutT); open = true; loadLessons(); loadLib(); loadVariants(); }}
      onblur={() => { clearTimeout(shutT); shutT = setTimeout(() => (open = false), 120); }}
      onkeydown={key}
    />
    {#if !q}<kbd>Ctrl K</kbd>{/if}
    {#if open && hits.length}
      <ul class="results" role="listbox" data-testid="search-results">
        {#each hits as h, i (h.key)}
          {#if i === 0 || hits[i - 1].group !== h.group}<li class="glabel">{h.group}</li>{/if}
          <li>
            <button class="hit" class:sel={i === sel} role="option" aria-selected={i === sel} onmousedown={(e) => { e.preventDefault(); choose(h); }} onmouseenter={() => (sel = i)}>
              {#if h.av}<Avatar name={h.av.name} id={h.av.id} band={h.av.band} kind={h.av.kind} size={24} />{:else}<span class="hi">{@html h.icon ?? ''}</span>{/if}<span>{h.label}</span>{#if h.sub}<small>{h.sub}</small>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
  <a class="me" href="{B}settings" onclick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onnav('settings'); } }} data-testid="me" title="Profile and settings">
    <Avatar name={settings.displayName} kind="me" size={32} />
    <span>{settings.displayName}</span>
  </a>
  </div>
</header>

<style>
  .top { height: var(--top); flex: none; padding: 0 24px; border-bottom: 1px solid var(--hl); position: relative; z-index: 61; background: var(--c0); }
  .in { height: 100%; max-width: 1600px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 480px) minmax(0, 1fr); align-items: center; gap: 16px; }
  h1 { font-size: 18px; font-weight: 650; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dim { position: fixed; inset: 0; z-index: 59; background: var(--dim); }
  .me { display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px 0 4px; border-radius: 10px; text-decoration: none; color: var(--t1); font-weight: 600; font-size: 14px; max-width: 220px; justify-self: end; }
  .me span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .me:hover { background: var(--hov0); }
  .me:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
  .search { position: relative; display: flex; align-items: center; gap: 8px; width: 100%; height: 40px; padding: 0 10px 0 12px; border-radius: var(--rc); background: var(--c1); border: 1px solid var(--hl); color: var(--t3); }
  .search:focus-within { border-color: var(--hl2); }
  .search :global(svg) { width: 17px; height: 17px; flex: none; }
  input { flex: 1; min-width: 0; background: none; border: 0; outline: none; color: var(--t1); font: inherit; font-size: 14px; }
  .results { position: absolute; z-index: 60; top: 46px; left: -1px; right: -1px; list-style: none; margin: 0; padding: 6px; max-height: min(70vh, 600px); overflow-y: auto; background: var(--c2); border: 1px solid var(--hl2); border-radius: var(--r); box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5); }
  .glabel { font-size: 13px; font-weight: 650; color: var(--t1); padding: 10px 10px 4px; }
  .hit { appearance: none; border: 0; width: 100%; display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 10px; border-radius: 6px; background: transparent; cursor: pointer; text-align: left; font-weight: 550; font-size: 14px; color: var(--t1); }
  .hit .hi { flex: none; width: 24px; height: 24px; display: grid; place-items: center; color: var(--acc); }
  .hit .hi :global(svg) { width: 18px; height: 18px; }
  .hit span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* the second line gives way to the name, never the other way round */
  .hit small { color: var(--t1); font: 500 14px/1 var(--font); white-space: nowrap; flex: 0 1 auto; max-width: 45%; overflow: hidden; text-overflow: ellipsis; }
  .hit.sel { background: var(--c3); }
</style>
