<script lang="ts">
  import { B } from './base';
  import Brand from './Brand.svelte';
  import { onDestroy, onMount } from 'svelte';
  import Sheet from './Sheet.svelte';
  import { chesscomGames, cleanPgn, lichessById, lichessGames, ImportError, rememberImports, type GameItem } from './imports';
  import { icons } from './icons';
  import { warmScan } from './scan';
  import { review, type Recent } from './review.svelte';
  import { settings } from './settings.svelte';
  import { linkClick } from './route.svelte';

  let { onclose, onopen, onfen, onimage, initialTab }: { onclose: () => void; onopen: (pgn: string, you?: 'white' | 'black') => string | undefined; onfen?: (fen: string) => string | undefined; onimage?: (img: Blob) => void; initialTab?: 'chess.com' | 'lichess' | 'pgn' | 'recent' } = $props();

  /** where the game comes from; the recent list is not a source, it sits under every tab */
  type Tab = 'chess.com' | 'lichess' | 'pgn';
  let fileIn = $state<HTMLInputElement>();
  const KEY = 'rooq.import.v1';
  let saved: { tab?: string; chesscom?: string; lichess?: string } = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* ignore */ }

  // svelte-ignore state_referenced_locally
  const firstTab: Tab = initialTab && initialTab !== 'recent' ? initialTab : saved.tab === 'image' ? 'pgn' : saved.tab && ['chess.com', 'lichess', 'pgn'].includes(saved.tab) ? (saved.tab as Tab) : 'chess.com';
  let tab = $state<Tab>(firstTab);
  let user = $state(firstTab === 'lichess' ? saved.lichess ?? '' : saved.chesscom ?? '');
  let games = $state.raw<GameItem[]>([]);
  let loading = $state(false);
  let error = $state('');
  let text = $state('');
  let input = $state<HTMLInputElement>();
  let area = $state<HTMLTextAreaElement>();
  const recent: Recent[] = review.recent();
  let searched = '';

  function persist() {
    const s = { ...saved, tab };
    if (tab === 'chess.com') s.chesscom = user.trim();
    if (tab === 'lichess') s.lichess = user.trim();
    saved = s;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
  }

  function pick(t: Tab) {
    tab = t;
    error = '';
    games = [];
    searched = '';
    if (t === 'chess.com') user = saved.chesscom ?? '';
    if (t === 'lichess') user = saved.lichess ?? '';
    persist();
    if (t === 'pgn') warmScan();
    queueMicrotask(() => (t === 'pgn' ? area?.focus() : input?.focus()));
    if ((t === 'chess.com' || t === 'lichess') && user) void search();
  }

  async function search() {
    const u = user.trim();
    if (!u) { input?.focus(); error = 'Type a username first.'; return; }
    if (loading) return;
    loading = true;
    error = '';
    searched = tab + u;
    persist();
    try {
      const list = tab === 'lichess' ? await lichessGames(u) : await chesscomGames(u);
      if (searched !== tab + u) return;
      games = list;
      if (tab === 'chess.com' || tab === 'lichess') rememberImports(tab, u, list);
      if (!list.length) error = 'No games found.';
      // analyse the newest games while you pick: shallow pass for the top three, full pass for the newest
      list.slice(0, 3).forEach((g, k) => void review.prefetch(cleanPgn(g.pgn), k === 0));
    } catch (e) {
      error = e instanceof ImportError ? e.message : 'Something went wrong. Try again.';
      games = [];
    } finally {
      loading = false;
    }
  }

  function open(pgn: string, you?: 'white' | 'black') {
    const err = onopen(cleanPgn(pgn), you);
    if (err) error = err;
  }

  async function openText() {
    const t = text.trim();
    if (!t) { error = 'Paste a PGN, a FEN or a Lichess link first.'; area?.focus(); return; }
    error = '';
    // a bare FEN has no game to review: it opens on the analysis board
    if (onfen && /^[1-8pnbrqkPNBRQK]+(\/[1-8pnbrqkPNBRQK]+){7}(\s|$)/.test(t)) {
      const err = onfen(t);
      if (err) error = err;
      return;
    }
    try {
      const fromLink = await lichessById(t);
      open(fromLink ?? t);
    } catch (e) {
      error = e instanceof ImportError ? e.message : 'Cannot read that.';
    }
  }

  const fmtDate = (ms: number) => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
  const res = (g: GameItem) => g.result.replaceAll('1/2', '\u00bd');
  const outcome = (g: GameItem) => {
    if (!g.you) return '';
    if (g.result === '1/2-1/2') return 'draw';
    return (g.result === '1-0') === (g.you === 'white') ? 'win' : 'loss';
  };

  /** "You vs Mara" for your games (old ones were saved as "Guest vs Mara") */
  function recentTitle(g: Recent): string {
    const w = g.pgn.match(/\[White "([^"]*)"\]/)?.[1], b = g.pgn.match(/\[Black "([^"]*)"\]/)?.[1];
    const you = g.you ?? (settings.isMe(w) ? 'white' : settings.isMe(b) ? 'black' : undefined);
    if (you && w && b) return 'You vs ' + (you === 'white' ? b : w);
    return g.title.replace(/^(Guest|You) vs /, 'You vs ');
  }
  /** Won, Lost or Draw when you played; the score otherwise */
  function recentResult(g: Recent): string {
    const res = g.pgn.match(/\[Result "([^"]*)"\]/)?.[1] ?? '*';
    const w = g.pgn.match(/\[White "([^"]*)"\]/)?.[1], b = g.pgn.match(/\[Black "([^"]*)"\]/)?.[1];
    const you = g.you ?? (settings.isMe(w) ? 'white' : settings.isMe(b) ? 'black' : undefined);
    if (res === '1/2-1/2') return 'Draw';
    if (res !== '1-0' && res !== '0-1') return '';
    if (you) return (res === '1-0') === (you === 'white') ? 'Won' : 'Lost';
    return res.replace('-', '–');
  }
  const recentAcc = (g: Recent) => (g.you === 'white' ? g.accW : g.you === 'black' ? g.accB : undefined);

  onDestroy(() => review.cancelPrefetch());

  onMount(() => {
    review.warm();
    if (tab === 'pgn') area?.focus();
    else input?.focus();
    if ((tab === 'chess.com' || tab === 'lichess') && user) void search();
  });
