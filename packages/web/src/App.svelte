<script lang="ts">
  import { B } from './lib/base';
  import type { Node } from '@rooq/rules';
  import { fade } from 'svelte/transition';
  import BoardView from './lib/BoardView.svelte';
  import MoveList from './lib/MoveList.svelte';
  import Sidebar from './lib/Sidebar.svelte';
  import TopBar from './lib/TopBar.svelte';
  import Menu from './lib/Menu.svelte';
  import PlayerRow from './lib/PlayerRow.svelte';
  import { profiles, siteOf } from './lib/profiles.svelte';
  import Home from './lib/Home.svelte';
  import { loop } from './lib/loop/loop.svelte';
  import { learnTitle } from './lib/learn/title.svelte';
  import { sandboxTitle } from './lib/sandbox/title.svelte';
  import { icons } from './lib/icons';
  import { analysis as an } from './lib/analysis.svelte';
  import type { Action, MenuItem } from './lib/types';
  import { untrack, tick } from 'svelte';
  import { route, type Mode } from './lib/route.svelte';
  import { review } from './lib/review.svelte';
  import { settings } from './lib/settings.svelte';
  import EvalBar from './lib/EvalBar.svelte';
  import { onlineTitle } from './lib/online/title.svelte';
  import { play } from './lib/play-state.svelte';
  import { ui } from './lib/ui.svelte';
  import { opponentById } from './lib/engines';
  import { loadExplorer } from './lib/library/explorer';
  import type { Next } from './lib/library/lib';
  import { Position as Pos, parseSanCode } from '@rooq/rules';
  import { editor } from './lib/editor.svelte';
  import { live } from './lib/engine.svelte';
  import { positionProblem } from './lib/legalpos';
  import { history as played } from './lib/history.svelte';
  import { imageFrom, scanImage } from './lib/scan';
  import { loadOpenings, openingName } from './lib/openings';
  import { savedImportUser } from './lib/imports';
  import { pathTo } from '@rooq/rules';
  import { themeName } from './lib/puzzles/themes';
  import { material } from './lib/material';
  import { downloadText, pgnFileName } from './lib/pgnfile';
  import { pages, parts, ready } from './lib/pages.svelte';
  import type { OpeningBook } from '@rooq/review';

  type ImportTab = 'chess.com' | 'lichess' | 'pgn' | 'recent';
  let sheet = $state<'' | 'import' | 'looks' | 'review'>('');
  /** what the board editor opens with: the current position, or a board read from a picture */
  let scanning = $state(false);
  let reviewTab = $state<ImportTab | undefined>(undefined);
  let importText = $state('');
  let menu = $state<{ items: MenuItem[]; x: number; y: number; anchor: 'point' | 'above' } | null>(null);
  let toast = $state('');
  let toastTimer = 0;
  let boardView = $state<BoardView>();
  let fenInput = $state('');
  let fenEl = $state<HTMLTextAreaElement>();
  // the FEN box is as tall as its lines (one or two), so the text never sits at the top of an empty box
  $effect(() => { void fenInput; const open = fenOpen; const el = fenEl; if (!el || !open) return; el.style.height = '0px'; el.style.height = el.scrollHeight + 'px'; });
  let fenError = $state(false);
  let fenOpen = $state(false);
  // the opening explorer under the moves: what was played next in games that went this way (from the normal start)
  let explorer = $state.raw<Record<string, Next[]> | null>(null);
  const fromStart = $derived((an.tick, !an.game.chess960 && an.game.root.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq')));
  $effect(() => { if (route.mode === 'analysis' && fromStart && !explorer) void loadExplorer().then((e) => (explorer = e), () => {}); });
  const pathSans = $derived.by(() => { void an.tick; const out: string[] = []; for (let n = an.node; n.parent; n = n.parent) out.unshift(n.san ?? ''); return out; });
  const explorerRows = $derived(explorer && fromStart && route.mode === 'analysis' ? explorer[pathSans.join(' ')] ?? [] : []);
  function playExplorer(m: Next) {
    const pos = Pos.fromFen(an.node.fen);
    let code: number;
    try { code = parseSanCode(pos, m[0]); } catch { return; }
    const last = an.addLine(an.node, [pos.uci(code)]).at(-1);
    if (last) an.goto(last);
  }

  $effect(() => {
    // the board part on its own line, the rest (side, castling, en passant, counters) on the next
    fenInput = an.node.fen.replace(' ', '\n');
    fenError = false;
  });

  // a page (or a sheet) loads its code on first use; main.ts already waited for the first page's, and the rest is fetched after the first paint
  $effect.pre(() => { void ready(route.mode, route.sub, editor.on); });
  $effect.pre(() => { if (sheet === 'import') void parts.importSheet.load(); else if (sheet === 'looks') void parts.looksSheet.load(); else if (sheet === 'review') void parts.reviewImport.load(); });

  const reviewing = $derived(route.mode === 'review');
  const analysing = $derived(route.mode === 'analysis');

  // the engine on the analysis board follows the position shown
  $effect(() => {
    const n = an.node;
    const on = analysing && live.on;
    an.tick;
    untrack(() => (on ? live.watch(n) : live.stop()));
  });

  let book = $state.raw<OpeningBook | null>(null);
  $effect(() => { if (route.mode === 'analysis' && !book) void loadOpenings().then((b) => (book = b)); });
  const opening = $derived.by(() => { an.tick; return book ? openingName(book, pathTo(an.node).map((x) => x.fen)) : ''; });

  const editing = $derived(editor.on && route.mode === 'analysis');
  /** edit mode: the analysis board itself becomes editable, its controls in the right panel (no separate window) */
  function openEditor() {
    editor.start(an.node.fen, { onopen: openFen, flipped: an.orientation === 'black' });
  }
  // edit mode belongs to the analysis page
  $effect(() => { if (route.mode !== 'analysis' && editor.on) untrack(() => editor.cancel()); });
  /** Read a board from a picture, then let the user check it in the editor. */
  async function openImage(img: Blob) {
    if (scanning) return;
    scanning = true;
    say('Reading the board');
    try {
      const s = await scanImage(img);
      if (!s) { say('No board found in that picture'); return; }
      sheet = '';
      if (route.mode !== 'analysis') route.go('analysis');
      editor.start(s.placement + ' w ' + castleGuess(s.placement) + ' - 0 1', {
        unsure: s.unsure ?? [], askTurn: true, flipped: s.flipped,
        note: s.reliable ? 'Read from your picture. Pick the side to move and check castling; a picture cannot show them.' : 'Read from your picture, but some squares were hard to make out. Check the marked ones, then pick the side to move and castling.',
        onopen: (f) => { const err = openFen(f); if (!err && s.flipped) an.orientation = 'black'; return err; },
      });
    } catch {
      say('Could not read that picture');
    } finally {
      scanning = false;
    }
  }
  function castleGuess(placement: string): string {
    const rows = placement.split('/');
    const exp = (s: string) => s.replace(/\d/g, (d) => '.'.repeat(Number(d)));
    const w = exp(rows[7] ?? ''), b = exp(rows[0] ?? '');
    let c = '';
    if (w[4] === 'K') { if (w[7] === 'R') c += 'K'; if (w[0] === 'R') c += 'Q'; }
    if (b[4] === 'k') { if (b[7] === 'r') c += 'k'; if (b[0] === 'r') c += 'q'; }
    return c || '-';
  }
  const boardScreen = $derived(route.mode === 'review' || route.mode === 'analysis');

  /** cpu: the "against the CPU" button picks the CPU as the opponent; the menu's "vs a bot" keeps the saved one */
  function playThisOut(cpu = false) {
    play.fromPosition(an.node.fen, an.position().toMove);
    if (cpu) play.pick = 'cpu';
    route.go('play');
  }

  // keep the review in step with the board's main line while in review mode
  $effect(() => {
    if (!reviewing) { untrack(() => review.stop()); return; }
    an.tick;
    an.game;
    review.depth;
    untrack(() => review.sync());
  });
  $effect(() => {
    if (!reviewing) return;
    const n = an.node;
    review.nodes;
    untrack(() => review.watchLive(n));
  });
  $effect(() => {
    if (!review.retry || !reviewing) return;
    review.live;
    review.evals;
    const n = an.node;
    untrack(() => review.credit(n));
  });
  $effect(() => {
    if (!reviewing) return;
    review.prep;
    review.analysed;
    untrack(() => void review.humanViews());
  });

  // the review page with nothing loaded asks for a game
  $effect(() => {
    const m = route.mode;
    untrack(() => { if (m === 'review' && !an.game.root.children.length) openReviewSheet(); });
  });

  function navigate(m: Mode, hash = '') {
    route.go(m, hash);
    menu = null;
  }

  function openReviewSheet(tab?: ImportTab) {
    reviewTab = tab;
    sheet = 'review';
  }

  function openReview(pgn: string, you?: 'white' | 'black'): string | undefined {
    const r = an.load(pgn);
    if (!r.ok) return r.error ?? 'Cannot read that game';
    if (!an.game.root.children.length) return 'That game has no moves';
    // your side goes at the bottom: the side you played, or the side with your name on it
    if (!you) {
      const h = an.game.headers;
      const mine = [settings.displayName, ...['chess.com', 'lichess'].map((s) => savedImportUser(s as 'chess.com'))].filter(Boolean).map((s) => s.toLowerCase());
      if (settings.isMe(h.get('White'))) you = 'white';
      else if (settings.isMe(h.get('Black'))) you = 'black';
      else if (mine.includes((h.get('White') ?? '').toLowerCase())) you = 'white';
      else if (mine.includes((h.get('Black') ?? '').toLowerCase())) you = 'black';
    }
    review.you = you;
    an.orientation = you === 'black' ? 'black' : 'white';
    sheet = '';
    route.go('review');
    return undefined;
  }
  // a link to one of your games (/review?game=ID, a played game; /review?recent=ID, a reviewed one): from this
  // browser's own lists, so a game opened in a new tab is the same game
  queueMicrotask(() => {
    const q = new URLSearchParams(location.search);
    const gid = q.get('game'), rid = q.get('recent');
    if (route.mode === 'review' && (gid || rid)) {
      const g = gid ? played.games.find((x) => x.id === gid) : undefined;
      const r = rid ? review.recent().find((x) => x.id === rid) : undefined;
      window.history.replaceState(null, '', B + 'review');
      if (g) openReview(g.pgn, g.you); else if (r) openReview(r.pgn, r.you);
    }
  });
  function openFen(fen: string): string | undefined {
    const r = an.load(fen);
    if (!r.ok) return r.error ?? 'Cannot read that FEN';
    review.you = undefined;
    sheet = '';
    route.go('analysis');
    say('Position set');
    return undefined;
  }
  function openAndSay(pgn: string, you?: 'white' | 'black') {
    const err = openReview(pgn, you);
    if (err) say(err);
  }

  function say(text: string) {
    toast = text;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toast = ''), 1400);
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      say(`${what} copied`);
    } catch {
      say('Copy blocked');
    }
  }

  function link() {
    const u = new URL(location.origin + B + 'analysis');
    u.searchParams.set('fen', an.node.fen.replace(/ /g, '_'));
    if (an.orientation === 'black') u.searchParams.set('side', 'black');
    return u.toString();
  }

  function openImport(text = '') {
    importText = text;
    sheet = 'import';
  }

  function action(a: Action) {
    if (a === 'import') { if (route.mode !== 'review') route.go('review'); openReviewSheet(); }
    else if (a === 'paste') { route.go('analysis'); openImport(); }
    else if (a === 'chess960') { an.new960(); route.go('analysis'); }
    else if (a === 'looks') route.go('settings');
  }

  function pickOpponent(id: string) {
    play.pick = id;
    play.saveSetup();
    if (play.phase === 'over') play.newGame();
    route.go(play.phase === 'setup' ? 'play' : 'bots');
  }

  function savePgn() {
    const pgn = an.pgn();
    downloadText(pgnFileName(pgn), pgn);
    say('PGN saved');
  }

  async function copyFen() {
    await copy(an.node.fen, 'FEN');
  }

  function nodeItems(n: Node): MenuItem[] {
    const items: MenuItem[] = [];
    if (!an.isMain(n)) {
      items.push({ label: 'Make main line', action: () => an.makeMain(n) });
      if (n.parent && n.parent.children.indexOf(n) > 1) items.push({ label: 'Move variation up', action: () => an.promote(n) });
    }
    if (n.parent) items.push({ label: 'Delete from here', action: () => an.deleteFrom(n), danger: true });
    return items;
  }

  function commonItems(): MenuItem[] {
    return [
      reviewing
        ? { label: 'Review a game', action: () => openReviewSheet() }
        : { label: 'Review this game', action: () => { review.you = undefined; navigate('review'); } },
      { label: 'Paste PGN or FEN', action: () => openImport() },
      { label: 'Copy PGN', action: () => copy(an.pgn(), 'PGN') },
      { label: 'Download PGN', action: () => savePgn() },
      { label: 'Copy FEN', action: () => copy(an.node.fen, 'FEN') },
      { label: 'Copy link', action: () => copy(link(), 'Link') },
      { label: 'Play this out vs a bot', action: () => playThisOut(), sep: true },
      { label: 'New game', action: () => an.newStandard() },
      { label: 'New Chess960', action: () => an.new960() },
      { label: 'Board and pieces', action: () => (sheet = 'looks'), sep: true },
      ...(reviewing ? [{ label: review.depth === 'fast' ? 'Review again, deeper (slower)' : 'Review again, faster', action: () => review.setDepth(review.depth === 'fast' ? 'deep' : 'fast') }] : []),
    ];
  }

  function openMore(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const node = nodeItems(an.node);
    const items = [...commonItems()];
    if (node.length) { node[0].sep = true; items.push(...node); }
    menu = { items, x: r.left + r.width / 2, y: r.top, anchor: 'above' };
  }

  function onMoveContext(e: MouseEvent, n: Node) {
    e.preventDefault();
    e.stopPropagation();
    const items = nodeItems(n);
    items.push({ label: 'Copy PGN', action: () => copy(an.pgn(), 'PGN'), sep: items.length > 0 });
    items.push({ label: 'Copy FEN', action: () => copy(n.fen, 'FEN') });
    menu = { items, x: e.clientX, y: e.clientY, anchor: 'point' };
  }

  function onContext(e: MouseEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, .selectable')) return;
    if (!boardScreen) { e.preventDefault(); return; }
    e.preventDefault();
    if (t.closest('[data-testid="board"], [data-testid="edit-board-grid"], [data-testid^="spares-"]') || t.closest('.side, .top')) return;
    menu = { items: [...commonItems(), { label: 'Flip board', action: () => an.flip() }], x: e.clientX, y: e.clientY, anchor: 'point' };
  }

  // focus mode only lives on the game screen
  $effect(() => {
    const m = route.mode, ph = play.phase, sub = route.sub;
    untrack(() => { if (ui.focus && !(m === 'play' && ph !== 'setup') && !(m === 'online' && sub)) ui.exitFocus(); });
  });

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && ui.focus && !sheet && !menu) { ui.exitFocus(); e.preventDefault(); return; }
    if (!boardScreen || e.defaultPrevented || sheet || menu || editing) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, [contenteditable]')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    let used = true;
    if (k === 'ArrowLeft') an.prev();
    else if (k === 'ArrowRight') an.next();
    else if (k === 'ArrowUp' && e.shiftKey) an.sibling(-1);
    else if (k === 'ArrowDown' && e.shiftKey) an.sibling(1);
    else if (k === 'ArrowUp' || k === 'Home') an.first();
    else if (k === 'ArrowDown' || k === 'End') an.last();
    else if (k === 'f' || k === 'F') an.flip();
    else if (k === 'b' || k === 'B') boardView?.focus();
    else used = false;
    if (used) e.preventDefault();
  }

  function onPaste(e: ClipboardEvent) {
    const t = e.target as HTMLElement;
    const img = imageFrom(e.clipboardData);
    if (img && (!sheet || sheet === 'review' || sheet === 'import') && !t.closest?.('input')) {
      e.preventDefault();
      sheet = '';
      void openImage(img);
      return;
    }
    if (!boardScreen) return;
    if (t.closest?.('input, textarea') || sheet) return;
    const text = e.clipboardData?.getData('text') ?? '';
    if (!text.trim()) return;
    e.preventDefault();
    const r = an.load(text);
    if (r.ok) review.you = undefined;
    if (r.ok && !an.games.length && !r.error) say('Opened');
    else openImport(text);
  }

  function onDrop(e: DragEvent) {
    const img = imageFrom(e.dataTransfer);
    if (!img) return;
    e.preventDefault();
    sheet = '';
    void openImage(img);
  }

  function submitFen() {
    const typed = fenInput.trim().replace(/\s+/g, ' ');
    if (typed === an.node.fen) return;
    const r = an.load(typed);
    fenError = !r.ok;
    if (r.ok) say('Position set');
  }

  const headers = $derived((an.tick, an.game.headers));
  const result = $derived(headers.get('Result') ?? '*');
  const canBack = $derived(!!an.node.parent);
  const canFwd = $derived(an.node.children.length > 0);
  const pname = (c: 'White' | 'Black') => { const v = headers.get(c); return v && v !== '?' ? v : c; };
  const top = $derived<'White' | 'Black'>(an.orientation === 'white' ? 'Black' : 'White');
  const bottom = $derived<'White' | 'Black'>(an.orientation === 'white' ? 'White' : 'Black');
  const botGame = $derived(headers.get('Event') === 'Rooq bot game');
  /** checkmate or stalemate on the shown position, so a mated side is not labelled "To move" */
  const status = $derived.by(() => {
    try { const p = (an.tick, an.node, an.position()); return p.isCheckmate() ? 'checkmate' : p.isStalemate() ? 'stalemate' : ''; } catch { return ''; }
  });
  const resultText = $derived.by(() => {
    if (result === '1/2-1/2') return 'Draw';
    if (result === '1-0') return pname('White') + ' won';
    if (result === '0-1') return pname('Black') + ' won';
    return '';
  });

  const PUZZLE_TITLES: Record<string, string> = { '': 'Puzzles', rated: 'Rated puzzles', daily: 'Daily puzzle', storm: 'Puzzle Storm', survival: 'Survival', streak: 'Streak', blind: 'Blind tactics', themes: 'Puzzle themes', custom: 'Custom sets', set: 'Custom set', woodpecker: 'Woodpecker', wood: 'Woodpecker', mine: 'From your games', history: 'Puzzle history' };
  function puzzleTitle(sub: string): string {
    const [h, a] = [sub.split('/')[0], sub.split('/')[1]];
    if (h === 'theme' && a) return 'Theme: ' + themeName(a);
    if (h === 'history' && a) return 'Puzzle history';
    return PUZZLE_TITLES[h] ?? 'Puzzles';
  }
  /** the page title in the top bar: one plain title, never a path */
  const vsName = (c: 'White' | 'Black') => ((an.tick, review.player()) === c.toLowerCase() ? 'You' : pname(c));
  const crumbs = $derived.by((): string[] => {
    switch (route.mode) {
      // every page has one; a game or a review says whose it is
      case 'home': return ['Home'];
      case 'play': return play.phase === 'setup' ? ['Play'] : ['You vs ' + play.persona.name];
      case 'online': return [route.sub ? onlineTitle.t : 'Play online'];
      case 'bots': return ['Bots'];
      case 'puzzles': return [puzzleTitle(route.sub)];
      case 'sandbox': return [sandboxTitle.t];
      case 'learn': return [learnTitle.t];
      case 'today': return ['Today'];
      case 'progress': return ['Progress'];
      case 'review': return an.game.root.children.length ? ['Review: ' + vsName('White') + ' vs ' + vsName('Black')] : ['Review'];
      case 'analysis': return an.label || an.title ? ['Analysis: ' + (an.label || an.title)] : ['Analysis'];
      case 'settings': return ['Settings'];
      case 'credits': return ['Credits'];
      // the card says it; the top bar does not repeat it
      case 'notfound': return [];
    }
  });
  // the browser tab says the page (and the game, lesson or entry on it); the home page is just Rooq
  $effect(() => {
    const t = route.mode === 'learn' && learnTitle.tab ? learnTitle.tab : route.mode === 'notfound' ? 'Page not found' : route.mode === 'home' ? '' : crumbs.at(-1) ?? '';
    document.title = t ? t + ' · Rooq' : 'Rooq';
  });
  // the one optional reminder checks while the site is open
  $effect(() => { untrack(() => { if (loop.doc.reminder.on) loop.startReminder(); }); });
