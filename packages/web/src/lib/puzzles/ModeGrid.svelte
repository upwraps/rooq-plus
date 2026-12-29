<script lang="ts">
  import { icons } from '../icons';
  import { progress } from './progress.svelte';

  /** the puzzle modes as one grid of cells; only: the ones to show (Home shows the runs) */
  let { onopen, only, cols = 3 }: { onopen: (sub: string) => void; only?: string[]; cols?: number } = $props();
  const best = $derived(progress.doc.best);
  const mine = $derived(progress.doc.mine.filter((m) => m.result === undefined).length);
  const missed = $derived(progress.doc.mine.filter((m) => m.result === false).length);
  /** the same words as the page: 1 new · 1 missed */
  const mineLine = $derived([mine ? mine + ' new' : '', missed ? missed + ' missed' : ''].filter(Boolean).join(' · ') || 'All solved');
  const all = $derived([
    { k: 'rated', name: 'Rated puzzles', icon: icons.puzzle, line: 'Picked for your rating' },
    { k: 'storm', name: 'Puzzle Storm', icon: icons.storm, line: best.storm3 || best.storm5 ? 'Best ' + Math.max(best.storm3 ?? 0, best.storm5 ?? 0) : 'Against the clock' },
    { k: 'survival', name: 'Survival', icon: icons.survival, line: best.survival ? 'Best ' + best.survival : 'Three lives' },
    { k: 'streak', name: 'Streak', icon: icons.streak, line: best.streak ? 'Best ' + best.streak : 'One miss ends it' },
    { k: 'themes', name: 'Themes', icon: icons.themes, line: 'Forks, pins, mates' },
    { k: 'custom', name: 'Custom sets', icon: icons.sets, line: progress.doc.sets.length ? progress.doc.sets.length + (progress.doc.sets.length === 1 ? ' set' : ' sets') : 'Theme, rating, count' },
    { k: 'woodpecker', name: 'Woodpecker', icon: icons.cycle, line: progress.doc.wood.length ? 'Cycle ' + Math.max(1, progress.doc.wood[0].cycles.length) : 'One set, faster each time' },
    { k: 'blind', name: 'Blind tactics', icon: icons.blind, line: 'From the moves alone' },
    { k: 'mine', name: 'From your games', icon: icons.review, line: progress.doc.mine.length ? mineLine : 'Your missed wins' },
  ]);
  const list = $derived(only ? all.filter((m) => only.includes(m.k)) : all);
</script>

<div class="mg" style="--n: {Math.min(cols, list.length)}" data-testid="mode-grid">
  {#each list as m (m.k)}
    <button class="cell" onclick={() => onopen(m.k)} data-testid="mode-{m.k}">
      <span class="ic">{@html m.icon}</span>
      <span class="tx"><b>{m.name}</b><small class="tabular">{m.line}</small></span>
      <span class="chev" aria-hidden="true">{@html icons.chev}</span>
    </button>
  {/each}
</div>

<style>
  .mg { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); grid-auto-rows: minmax(72px, 1fr); gap: 1px; background: var(--hl); }
  .cell { appearance: none; border: 0; background: var(--c1); color: var(--t1); cursor: pointer; display: flex; align-items: center; gap: 14px; padding: 0 16px 0 20px; text-align: left; min-width: 0; }
  .cell:hover { background: var(--hov); }
  .cell:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  /* a bare icon in the accent: no tile inside the cell */
  .ic { display: grid; place-items: center; flex: none; color: var(--acc); }
  .ic :global(svg) { width: 24px; height: 24px; }
  .tx { display: grid; gap: 3px; min-width: 0; flex: 1; }
  b, small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  b { font-size: 15.5px; font-weight: 650; line-height: 1.25; }
  small { font-size: 13.5px; color: var(--t1); line-height: 1.3; }
  .chev { display: grid; flex: none; }
  .chev :global(svg) { width: 16px; height: 16px; }
</style>
