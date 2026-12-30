<script lang="ts">
  import ThemeCells from './ThemeCells.svelte';
  import { THEME_GROUPS, THEMES, themeName } from './themes';
  import { progress } from './progress.svelte';
  import { today } from '../loop/today-state.svelte';
  import { pct } from './util';
  import { icons } from '../icons';

  let { go }: { go: (sub: string) => void } = $props();
  const weak = $derived(today.weakThemes(3));
  const ZERO = { n: 0, ok: 0 };
  /** the named mate patterns are folded away: most players know them by their shape, not their name */
  const NAMED_FROM = 'smotheredMate';
  const groups = $derived(THEME_GROUPS.filter((g) => g.name !== 'Source').flatMap((g) => {
    if (g.name !== 'Mates') return [{ name: g.name, keys: g.themes.map((t) => t.key), fold: false }];
    const i = g.themes.findIndex((t) => t.key === NAMED_FROM);
    return [
      { name: 'Mates', keys: g.themes.slice(0, i).map((t) => t.key), fold: false },
      { name: 'Named mate patterns', keys: g.themes.slice(i).map((t) => t.key), fold: false },
    ];
  }));
  let open = $state(false);
  /** columns for a group: 3, 4 or 5, whichever leaves the fewest empty cells on its last row */
  const colsFor = (n: number) => [4, 3, 5].reduce((best, c) => ((c - (n % c)) % c < (best - (n % best)) % best ? c : best), 4);
  /** a find box over all 70: typing shows only the themes whose name or note has the words */
  let q = $state('');
  const shown = $derived.by(() => {
    const t = q.trim().toLowerCase();
    if (!t) return groups;
    return groups.map((g) => ({ ...g, fold: false, keys: g.keys.filter((k) => (themeName(k) + ' ' + (THEMES.get(k)?.note ?? '')).toLowerCase().includes(t)) })).filter((g) => g.keys.length);
  });
</script>

<div class="page" data-testid="puzzle-themes">
  <label class="find">{@html icons.search}<input bind:value={q} placeholder="Find a theme: fork, mate, pin" spellcheck="false" autocomplete="off" aria-label="Find a theme" data-testid="themes-find" />{#if q}<span class="tabular">{shown.reduce((a, g) => a + g.keys.length, 0)} found</span>{/if}</label>
  {#if q && !shown.length}<p class="none">No theme has that in its name.</p>{/if}
  {#if weak.length}
    <section class="panel" aria-label="Weakest themes">
      <div class="ph"><h2>Your weakest {weak.length === 1 ? 'theme' : weak.length + ' themes'}</h2><span class="cnt">From your games, puzzles and the Mistake Deck</span></div>
      <div class="weak" style="--n: {weak.length}">
        {#each weak as w (w)}
          {@const st = progress.doc.themes[w] ?? ZERO}
          <button class="wk" onclick={() => go('theme/' + w)}><b>{themeName(w)}</b><small class="tabular">{st.n ? st.ok + ' of ' + st.n + ' right · ' + pct(st.ok, st.n) + '%' : 'Missed in your games'}</small></button>
        {/each}
      </div>
    </section>
  {/if}
  {#each shown as g (g.name)}
    <section class="panel" aria-label={g.name}>
      <div class="ph">
        <h2>{g.name}</h2>
        <span class="cnt tabular">{g.keys.length} themes</span>
        {#if g.fold}<button class="btn small" onclick={() => (open = !open)} data-testid="named-mates">{@html open ? icons.collapse : icons.expand}{open ? 'Hide' : 'Show'}</button>{/if}
      </div>
      {#if !g.fold || open || q}
        <ThemeCells keys={g.keys} onopen={(k) => go('theme/' + k)} cols={colsFor(g.keys.length)} notes />
      {/if}
    </section>
  {/each}
</div>

<style>
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; grid-auto-rows: max-content; }
  .panel { overflow: hidden; }
  .find { display: flex; align-items: center; gap: 10px; height: var(--ctl); padding: 0 14px; border: 1px solid var(--div); border-radius: var(--rc); background: var(--c2); max-width: 560px; }
  .find:focus-within { border-color: var(--accR); }
  .find :global(svg) { width: 17px; height: 17px; flex: none; }
  .find input { flex: 1; min-width: 0; border: 0; background: none; outline: none; color: var(--t1); font: 550 14.5px/1 var(--font); }
  .find input::placeholder { color: var(--t1); opacity: 0.75; }
  .find span { font-size: 13.5px; font-weight: 600; flex: none; }
  .none { font-size: 14.5px; padding: 0 2px; }
  .cnt { margin-left: auto; font-size: 14px; font-weight: 600; }
  .weak { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 1px; background: var(--hl); }
  .wk { appearance: none; border: 0; background: var(--c1); color: var(--t1); text-align: left; padding: 16px; display: grid; gap: 4px; cursor: pointer; }
  .wk:hover { background: var(--hov); }
  .wk b { font-size: 16px; font-weight: 650; }
  .wk small { font-size: 14px; }
</style>