</script>

<svelte:window onkeydown={onKey} onpaste={onPaste} oncontextmenu={onContext} ondragover={(e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }} ondrop={onDrop} />

{#snippet prow(c: 'White' | 'Black')}
  {@const name = pname(c)}
  {@const me = (an.tick, review.player()) === c.toLowerCase() || settings.isMe(name)}
  {@const engine = botGame && (name === 'CPU' || name.startsWith('Stockfish '))}
  {@const botP = botGame && !me && !engine ? opponentById(name.toLowerCase()) : undefined}
  {@const bare = !reviewing && name === c}
  {@const pro = !engine && !botP && !bare ? profiles.get(siteOf(headers), headers.get(c)) : undefined}
  <PlayerRow
    avatar={pro?.avatar}
    flair={pro?.flair}
    title={pro?.title ?? (headers.get(c + 'Title') || undefined)}
    country={pro?.country}
    side={bare}
    tag={bare && (an.node.fen.split(' ')[1] === 'b') === (c === 'Black') ? (status === 'checkmate' ? 'Checkmated' : status === 'stalemate' ? 'Stalemate' : 'To move') : undefined}
    {name}
    rating={headers.get(c + 'Elo') ?? ''}
    kind={me ? 'me' : engine ? 'engine' : botP ? 'bot' : 'player'}
    botId={botP?.id}
    band={botP?.band}
    color={c === 'White' ? 'white' : 'black'}
    fen={an.node.fen}
    base={an.game.root.fen}
  />
{/snippet}

<div class="app" class:rail={ui.rail} class:focus={ui.focus}>
  <Sidebar onnav={(m) => navigate(m)} />
  <main class="main">
    <TopBar {crumbs} onnav={(m) => navigate(m)} onpick={pickOpponent} onaction={action} onopen={openAndSay} />
    <div class="view">
      {#if route.mode === 'home'}
        <Home onopen={openAndSay} onimport={(t) => openReviewSheet(t)} onimage={(f) => void openImage(f)} />
      {:else if route.mode === 'play'}
        {#if pages.play.c}<pages.play.c onreview={(pgn: string, you?: 'white' | 'black') => openAndSay(pgn, you)} />{/if}
      {:else if route.mode === 'online'}
        {#if pages.online.c}<pages.online.c onreview={(pgn: string, you?: 'white' | 'black') => openAndSay(pgn, you)} />{/if}
      {:else if route.mode === 'bots'}
        {#if pages.bots.c}<pages.bots.c />{/if}
      {:else if route.mode === 'puzzles'}
        {#if pages.puzzles.c}<pages.puzzles.c onreview={() => openReviewSheet()} />{/if}
      {:else if route.mode === 'sandbox'}
        {#if pages.sandbox.c}<pages.sandbox.c />{/if}
      {:else if route.mode === 'learn'}
        {#if pages.learn.c}<pages.learn.c />{/if}
      {:else if route.mode === 'today'}
        {#if pages.today.c}<pages.today.c />{/if}
      {:else if route.mode === 'progress'}
        {#if pages.progress.c}<pages.progress.c />{/if}
      {:else if route.mode === 'settings'}
        {#if pages.settings.c}<pages.settings.c />{/if}
      {:else if route.mode === 'credits'}
        {#if pages.credits.c}<pages.credits.c />{/if}
      {:else if route.mode === 'notfound'}
        <div class="nf" data-testid="not-found">
          <section class="panel">
            <div class="nfh"><h2>Page not found</h2><p>{location.pathname} is not a page on Rooq.</p></div>
            <div class="nfa">
              <button onclick={() => navigate('home')}>{@html icons.home}<b>Home</b><small>Play, puzzles and your games</small>{@html icons.chev}</button>
              <button onclick={() => navigate('play')}>{@html icons.play}<b>Play</b><small>Online, a friend or a bot</small>{@html icons.chev}</button>
              <button onclick={() => navigate('puzzles')}>{@html icons.puzzle}<b>Puzzles</b><small>Rated, daily, Storm and more</small>{@html icons.chev}</button>
              <button onclick={() => navigate('review')}>{@html icons.review}<b>Review a game</b><small>Chess.com, Lichess, PGN, FEN or picture</small>{@html icons.chev}</button>
              <button onclick={() => navigate('learn')}>{@html icons.learn}<b>Learn</b><small>Lessons, endgames and drills</small>{@html icons.chev}</button>
              <button onclick={() => navigate('today')}>{@html icons.calendar}<b>Today</b><small>Your daily session</small>{@html icons.chev}</button>
            </div>
          </section>
        </div>
      {:else}
        <div class="gs stage" class:with-eval={(reviewing && an.game.root.children.length > 0) || (analysing && live.on)}>
          <div class="gs-col">
            {#if editing}{#if parts.editSpares.c}<parts.editSpares.c color={editor.orient === 'white' ? 'b' : 'w'} />{/if}{:else}{@render prow(top)}{/if}
            <div class="gs-boardrow">
              {#if editing}{#if live.on}<div class="gs-eval"></div>{/if}
              {:else if reviewing && an.game.root.children.length}<div class="gs-eval"><EvalBar /></div>{:else if analysing && live.on}<div class="gs-eval"><EvalBar source="live" /></div>{/if}
              <div class="gs-board" class:from-learn={!reviewing && !!an.backTo?.mode}>{#if editing}{#if parts.editBoard.c}<parts.editBoard.c />{/if}{:else}<BoardView bind:this={boardView} />{/if}</div>
            </div>
            {#if editing}{#if parts.editSpares.c}<parts.editSpares.c color={editor.orient === 'white' ? 'w' : 'b'} />{/if}{:else}{@render prow(bottom)}{/if}
          </div>
          <aside class="gs-side panel side" class:review={reviewing} class:ana={!reviewing} class:sum={reviewing && an.node === an.game.root} aria-label={reviewing ? 'Review' : editing ? 'Edit position' : 'Moves'}>
            {#if editing}
              {#if parts.editPanel.c}<parts.editPanel.c />{/if}
            {:else}
            {#if !reviewing && an.backTo?.mode}
              <button class="backrow" onclick={() => (an.backTo!.mode === 'today' ? route.go('today') : route.learn(an.backTo!.key))} data-testid="back-to-lesson">{@html icons.back}{an.backTo.label}</button>
            {/if}
            {#if reviewing}
              <div class="ph"><h2>Game review</h2>{#if resultText}<span class="res" data-testid="result">{resultText}</span>{/if}</div>
              <div class="rs">
                {#if an.game.root.children.length}
                  {#if parts.reviewHead.c}<parts.reviewHead.c />{/if}
                  {#if parts.evalGraph.c}<parts.evalGraph.c />{/if}
                  {#if parts.coach.c}<parts.coach.c />{/if}
                {/if}
                <MoveList onimport={() => openReviewSheet()} oncontext={onMoveContext} />
              </div>
            {:else}
              <div class="ph"><h2 data-testid="opening">{an.label || opening || an.title || (an.game.root.fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') ? 'Starting position' : 'Custom position')}</h2>{#if result !== '*'}<span class="res tabular">{result.replaceAll('1/2', '½')}</span>{/if}</div>
              {#if parts.engineLines.c}<parts.engineLines.c />{/if}
            {/if}
            {#if !reviewing}
              <!-- the FEN behind its buttons: copy it, or open the box to type one in -->
              <div class="fen" class:open={fenOpen}>
                <div class="fenrow"><span class="fenl selectable" title={an.node.fen} data-testid="fen-text">{an.node.fen}</span><button class="icon-btn" aria-label="Copy FEN" title="Copy FEN" onclick={copyFen} data-testid="copy-fen">{@html icons.copy}</button><button class="icon-btn" class:on={fenOpen} aria-label="Type a FEN" title="Type a FEN" aria-expanded={fenOpen} onclick={() => { fenOpen = !fenOpen; if (fenOpen) void tick().then(() => fenEl?.focus()); }} data-testid="fen-edit">{@html icons.edit}</button></div>
                <div class="fenbox" class:bad={fenError} hidden={!fenOpen}>
                  <textarea
                    id="fen-box"
                    class="selectable"
                    rows="1"
                    bind:this={fenEl}
                    bind:value={fenInput}
                    spellcheck="false"
                    autocapitalize="off"
                    autocomplete="off"
                    aria-label="FEN"
                    data-testid="fen"
                    onfocus={(e) => (e.target as HTMLTextAreaElement).select()}
                    onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submitFen(); (e.target as HTMLTextAreaElement).blur(); } }}
                    onblur={() => { submitFen(); if (!fenError) fenOpen = false; }}
                  ></textarea>
                </div>
              </div>
              {#if !an.game.root.children.length}
                {@const f = an.node.fen.split(' ')}
                {@const m = material(an.node.fen, 'white')}
                {@const cr = f[2] ?? '-'}
                {@const ends = status === 'checkmate' || status === 'stalemate'}
                <dl class="posf" data-testid="position-facts">
                  {#if ends}
                    <div><dt>Result</dt><dd>{status === 'checkmate' ? (f[1] === 'b' ? 'White' : 'Black') + ' wins by checkmate' : 'Draw by stalemate'}</dd></div>
                  {/if}
                  <div><dt>Material</dt><dd class="tabular">{m.plus === 0 ? 'Even' : (m.plus > 0 ? 'White' : 'Black') + ' +' + Math.abs(m.plus)}</dd></div>
                  {#if !ends}<div><dt>Castling</dt><dd>{cr === '-' ? 'Neither side' : cr === 'KQkq' ? 'Both sides, both ways' : [cr.includes('K') || cr.includes('Q') ? 'White ' + (cr.includes('K') && cr.includes('Q') ? 'both ways' : cr.includes('K') ? 'short' : 'long') : '', /[kq]/.test(cr) ? 'Black ' + (cr.includes('k') && cr.includes('q') ? 'both ways' : cr.includes('k') ? 'short' : 'long') : ''].filter(Boolean).join(', ')}</dd></div>{/if}
                </dl>
                {#if !ends}
                  {@const bad = positionProblem(an.node.fen, an.game.chess960)}
                  <div class="posa">
                    {#if bad}<p class="posbad" role="alert" data-testid="position-problem">{bad}</p>{/if}
                    <button class="btn" disabled={!!bad} onclick={() => playThisOut(true)} data-testid="play-from-here">{@html icons.play}Play it out against the CPU</button>
                  </div>
                {/if}
              {/if}
              <MoveList onimport={() => openImport()} oncontext={onMoveContext} />
              {#if explorerRows.length && parts.nextMoves.c}<div class="expl"><parts.nextMoves.c rows={explorerRows} limit={3} label={(san) => Math.floor(pathSans.length / 2) + 1 + (pathSans.length % 2 ? '... ' : '. ') + san} onpick={playExplorer} /></div>{/if}
            {/if}
            <div class="gs-nav" role="toolbar" aria-label="Navigation">
              <div class="group">
              <button aria-label="Start" disabled={!canBack} onclick={() => an.first()} onpointerdown={(e) => e.preventDefault()}>{@html icons.first}</button>
              <button aria-label="Previous move" disabled={!canBack} onclick={() => an.prev()} onpointerdown={(e) => e.preventDefault()} data-testid="prev">{@html icons.prev}</button>
              <button aria-label="Next move" disabled={!canFwd} onclick={() => an.next()} onpointerdown={(e) => e.preventDefault()} data-testid="next">{@html icons.next}</button>
              <button aria-label="End" disabled={!canFwd} onclick={() => an.last()} onpointerdown={(e) => e.preventDefault()}>{@html icons.last}</button>
              <button class="flipb" onclick={() => an.flip()} data-testid="flip">{@html icons.flip}Flip</button>
              </div>
            </div>
            <div class="gs-acts group fit" role="toolbar" aria-label="Board">
              {#if reviewing}
                <button onclick={() => openReviewSheet()} data-testid="new-review">{@html icons.add}New review</button>
              {:else}
                {#if an.backTo && !an.backTo.mode}<button onclick={() => route.puzzles(an.backTo!.key)} data-testid="back-to-puzzles">{@html icons.back}{an.backTo.label}</button>
                {:else if an.game.root.children.length}<button onclick={() => { review.you = undefined; navigate('review'); }} data-testid="review-this">{@html icons.review}Review</button>{/if}
                <button onclick={openEditor} data-testid="edit-board">{@html icons.edit}Edit board</button>
              {/if}
              <button onclick={openMore} data-testid="more">{@html icons.more}PGN and FEN</button>
            </div>
            {/if}
          </aside>
        </div>
      {/if}
    </div>
  </main>
</div>

{#if sheet === 'import' && parts.importSheet.c}<parts.importSheet.c initial={importText} onclose={() => (sheet = '')} />{/if}
{#if sheet === 'looks' && parts.looksSheet.c}<parts.looksSheet.c onclose={() => (sheet = '')} />{/if}
{#if sheet === 'review' && parts.reviewImport.c}<parts.reviewImport.c onimage={(f) => void openImage(f)} initialTab={reviewTab} onclose={() => (sheet = '')} onopen={openReview} onfen={openFen} />{/if}
{#if menu}<Menu items={menu.items} x={menu.x} y={menu.y} anchor={menu.anchor} onclose={() => (menu = null)} />{/if}
{#if toast}<div class="toast" role="status" in:fade={{ duration: 120 }} out:fade={{ duration: 160 }}>{toast}</div>{/if}

<style>
  .app { display: grid; grid-template-columns: var(--sb) minmax(0, 1fr); height: 100vh; overflow: hidden; }
  .app.rail { --sb: 68px; }
  .app.focus { --sb: 0px; --top: 0px; grid-template-columns: minmax(0, 1fr); }
  .app.focus > :global(nav.side), .app.focus :global(header.top) { display: none; }
  .main { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }
  .view { flex: 1; min-height: 0; position: relative; }
  .nf { height: 100%; padding: 22px 24px; display: grid; place-items: start center; }
  .nf .panel { width: min(640px, 100%); margin-top: 8vh; overflow: hidden; }
  .nfh { padding: 24px; border-bottom: 1px solid var(--hl); display: grid; gap: 6px; }
  .nf h2 { font-size: 24px; }
  .nf p { color: var(--t1); font-size: 15px; }
  .nfa { display: grid; }
  .nfa button { appearance: none; border: 0; border-top: 1px solid var(--hl); background: transparent; color: var(--t1); font: inherit; text-align: left; cursor: pointer; display: grid; grid-template-columns: 22px 140px minmax(0, 1fr) 16px; gap: 14px; align-items: center; height: 60px; padding: 0 20px; }
  .nfa button:first-child { border-top: 0; }
  .nfa button:hover { background: var(--hov); }
  .nfa :global(svg) { width: 18px; height: 18px; color: var(--acc); }
  .nfa b { font-size: 15.5px; font-weight: 650; }
  .nfa small { font-size: 14px; }
  .res { margin-left: auto; color: var(--t1); font-size: 13.5px; font-weight: 600; }
  .ph .res { font-weight: 650; font-size: 15px; }
  .fen { padding: 6px 8px 6px 12px; flex: none; display: grid; gap: 6px; border-bottom: 1px solid var(--hl); }
  .fen.open { padding-bottom: 12px; }
  .fenbox { display: flex; align-items: center; gap: 4px; min-height: var(--ctl); background: var(--c2); border: 1px solid var(--div); border-radius: var(--rc); padding: 3px 3px 3px 0; }
  .fenbox:focus-within { border-color: var(--accR); }
  .posf { margin: 0; display: grid; border-bottom: 1px solid var(--hl); flex: none; }
  .posf > div { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 12px; padding: 10px 16px; border-top: 1px solid var(--hl); font-size: 14px; }
  .posf > div:first-child { border-top: 0; }
  .posf dt { font-weight: 650; }
  .posf dd { margin: 0; font-weight: 550; }
  .posa { margin: 12px; flex: none; }
  .posa > .btn { width: 100%; }
  .posbad { margin: 0 0 10px; color: #f0b3bc; font-weight: 600; font-size: 13.5px; }
  .fenbox.bad { border-color: var(--blunder); }
  /* the FEN breaks only at its spaces: the board part on one line, the rest under it */
  /* the whole FEN, breaking only at its spaces; the box grows to its lines and the text sits in the middle */
  .fen textarea { flex: 1; min-width: 0; resize: none; background: none; border: 0; color: var(--t1); font: 11.5px/1.5 var(--mono); padding: 0 0 0 10px; outline: none; white-space: pre-wrap; word-break: normal; overflow-wrap: break-word; overflow: hidden; height: 18px; }
  .fenrow .icon-btn { width: 32px; height: 32px; }
  .fenrow .icon-btn :global(svg) { width: 17px; height: 17px; }
  .gs-acts { margin: 0 12px 12px; padding: 0; gap: 0; }
  .gs-nav .group { flex: 1; }
  .gs-nav .group > button { padding: 0; }
  .gs-nav .group > button:not(.flipb) { flex: 0.6; }
  .gs-nav .group > .flipb { padding: 0 10px; }
  .gs-acts > button { flex: 1; }
  .side.review :global(.moves) { min-height: 140px; }
  /* review: header, graph, coach and moves share one column; on the summary it scrolls as one, so no list hides under the table */
  .rs { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .sum .rs { overflow-y: auto; overscroll-behavior: contain; padding-bottom: 20px; mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); }
  .sum .rs > :global(*) { flex: none !important; }
  .sum .rs :global(.card), .sum .rs :global(.moves) { overflow: visible; min-height: 0; }
  .toast { position: fixed; z-index: 100; left: calc(50% + var(--sb) / 2); bottom: 28px; translate: -50% 0; background: var(--c2); border: 1px solid var(--hl2); padding: 9px 16px; border-radius: var(--rc); font-weight: 600; font-size: 14px; pointer-events: none; }
  .expl { padding: 12px 14px; border-top: 1px solid var(--hl); flex: none; max-height: 42%; overflow-y: auto; }
  /* analysis: the move list is as tall as its moves, Next moves sits straight under it, and the room left goes under both */
  .gs-side.ana :global(.moves) { flex: 0 1 auto; }
  .gs-side.ana .gs-nav { margin-top: auto; }
  /* back to where the position came from: a row of the panel, not a button in a box */
  .backrow { appearance: none; border: 0; border-bottom: 1px solid var(--hl); background: transparent; color: var(--t1); flex: none; display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 14px; cursor: pointer; font: 600 14px/1 var(--font); text-align: left; }
  .backrow:hover { background: var(--c2); }
  .backrow :global(svg) { width: 16px; height: 16px; }
  .fenrow { display: flex; align-items: flex-start; gap: 2px; }
  /* the whole position as text, monospace, wrapping where it must (never cut), with the copy button beside it */
  .fenl { flex: 1; min-width: 0; margin-right: 4px; padding: 7px 0 7px 2px; font: 550 12.5px/1.45 ui-monospace, 'SF Mono', Menlo, monospace; white-space: normal; overflow-wrap: anywhere; }
  .fenrow .icon-btn.on { background: var(--c3); }
  .fenbox[hidden] { display: none; }
</style>
