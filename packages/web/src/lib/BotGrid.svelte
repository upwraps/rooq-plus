<script lang="ts">
  /**
   * Every opponent in one shape: the 19 bots and the CPU as a grid of cells (avatar, name, rating), three to a row;
   * the CPU fills the rest of the last row. Thin dividers, no inner borders; the pick is the one selected fill.
   * The chosen opponent's line is in the panel header, so the cells carry no descriptions to cut.
   */
  import { LADDER } from '@rooq/bots';
  import { play } from './play-state.svelte';
  import { strengthText } from './engines';
  import Avatar from './Avatar.svelte';

  let { botPrefix = 'bot', onpick }: { botPrefix?: string; onpick?: (id: string) => void } = $props();

  /** the CPU cell takes the rest of the last row, so no empty cell sits beside it and its level is never cut */
  const fill = (3 - ((LADDER.length + 1) % 3)) % 3;
  function pick(id: string) {
    play.pick = id;
    play.saveSetup();
    onpick?.(id);
  }
</script>

<div class="bg" data-testid="bot-grid">
  <div class="cells" role="radiogroup" aria-label="Opponent">
    {#each LADDER as p (p.id)}
      <button class="c" class:on={play.pick === p.id} role="radio" aria-checked={play.pick === p.id} onclick={() => pick(p.id)} data-testid="{botPrefix}-{p.id}" title={p.line}>
        <Avatar name={p.name} id={p.id} band={p.band} size={32} />
        <span class="t"><b>{p.name}</b><small class="tabular">{p.band}</small></span>
      </button>
    {/each}
    <button class="c cpu" style="grid-column: span {1 + fill}" class:on={play.pick === 'cpu'} role="radio" aria-checked={play.pick === 'cpu'} onclick={() => pick('cpu')} data-testid="{botPrefix}-cpu">
      <Avatar name="CPU" kind="engine" size={32} />
      <span class="t"><b>CPU</b><small class="tabular">{strengthText(play.cpu)}</small></span>
    </button>
  </div>
</div>

<style>
  .bg { display: flex; flex-direction: column; background: var(--hl); min-height: 0; }
  .cells { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: minmax(44px, 1fr); gap: 1px; }
  .c { appearance: none; border: 0; border-radius: 0; background: var(--c1); color: var(--t1); display: flex; align-items: center; gap: 10px; padding: 0 12px; min-width: 0; min-height: 0; cursor: pointer; text-align: left; overflow: hidden; }
  .c:hover { background: var(--hov); }
  .t { display: grid; gap: 1px; min-width: 0; }
  b { font-weight: 650; font-size: 14px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  small { font-size: 13px; font-weight: 550; color: var(--t1); line-height: 1.25; white-space: nowrap; }
  .c.on { background: var(--sel-bg); color: var(--sel-fg); }
  .c.on small { color: var(--sel-fg); }
  /* the selected cell uses the one selected style; its avatar ring stays inside the cell */
  .c.on :global(.av) { box-shadow: 0 0 0 1px color-mix(in srgb, var(--sel-fg) 35%, transparent); }
  .c:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  /* a tall window gives each cell room: avatar over name and rating, centred */
  @media (min-height: 1000px) {
    .c { flex-direction: column; justify-content: center; gap: 8px; padding: 8px; text-align: center; }
    .t { justify-items: center; }
    .c :global(.av) { width: 40px !important; height: 40px !important; }
  }
</style>
