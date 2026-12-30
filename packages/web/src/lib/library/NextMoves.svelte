<script lang="ts">
  import Info from '../Info.svelte';
  import type { Next } from './lib';

  /**
   * The opening explorer's next moves: each move played from the position, how many games went that way, and how
   * they ended (White wins, draws, Black wins), as numbers under their own headings with a thin bar under them. Used
   * by the Library and the analysis board. mark: a move picked out (a trap's mistake); limit: rows before "N more".
   */
  let { rows, label, onpick, testid = 'next-moves', title = 'Next moves', mark = '', limit = 5 }: { rows: Next[]; label: (san: string) => string; onpick: (m: Next) => void; testid?: string; title?: string; mark?: string; limit?: number } = $props();
  const total = $derived(rows.reduce((a, m) => a + m[1] + m[2] + m[3], 0));
  const pct = (a: number, t: number) => (t ? Math.round((a / t) * 100) : 0);
  let all = $state(false);
  $effect(() => { void rows; all = false; });
  /** the marked move always shows, even past the limit */
  const shown = $derived(all || rows.length <= limit + 1 ? rows : rows.filter((m, i) => i < limit || m[0] === mark));
</script>

<div class="nm" data-testid={testid}>
  <h3>{title} <Info label="Where the next moves come from"><p>Rated online games from August to October 2026, blitz and slower, that reached this position by these moves: {total.toLocaleString('en-GB')} games.</p></Info></h3>
  <div class="nxs">
    <div class="nh" aria-hidden="true"><span>Move</span><span class="r">Games</span><span class="three"><i>White</i><i>Draw</i><i>Black</i></span></div>
    {#each shown as m (m[0])}
      {@const g = m[1] + m[2] + m[3]}
      <button class="nx" class:mk={m[0] === mark} onclick={() => onpick(m)}>
        <b class="tabular">{label(m[0])}</b>
        <span class="r tabular">{g.toLocaleString('en-GB')}</span><span class="sr-only"> games,</span>
        <span class="three">
          <span class="nums tabular"><i><span class="sr-only">White wins </span>{pct(m[1], g)}%</i><i><span class="sr-only">, draws </span>{pct(m[2], g)}%</i><i><span class="sr-only">, Black wins </span>{pct(m[3], g)}%</i></span>
          <span class="wdb" aria-hidden="true"><span class="w" style="width: {(m[1] / g) * 100}%"></span><span class="d" style="width: {(m[2] / g) * 100}%"></span><span class="b" style="width: {(m[3] / g) * 100}%"></span></span>
        </span>
      </button>
    {/each}
    {#if shown.length < rows.length}<button class="nx more" onclick={() => (all = true)}><b>{rows.length - shown.length} more</b></button>{/if}
  </div>
</div>

<style>
  .nm { display: grid; gap: 8px; }
  h3 { font-size: 16px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
  .nxs { display: grid; margin: 0 -8px; }
  .nh, .nx { display: grid; grid-template-columns: 78px 76px minmax(0, 1fr); align-items: center; gap: 12px; padding: 0 8px; }
  .nh { font-size: 13px; font-weight: 650; color: var(--t1); height: 26px; }
  .r { text-align: right; }
  .three { display: grid; gap: 4px; grid-template-columns: minmax(0, 1fr); }
  .nh .three, .nums { grid-template-columns: repeat(3, 1fr); }
  .three i, .nums i { font-style: normal; text-align: center; }
  .nums { display: grid; font-size: 13px; font-weight: 600; }
  .nx { appearance: none; border: 0; background: transparent; color: var(--t1); min-height: 40px; border-radius: 6px; cursor: pointer; text-align: left; font: inherit; }
  .nx:hover { background: var(--c2); }
  .nx.mk { background: var(--acc); color: var(--accOn); }
  .nx.mk .wdb { outline: 1px solid color-mix(in srgb, var(--accOn) 40%, transparent); }
  .nx b { font-size: 14px; font-weight: 650; }
  .nx .r { font-size: 13.5px; font-weight: 600; }
  .nx.more { display: flex; min-height: 36px; }
  .nx.more b { font-weight: 650; }
  /* the three results as one thin bar: White cream, draws mid, Black dark */
  .wdb { display: flex; height: 5px; border-radius: 3px; overflow: hidden; grid-column: 1 / -1; }
  .wdb span { display: block; }
  .wdb .w { background: #ece4d6; }
  .wdb .d { background: #9a8f80; }
  .wdb .b { background: #3a342e; }
</style>
