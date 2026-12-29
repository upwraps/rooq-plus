<script lang="ts">
  import Info from '../Info.svelte';
  import { WOOD_LEVELS, woodpeckerSet } from './data';
  import { progress } from './progress.svelte';
  import { fmtMs, pct } from './util';
  import { icons } from '../icons';

  let { go }: { go: (sub: string) => void } = $props();
  const SIZES = [50, 100, 200];
  let level = $state<number>(WOOD_LEVELS.reduce((a, b) => (Math.abs(b - progress.rating) < Math.abs(a - progress.rating) ? b : a)));
  let size = $state(100);
  let busy = $state(false);
  let error = $state('');
  const sets = $derived(progress.doc.wood);
  /** with a set already there, the form for another one opens on request */
  let adding = $state(false);

  async function create() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const ps = (await woodpeckerSet(level)).slice(0, size);
      const w = progress.addWood(level, ps);
      go('wood/' + w.id);
    } catch {
      error = 'Could not load the set. Check the connection and try again.';
    } finally {
      busy = false;
    }
  }
</script>

{#snippet form()}
  <section class="panel" aria-label="New Woodpecker set">
    <div class="ph"><h2>New set</h2><Info label="What Woodpecker is"><p>One set of puzzles, solved again and again. Each cycle, aim for half the time of the last.</p></Info>{#if sets.length}<button class="icon-btn close" aria-label="Close" onclick={() => (adding = false)}>{@html icons.close}</button>{/if}</div>
    <div class="form">
      <div class="fld"><span>Rating</span>
        <div class="seg" role="tablist" aria-label="Rating">{#each WOOD_LEVELS as l (l)}<button role="tab" aria-selected={level === l} class:on={level === l} onclick={() => (level = l)}>{l}</button>{/each}</div>
      </div>
      <div class="fld"><span>Puzzles</span>
        <div class="seg" role="tablist" aria-label="Puzzles">{#each SIZES as n (n)}<button role="tab" aria-selected={size === n} class:on={size === n} onclick={() => (size = n)} data-testid="wood-size-{n}">{n}</button>{/each}</div>
      </div>
      <button class="btn primary" onclick={create} disabled={busy} data-testid="wood-create">{@html icons.add}{busy ? 'Making the set' : 'Make the set'}</button>
    </div>
    {#if error}<p class="err">{error}</p>{/if}
    {#if !sets.length}
      <!-- what the cycles look like, before there are any -->
      <table class="how">
        <thead><tr><th>Cycle</th><th>What you do</th><th>Target time</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>Solve all {size} puzzles once</td><td>Set by this cycle</td></tr>
          <tr><td>2</td><td>The same {size} again</td><td>Half of cycle 1</td></tr>
          <tr><td>3 and on</td><td>Again, until they come at a glance</td><td>Half of the cycle before</td></tr>
        </tbody>
      </table>
    {/if}
  </section>
{/snippet}

<div class="page" data-testid="puzzle-wood">
  {#if !sets.length}{@render form()}{/if}
  {#each sets as w (w.id)}
    {@const last = w.cycles.at(-1)}
    {@const open = last && !last.end}
    <section class="panel" aria-label="Woodpecker set" data-testid="wood-set">
      <div class="ph">
        <h2>{w.size} puzzles at {w.level}</h2>
        <div class="group">
          <button onclick={() => go('wood/' + w.id)} data-testid="wood-continue">{@html icons.play}{open ? 'Continue cycle ' + w.cycles.length : 'Start cycle ' + (w.cycles.length + 1)}</button>
          <button onclick={() => progress.removeWood(w.id)}>{@html icons.close}Remove</button>
        </div>
      </div>
      <div class="prog">
        <span class="bar"><i style="width: {open ? pct(last.idx, w.size) : 0}%"></i></span>
        <span class="tabular">{open ? 'Cycle ' + w.cycles.length + ': ' + last.idx + ' of ' + w.size + ' done' : w.cycles.length ? w.cycles.length + (w.cycles.length === 1 ? ' cycle' : ' cycles') + ' done' : 'Not started'}</span>
      </div>
      {#if w.cycles.length}
        <table>
          <thead><tr><th>Cycle</th><th>Done</th><th>Right</th><th>Time</th><th>Target time</th></tr></thead>
          <tbody>
            {#each w.cycles as c, k (k)}
              <tr>
                <td class="tabular">{k + 1}</td>
                <td class="tabular">{c.idx} of {w.size}</td>
                <td class="tabular">{c.idx ? pct(c.ok, c.idx) + '%' : '–'}</td>
                <td class="tabular">{c.ms ? fmtMs(c.ms) : '–'}</td>
                <td class="tabular">{k && w.cycles[k - 1].end ? fmtMs(w.cycles[k - 1].ms / 2) : k ? '–' : 'Set by this cycle'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>
  {/each}
  {#if sets.length}
    {#if adding}{@render form()}{:else}<div><button class="btn" onclick={() => (adding = true)} data-testid="wood-new">{@html icons.add}New set</button></div>{/if}
  {/if}
</div>

<style>
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; grid-auto-rows: max-content; }
  .panel { overflow: hidden; }
  .form { display: grid; grid-template-columns: 440px 280px 190px; gap: 14px; padding: 16px; align-items: end; justify-content: start; }
  .ph .close { margin-left: auto; }
  .prog { display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-bottom: 1px solid var(--hl); font-size: 14px; font-weight: 600; }
  .prog .bar { width: 240px; height: 6px; border-radius: 3px; background: var(--c3); overflow: hidden; flex: none; }
  .prog .bar i { display: block; height: 100%; background: var(--acc); }
  .how { border-top: 1px solid var(--hl); }
  .fld { display: grid; gap: 6px; }
  .fld > span { font-size: 13.5px; font-weight: 650; padding-left: 2px; }
  .err { padding: 0 16px 16px; }
  .ph .group { margin-left: auto; }
  .ph { height: 64px; }
  table { width: 100%; border-collapse: collapse; font-size: 14.5px; table-layout: fixed; }
  th, td { text-align: left; padding: 10px 16px; }
  th { font-size: 13.5px; font-weight: 650; border-bottom: 1px solid var(--hl); }
  th:nth-child(-n + 4), td:nth-child(-n + 4) { width: 15%; }
  td { border-top: 1px solid var(--hl); font-weight: 550; }
  tbody tr:first-child td { border-top: 0; }
</style>
