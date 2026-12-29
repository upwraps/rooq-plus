<script lang="ts">
  import MiniBoard from '../MiniBoard.svelte';
  import { progress } from './progress.svelte';
  import { icons } from '../icons';
  import { dayText } from './util';

  let { go, onreview }: { go: (sub: string) => void; onreview: () => void } = $props();
  const list = $derived(progress.doc.mine);
  const fresh = $derived(list.filter((m) => m.result === undefined).length);
  const missed = $derived(list.filter((m) => m.result === false).length);
  const solved = $derived(list.filter((m) => m.result === true).length);
  const fmt = dayText;
  const head = $derived([fresh ? fresh + ' new' : '', missed ? missed + ' missed' : '', solved ? solved + ' solved' : ''].filter(Boolean).join(' · '));
</script>

<div class="page" data-testid="puzzle-mine">
  <section class="panel" aria-label="From your games">
    <div class="ph">
      <h2>Your missed wins</h2>
      {#if list.length}<span class="meta tabular">{head}</span>{/if}
      {#if fresh + missed}<button class="btn primary" onclick={() => go('mine/solve')} data-testid="mine-start">{@html icons.play}Solve them</button>{/if}
    </div>
    {#if list.length}
      <div class="rows">
        {#each list as m (m.id)}
          <div class="row">
            <MiniBoard fen={m.fen} flip={m.fen.split(' ')[1] === 'b'} size={88} />
            <div class="who"><b>{m.from ?? m.game}</b><small>{m.played ? 'You played ' + m.played + ', missing a win' : 'A win you missed'} · {m.fen.split(' ')[1] === 'b' ? 'Black' : 'White'} to move · {fmt(m.at)}</small></div>
            <span class="status" class:new={m.result === undefined} class:bad={m.result === false} class:good={m.result === true}>{m.result === true ? 'Solved' : m.result === false ? 'Missed' : 'New'}</span>
          </div>
        {/each}
      </div>
    {:else}
      <div class="none">
        <p>Review a game and the clear wins you missed in it turn up here as puzzles.</p>
        <button class="btn primary" onclick={onreview}>{@html icons.review}Review a game</button>
      </div>
    {/if}
  </section>
</div>

<style>
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; }
  .panel { overflow: hidden; }
  .meta { font-size: 14px; font-weight: 550; margin-left: 6px; }
  .ph .btn { margin-left: auto; }
  .rows { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .row { display: flex; align-items: center; gap: 16px; padding: 0 16px 0 0; height: 88px; border-top: 1px solid var(--hl); }
  .row:nth-child(odd) { border-right: 1px solid var(--hl); }
  .row:nth-child(-n + 2) { border-top: 0; }
  .row :global(.mb) { border-radius: 0; }
  .who { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .who b { font-size: 15.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .who small { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* new is the accent, missed and solved take the result colours */
  .none { padding: 0 16px; height: 72px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .none p { font-size: 15px; }
</style>
