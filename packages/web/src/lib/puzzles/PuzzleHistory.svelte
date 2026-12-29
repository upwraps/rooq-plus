<script lang="ts">
  import { progress } from './progress.svelte';
  import { attemptMotif } from './explain';
  import { clockText, pct, dayText } from './util';
  import { icons } from '../icons';

  let { go }: { go: (sub: string) => void } = $props();
  const MODE: Record<string, string> = { rated: 'Rated', theme: 'Theme', daily: 'Daily', set: 'Custom set', woodpecker: 'Woodpecker', mine: 'Your game', blind: 'Blind', storm3: 'Storm', storm5: 'Storm', survival: 'Survival', streak: 'Streak' };
  let only = $state<'all' | 'missed'>('all');
  const log = $derived(progress.doc.log.filter((a) => only === 'all' || !a.ok).slice(0, 200));
  const all = $derived(progress.doc.log);
  const right = $derived(all.filter((a) => a.ok).length);
  const fmt = dayText;
</script>

<div class="page" data-testid="puzzle-history">
  <section class="panel" aria-label="Puzzle history">
    <div class="ph">
      <h2>Your puzzles</h2>
      {#if all.length}<span class="meta tabular">{all.length} puzzles · {pct(right, all.length)}% right</span>{/if}
      <div class="seg" role="tablist" aria-label="Show">
        <button role="tab" aria-selected={only === 'all'} class:on={only === 'all'} onclick={() => (only = 'all')}>All</button>
        <button role="tab" aria-selected={only === 'missed'} class:on={only === 'missed'} onclick={() => (only = 'missed')} data-testid="history-missed">Missed</button>
      </div>
    </div>
    {#if log.length}
      <div class="lh"><span></span><span>Theme</span><span>Mode</span><span class="r">Rating</span><span class="r">Change</span><span class="r">Time</span><span class="r">When</span><span></span></div>
      {#each log as a (a.id)}
        <button class="row" onclick={() => go('history/' + a.id)} disabled={!a.f} title={a.f ? 'Solve it again' : 'Saved before history kept the position'}>
          <span class="mk" class:ok={a.ok}>{@html a.ok ? icons.check : icons.cross}</span>
          <b>{attemptMotif(a)}</b>
          <span>{MODE[a.mode] ?? a.mode}</span>
          <span class="tabular r">{a.pr || ''}</span>
          <span class="tabular r dl" class:up={(a.r1 ?? 0) >= (a.r0 ?? 0)}>{a.r0 !== undefined && a.r1 !== undefined ? (a.r1 >= a.r0 ? '+' : '−') + Math.abs(a.r1 - a.r0) : ''}</span>
          <span class="tabular r">{!a.ok && a.ms < 1000 ? '–' : clockText(a.ms)}</span>
          <span class="tabular r">{fmt(a.at)}</span>
          <span class="go" aria-hidden="true">{#if a.f}{@html icons.chev}{/if}</span>
        </button>
      {/each}
    {:else}
      <div class="none">
        <b>{only === 'missed' ? 'Nothing missed' : 'No puzzles yet'}</b>
        <button class="btn primary" onclick={() => go('rated')}>{@html icons.puzzle}Solve puzzles</button>
      </div>
    {/if}
  </section>
</div>

<style>
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; }
  .panel { overflow: hidden; }
  .meta { font-size: 14px; font-weight: 550; margin-left: 6px; }
  .ph .seg { margin-left: auto; width: 200px; }
  .row, .lh { display: grid; grid-template-columns: 22px minmax(0, 1fr) 120px 70px 70px 60px 100px 16px; gap: 14px; align-items: center; padding: 0 16px; height: 46px; border-bottom: 1px solid var(--hl); font-size: 14px; font-weight: 550; }
  .lh { height: 36px; font-size: 13.5px; font-weight: 650; }
  .row { appearance: none; border: 0; border-bottom: 1px solid var(--hl); width: 100%; background: transparent; color: var(--t1); font: inherit; font-size: 14px; font-weight: 550; text-align: left; cursor: pointer; }
  .row:last-child { border-bottom: 0; }
  .row:hover { background: var(--hov); }
  .row:disabled { cursor: default; }
  .row b { font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .r { text-align: right; }
  .go { display: grid; }
  .go :global(svg) { width: 16px; height: 16px; }
  .mk { width: 22px; height: 22px; border-radius: 50%; background: var(--wine); display: grid; place-items: center; color: #fff; }
  .mk.ok { background: #6f9a52; }
  .mk :global(svg) { width: 13px; height: 13px; stroke-width: 2.6; }
  .dl { color: #e48a96; font-weight: 650; }
  .dl.up { color: #9cc77f; }
  .none { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px; }
  .none b { font-size: 15.5px; font-weight: 650; }
</style>
