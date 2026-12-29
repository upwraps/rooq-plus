<script lang="ts">
  import StaticBoard from '../StaticBoard.svelte';
  import { daily, dayKey, type Puzzle } from './data';
  import { progress } from './progress.svelte';
  import { puzzleView, untilTomorrow } from './util';
  import { icons } from '../icons';

  let { onopen }: { onopen: () => void } = $props();
  let p = $state.raw<Puzzle | null>(null);
  let failed = $state(false);
  $effect(() => { daily().then((x) => (p = x), () => (failed = true)); });
  const view = $derived(p ? puzzleView(p) : null);
  const today = dayKey();
  const res = $derived(progress.doc.daily[today]);
  const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' });
  const streak = $derived(progress.dailyStreak);
  const hard = $derived(progress.doc.prefs.dailyHard);
  const nb = (s: string) => s.replace(/ /g, '\u00a0');
</script>

<div class="dc" data-testid="daily-card">
  <button class="db bip" onclick={onopen} aria-label="Open the daily puzzle">
    {#if view}<StaticBoard fen={view.fen} orientation={view.color} lastMove={view.last} />{/if}
  </button>
  <div class="dt">
    <span class="dd">{@html icons.calendar}{date}</span>
    <b>Daily puzzle</b>
    <small>{#if failed}Could not load today's puzzle.{:else if view}{(view.color === 'white' ? 'White' : 'Black') + ' to move' + (p ? ' · rated ' + p.rating : '')}{:else}Loading{/if}</small>
    <small data-testid="daily-state">{res ? (res.ok ? 'Solved today' : 'Missed today') + (res.hard ? ' in hard mode' : '') : 'Not solved yet'}{streak ? ' · ' + nb(streak + (streak === 1 ? ' day' : ' days') + ' in a row') : ''}</small>
    {#if res}<small class="tabular">{nb('Next puzzle in ' + untilTomorrow())}</small>{/if}
    <span class="grow"></span>
    {#if !res}
      <div class="seg" role="tablist" aria-label="Daily puzzle mode">
        <button role="tab" aria-selected={!hard} class:on={!hard} onclick={() => progress.setPref('dailyHard', false)} title="Three tries, hints allowed" data-testid="daily-normal">Three tries</button>
        <button role="tab" aria-selected={hard} class:on={hard} onclick={() => progress.setPref('dailyHard', true)} title="One try, no hints" data-testid="daily-hard">Hard: one try</button>
      </div>
    {/if}
    <button class="btn" class:primary={!res} onclick={onopen} data-testid="daily-open">{@html res ? icons.eye : icons.puzzle}{res ? 'See it again' : 'Solve it'}</button>
  </div>
</div>

<style>
  .dc { display: flex; height: 100%; min-height: 0; flex: 1; min-width: 0; }
  /* the board fills the panel's height, flush to its left edge (board in a panel, app.css .bip) */
  .db { appearance: none; padding: 0; background: none; cursor: pointer; }
  .dt { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1; padding: 20px; }
  .dd { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; font-weight: 600; }
  .dd :global(svg) { width: 17px; height: 17px; }
  b { font-size: 21px; font-weight: 700; letter-spacing: -0.01em; }
  small { font-size: 14.5px; color: var(--t1); line-height: 1.35; }
  .grow { flex: 1; }
  .seg button { font-size: 13.5px; padding: 0 8px; }
  .btn { align-self: stretch; }
</style>
