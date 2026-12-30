<script lang="ts">
  import { progress, DIFF_OFFSET, type Difficulty } from './progress.svelte';
  import { pct } from './util';
  import { icons } from '../icons';

  /** compact: the rating, its change and the button (Home) */
  let { onsolve, compact = false }: { onsolve: () => void; compact?: boolean } = $props();
  const hist = $derived(progress.history(30));
  const rated = $derived(progress.doc.log.filter((a) => a.rated));
  const right = $derived(rated.filter((a) => a.ok).length);
  /** since the first of the shown puzzles: the rating before it to the rating now */
  const change = $derived(hist.length >= 2 ? hist[hist.length - 1] - hist[0] : 0);
  const n = $derived(hist.length - 1);
  let w = $state(0);
  let ch = $state(112);
  const H = $derived(Math.max(96, Math.min(220, ch)));
  const PADL = 44, PADR = 8, PADT = 10, PADB = 30;
  const chart = $derived.by(() => {
    // no rated puzzles yet: the chart still draws, with the one rating you have now
    const h = hist.length ? hist : [progress.rating];
    if (w < 80) return null;
    const lo0 = Math.min(...h), hi0 = Math.max(...h);
    // three gridlines on round numbers: lo, lo + step, lo + 2 steps
    let step = 50, lo = 0;
    for (const s of [50, 100, 200, 250, 500, 1000]) {
      step = s;
      lo = Math.floor(lo0 / s) * s;
      // a flat line sits on the middle gridline
      if (hi0 === lo0 && lo === lo0) lo -= s;
      if (lo + 2 * s >= hi0) break;
    }
    const hi = lo + 2 * step;
    const x = (i: number) => (h.length === 1 ? w - PADR : PADL + (i / (h.length - 1)) * (w - PADL - PADR));
    const y = (v: number) => PADT + (1 - (v - lo) / (hi - lo)) * (H - PADT - PADB);
    const pts = h.map((v, i) => ({ x: x(i), y: y(v), v }));
    return { pts, d: pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' '), lo, hi, y, mid: lo + step };
  });
  const target = $derived(progress.rating + DIFF_OFFSET[progress.doc.prefs.difficulty]);
</script>

<div class="rc" class:compact data-testid="rating-card">
  <div class="num">
    <span class="lbl">Puzzle rating</span>
    <b class="tabular" data-testid="hub-rating">{progress.rating}</b>
    <small class="tabular">
      {#if !rated.length}No rated puzzles yet{:else}{rated.length} rated · {pct(right, rated.length)}% right{#if n >= 1}<br /><span class:up={change >= 0} class="chg">{change >= 0 ? '+' + change : '−' + Math.abs(change)}</span> over the last {n === 1 ? 'puzzle' : n + ' puzzles'}{/if}{/if}
      {#if !compact}<br /><span data-testid="diff-target">Next puzzles near {Math.max(400, target)}</span>{/if}
    </small>
  </div>
  {#if !compact}
    <div class="chart" bind:clientWidth={w} bind:clientHeight={ch} data-testid="rating-chart">
      {#if hist.length < 2}
        <!-- no line yet: an empty chart (a hairline where the line will run), not a box with words in it -->
        <div class="nochart" role="img" aria-label="No rating line yet" data-testid="rating-chart-empty"></div>
      {:else if chart}
        <svg width={w} height={H} aria-label="Rating over the last {n} puzzles">
          {#each [chart.hi, chart.mid, chart.lo] as v (v)}
            <line class="grid" x1={PADL} x2={w - PADR} y1={chart.y(v)} y2={chart.y(v)} />
            <text class="ax" x={PADL - 8} y={chart.y(v) + 4} text-anchor="end">{v}</text>
          {/each}
          <path d={chart.d} />
          {#each chart.pts as p, i (i)}<circle cx={p.x} cy={p.y} r={i === chart.pts.length - 1 ? 4.5 : 3} class:last={i === chart.pts.length - 1}><title>{p.v}</title></circle>{/each}
          {#if n >= 1}<text class="ax" x={PADL} y={H - 2}>{n} {n === 1 ? 'puzzle' : 'puzzles'} ago</text>{/if}
          <text class="ax" x={w - PADR} y={H - 2} text-anchor="end">Now</text>
        </svg>
      {/if}
    </div>
    <div class="diff">
      <div class="seg" role="tablist" aria-label="Difficulty">
        {#each [['easier', 'Easier'], ['normal', 'Normal'], ['harder', 'Harder']] as [k, label] (k)}
          <button role="tab" aria-selected={progress.doc.prefs.difficulty === k} class:on={progress.doc.prefs.difficulty === k} onclick={() => progress.setPref('difficulty', k as Difficulty)} data-testid="hub-diff-{k}">{label}</button>
        {/each}
      </div>
      <button class="btn primary go" onclick={onsolve} data-testid="solve-puzzles">{@html icons.puzzle}Solve puzzles</button>
    </div>
  {:else}
    <button class="btn primary go" onclick={onsolve} data-testid="solve-puzzles">{@html icons.puzzle}Solve puzzles</button>
  {/if}
</div>

<style>
  .rc { display: grid; grid-template-columns: minmax(170px, auto) minmax(0, 1fr); grid-template-rows: 1fr auto; gap: 16px 24px; height: 100%; min-height: 0; align-content: space-between; }
  .compact { display: flex; flex-direction: column; gap: 12px; }
  .num { display: grid; gap: 4px; align-content: start; min-width: 0; }
  .lbl { font-size: 14px; font-weight: 650; }
  b { font-size: 52px; font-weight: 750; line-height: 1; letter-spacing: -0.03em; }
  .compact b { font-size: 40px; }
  small { font-size: 14.5px; color: var(--t1); line-height: 1.45; }
  .chg { color: #e48a96; font-weight: 650; }
  .chg.up { color: #9cc77f; }
  .chart { min-width: 0; height: 100%; min-height: 96px; }
  svg { display: block; overflow: visible; }
  .grid { stroke: var(--hl); stroke-width: 1; }
  .ax { fill: var(--t1); font: 600 12px var(--font); font-variant-numeric: tabular-nums; }
  path { fill: none; stroke: var(--acc); stroke-width: 2; stroke-linejoin: round; }
  circle { fill: var(--c1); stroke: var(--acc); stroke-width: 2; }
  circle.last { fill: var(--acc); }
  /* difficulty and Solve puzzles share the row half and half, so the button is as wide as the daily panel's Solve it */
  .diff { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 14px; }
  .diff .seg { min-width: 0; }
  .compact .go { margin-top: auto; width: 100%; }
  .nochart { height: 100%; min-height: 60px; background: linear-gradient(var(--hl2), var(--hl2)) center / 100% 1px no-repeat; }
</style>