</script>

<Sheet title="Review a game" {onclose} wide>
  <div class="seg tabs" role="tablist" aria-label="From">
    {#each [['chess.com', 'Chess.com'], ['lichess', 'Lichess'], ['pgn', 'PGN, FEN or picture']] as [id, name] (id)}
      <button role="tab" aria-selected={tab === id} class:on={tab === id} onclick={() => pick(id as Tab)} data-testid="tab-{id}">{#if id === 'chess.com' || id === 'lichess'}<Brand site={id} size={16} />{:else}{@html icons.doc}{/if}{name}</button>
    {/each}
  </div>

  {#if tab === 'chess.com' || tab === 'lichess'}
    <form class="find" onsubmit={(e) => { e.preventDefault(); void search(); }}>
      <input
        bind:this={input}
        bind:value={user}
        placeholder={tab === 'lichess' ? 'Lichess username' : 'Chess.com username'}
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="search"
        aria-label="Username"
        data-testid="username"
      />
      <button type="submit" aria-busy={loading} data-testid="find">{#if loading}<span class="spin"></span>{:else}{@html icons.search}{/if}Find games</button>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if games.length}
      <ul class="list" data-testid="games">
        {#each games as g (g.id)}
          <li>
            <button class="game" onclick={() => open(g.pgn, g.you)} onpointerenter={() => void review.prefetch(cleanPgn(g.pgn), true)} onfocus={() => void review.prefetch(cleanPgn(g.pgn), true)}>
              <span class="names">
                <span class:me={g.you === 'white'}>{g.white}{#if g.whiteRating}<span class="r tabular">{g.whiteRating}</span>{/if}</span>
                <span class:me={g.you === 'black'}>{g.black}{#if g.blackRating}<span class="r tabular">{g.blackRating}</span>{/if}</span>
              </span>
              <span class="meta">
                <span class="res tabular {outcome(g)}">{outcome(g) === 'win' ? 'Won' : outcome(g) === 'loss' ? 'Lost' : outcome(g) === 'draw' ? 'Draw' : res(g)}</span>
                <span class="speed">{g.speed}</span>
                <span class="date tabular">{fmtDate(g.date)}</span>
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if tab === 'pgn'}
    <textarea bind:this={area} bind:value={text} spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="PGN, FEN or Lichess link" placeholder="Paste a PGN, a FEN or a Lichess game link" data-testid="review-pgn"
      onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void openText(); }}></textarea>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="actions">
      <button class="btn" onclick={() => fileIn?.click()} data-testid="image-pick" title="Or paste a screenshot (Ctrl V), or drop one on the page">{@html icons.image}From a picture</button>
      <button class="btn primary" onclick={openText} data-testid="review-open">{@html icons.review}Review</button>
    </div>
    <input class="hidden" type="file" accept="image/*" bind:this={fileIn} onchange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) onimage?.(f); }} />
  {/if}
  {#if recent.length}
    <h3 class="rh">Recent reviews</h3>
    <ul class="list recent" data-testid="recent">
      {#each recent.slice(0, 8) as g (g.id)}
        <li>
          <a class="game" href="{B}review?recent={encodeURIComponent(g.id)}" onclick={(e) => linkClick(e, () => open(g.pgn, g.you))}>
            <span class="names"><span>{recentTitle(g)}</span></span>
            <span class="meta">
              {#if recentResult(g)}<span class="res tabular {recentResult(g) === 'Won' ? 'win' : recentResult(g) === 'Lost' ? 'loss' : ''}">{recentResult(g)}</span>{/if}
              {#if recentAcc(g) !== undefined}<span class="tabular">{recentAcc(g)!.toFixed(1)}% accuracy</span>{/if}
              <span class="date tabular">{fmtDate(g.at)}</span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>

<style>
  .tabs { margin-bottom: 14px; }
  .find { display: flex; height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; background: var(--c2); }
  .find:focus-within { border-color: var(--accR); }
  .find input { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; color: var(--t1); outline: none; padding: 0 14px; font: 550 15px/1 var(--font); }
  .find button { appearance: none; border: 0; border-left: 1px solid var(--div); background: var(--c2); color: var(--t1); padding: 0 16px; height: 100%; display: inline-flex; align-items: center; gap: 8px; font: 600 14px/1 var(--font); cursor: pointer; white-space: nowrap; }
  .find button:hover { background: var(--c3); }
  .find button :global(svg) { width: 19px; height: 19px; }
  .spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--hl2); border-top-color: var(--t1); animation: sp 0.8s linear infinite; }
  @keyframes sp { to { transform: rotate(360deg); } }
  textarea { width: 100%; height: 180px; resize: none; border-radius: var(--rc); font: 13px/1.5 var(--mono); padding: 12px 14px; background: var(--c2); border: 1px solid var(--div); color: var(--t1); outline: none; }
  textarea:focus { border-color: var(--accR); }
  .error { color: #f0b3bc; font-weight: 600; margin: 10px 4px 0; font-size: 14px; }
  textarea::placeholder { font-family: var(--font); font-size: 14px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
  .list { list-style: none; margin: 12px 0 0; padding: 0; display: grid; max-height: min(40dvh, 360px); overflow-y: auto; overscroll-behavior: contain; border-top: 1px solid var(--hl); }
  .list li + li { border-top: 1px solid var(--hl); }
  .game {
    text-decoration: none;
    appearance: none; border: 0; background: transparent; width: 100%; text-align: left; cursor: pointer;
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 9px 12px;
  }
  .game:hover { background: var(--c2); }
  .names { display: grid; gap: 1px; min-width: 0; font-size: 14px; font-weight: 500; }
  .names > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .names .me { font-weight: 700; }
  .r { font-weight: 550; font-size: 13px; color: var(--t1); margin-left: 8px; }
  .meta { display: flex; align-items: center; gap: 10px; flex: none; font-size: 13px; font-weight: 600; }
  .res { min-width: 48px; text-align: center; padding: 2px 6px; border-radius: 6px; background: var(--c3); }
  .speed { text-transform: capitalize; }
  .rh { font-size: 14px; font-weight: 650; margin: 20px 0 0; }
  .hidden { display: none; }
</style>
