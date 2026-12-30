<script lang="ts">
  /** The CPU's level as one menu button (like the time menu): Level 1 to 10 and Max, each with its rating. */
  import { play } from './play-state.svelte';
  import { LEVELS, strengthText } from './engines';
  import { icons } from './icons';

  let { prefix = 'level' }: { prefix?: string } = $props();
  let open = $state(false);
  let el = $state<HTMLDivElement>();

  function pick(elo: number) {
    play.pick = 'cpu';
    play.cpu = { ...play.cpu, elo };
    play.saveSetup();
    open = false;
  }
  function outside(e: PointerEvent) {
    if (open && el && !el.contains(e.target as Node)) open = false;
  }
</script>

<svelte:window onpointerdown={outside} onkeydown={(e) => { if (e.key === 'Escape' && open) { open = false; e.stopPropagation(); } }} />

<div class="lp" bind:this={el}>
  <button class="cur" aria-haspopup="listbox" aria-expanded={open} onclick={() => (open = !open)} data-testid="{prefix}-menu">
    <span class="tabular">{strengthText(play.cpu)}</span><span class="chev">{@html icons.chev}</span>
  </button>
  {#if open}
    <div class="menu" role="listbox" aria-label="CPU level">
      {#each LEVELS as l (l.id)}
        <button role="option" aria-selected={play.cpu.elo === l.elo} class:on={play.cpu.elo === l.elo} class:max={!l.elo} onclick={() => pick(l.elo)} data-testid="{prefix}-{l.id}">
          <b>{l.elo ? l.name : 'Max'}</b><span class="tabular">{l.elo || 'No limit'}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .lp { position: relative; }
  .cur { appearance: none; width: 100%; height: var(--ctl); display: flex; align-items: center; gap: 10px; padding: 0 12px 0 14px; border-radius: var(--rc); border: 1px solid var(--div); background: var(--c2); color: var(--t1); font-weight: 650; font-size: 14px; cursor: pointer; }
  .cur:hover { background: var(--c3); }
  .chev { margin-left: auto; display: inline-flex; transform: rotate(90deg); }
  .chev :global(svg) { width: 18px; height: 18px; }
  .menu { position: absolute; z-index: 20; top: calc(100% + 6px); left: 0; right: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; background: var(--hl2); border: 1px solid var(--hl2); border-radius: var(--r); overflow: hidden; box-shadow: 0 16px 40px -12px rgba(0, 0, 0, 0.8); }
  .menu button { appearance: none; border: 0; border-radius: 0; height: 52px; background: var(--c2); color: var(--t1); display: grid; place-content: center; justify-items: center; gap: 3px; cursor: pointer; }
  .menu button.max { grid-column: span 2; }
  .menu b { font: 700 15px/1 var(--font); }
  .menu span { font: 550 13px/1 var(--font); }
  .menu button:hover { background: var(--c3); }
  .menu button.on { background: var(--sel-bg); color: var(--sel-fg); }
  .menu button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
</style>
