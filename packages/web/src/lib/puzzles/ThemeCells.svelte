<script lang="ts">
  import { progress } from './progress.svelte';
  import { THEMES } from './themes';
  import { themeCounts } from './data';
  import { pct } from './util';

  let { keys, onopen, cols = 4, notes = false }: { keys: string[]; onopen: (k: string) => void; cols?: number; notes?: boolean } = $props();
  let counts = $state<Record<string, number>>({});
  $effect(() => { themeCounts().then((c) => (counts = c), () => {}); });
  const fmt = (n: number) => n.toLocaleString('en-GB');
  /** empty cells finish the last row, so no cell is stretched across it */
  const fill = $derived((cols - (keys.length % cols)) % cols);
</script>

<div class="tc" style="--n: {cols}">
  {#each keys as k, i (k)}
    {@const t = THEMES.get(k)}
    {@const st = progress.doc.themes[k]}
    <button class="cell" onclick={() => onopen(k)} data-testid="theme-{k}">
      <b>{t?.name ?? k}</b>
      {#if notes && t}<small class="note">{t.note}</small>{/if}
      <span class="foot">
        <small class="tabular">{st ? st.n + ' tried · ' + pct(st.ok, st.n) + '% right' + (st.n >= 5 ? ' · rating ' + Math.round(st.g.r) : '') : counts[k] ? fmt(counts[k]) + ' puzzles' : ''}</small>
        {#if st}<span class="bar"><i style="width: {pct(st.ok, st.n)}%"></i></span>{/if}
      </span>
    </button>
  {/each}
  {#each { length: fill } as _, i (i)}<span class="cell empty" aria-hidden="true"></span>{/each}
</div>

<style>
  .tc { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); grid-auto-rows: 1fr; gap: 1px; background: var(--hl); }
  .cell { appearance: none; border: 0; background: var(--c1); color: var(--t1); cursor: pointer; display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; text-align: left; min-width: 0; }
  .cell:hover { background: var(--hov); }
  .cell.empty { cursor: default; }
  .cell.empty:hover { background: var(--c1); }
  .cell:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  b { font-size: 15px; font-weight: 650; }
  small { font-size: 13.5px; color: var(--t1); line-height: 1.35; }
  /* the numbers sit on the cell's last line, so cells with and without a bar end level */
  .foot { margin-top: auto; display: flex; align-items: center; gap: 12px; min-height: 19px; }
  .foot small { white-space: nowrap; }
  .bar { flex: 1; max-width: 120px; height: 4px; border-radius: 2px; background: var(--c3); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--acc); }
</style>
