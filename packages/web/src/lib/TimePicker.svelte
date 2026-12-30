<script lang="ts">
  /** One time control button; the choices open in one menu: a row per speed, three choices each, thin dividers. */
  import { play, TIME_CONTROLS } from './play-state.svelte';
  import { icons } from './icons';
  /** down: the menu opens below the button (where it covers nothing you need while choosing) */
  /** value + onpick: a time of its own (online games), not the bot game's */
  let { prefix = 'tc', down = false, value, onpick }: { prefix?: string; down?: boolean; value?: string; onpick?: (id: string) => void } = $props();
  const curId = $derived(value ?? play.tcId);

  let open = $state(false);
  let el = $state<HTMLDivElement>();
  const GROUPS: { name: string; ids: string[] }[] = [
    { name: 'Bullet', ids: ['1+0', '1+1', '2+1'] },
    { name: 'Blitz', ids: ['3+0', '3+2', '5+3'] },
    { name: 'Rapid', ids: ['10+0', '10+5', '15+10'] },
    { name: 'Classical', ids: ['30+0', '30+20'] },
  ];
  const cur = $derived(TIME_CONTROLS.find((t) => t.id === curId) ?? TIME_CONTROLS.find((t) => t.id === '10+0')!);
  const name = (id: string) => TIME_CONTROLS.find((t) => t.id === id)?.label ?? id;

  function pick(id: string) {
    if (onpick) onpick(id);
    else { play.tcId = id; play.saveSetup(); }
    open = false;
  }
  function outside(e: PointerEvent) {
    if (open && el && !el.contains(e.target as Node)) open = false;
  }
</script>

<svelte:window onpointerdown={outside} onkeydown={(e) => { if (e.key === 'Escape' && open) { open = false; e.stopPropagation(); } }} />

<div class="tp" bind:this={el}>
  <button class="cur" aria-haspopup="listbox" aria-expanded={open} onclick={() => (open = !open)} data-testid={prefix}>
    {@html icons.clock}<span>{cur.base ? cur.label : 'No clock'}</span><span class="chev">{@html icons.chev}</span>
  </button>
  {#if open}
    <div class="menu" class:down role="listbox" aria-label="Time">
      {#each GROUPS as g (g.name)}
        <span class="gn">{g.name}</span>
        {#each g.ids as id (id)}
          <button role="option" aria-selected={curId === id} class:on={curId === id} onclick={() => pick(id)} data-testid="{prefix}-{id}">{name(id)}</button>
        {/each}
        {#each Array(3 - g.ids.length) as _, k (k)}<span class="blank"></span>{/each}
      {/each}
      <span class="gn">Untimed</span>
        <button class="wide" role="option" aria-selected={curId === 'none'} class:on={curId === 'none'} onclick={() => pick('none')} data-testid="{prefix}-none">No clock</button>
    </div>
  {/if}
</div>

<style>
  .tp { position: relative; }
  .cur { appearance: none; width: 100%; height: var(--ctl); display: flex; align-items: center; gap: 10px; padding: 0 12px 0 14px; border-radius: var(--rc); border: 1px solid var(--div); background: var(--c2); color: var(--t1); font-weight: 650; font-size: 14px; cursor: pointer; font-variant-numeric: tabular-nums; }
  .cur:hover { background: var(--c3); }
  .cur :global(svg) { width: 18px; height: 18px; flex: none; }
  .chev { margin-left: auto; display: inline-flex; transform: rotate(90deg); }
  /* one shape: the menu's own border, then a grid of cells divided by 1 px lines (the gaps over the divider colour) */
  .menu { position: absolute; z-index: 20; bottom: calc(100% + 6px); left: 0; right: 0; display: grid; grid-template-columns: 84px repeat(3, minmax(0, 1fr)); gap: 1px; background: var(--hl2); border: 1px solid var(--hl2); border-radius: var(--r); overflow: hidden; box-shadow: 0 -16px 40px -12px rgba(0, 0, 0, 0.8); }
  .menu.down { box-shadow: 0 16px 40px -12px rgba(0, 0, 0, 0.8); }
  .menu.down { bottom: auto; top: calc(100% + 6px); }
  .gn { background: var(--menu); display: flex; align-items: center; padding: 0 14px; font-size: 13.5px; font-weight: 650; color: var(--t1); }
  .menu button { appearance: none; border: 0; border-radius: 0; height: var(--ctl); background: var(--c2); color: var(--t1); font: 650 14px/1 var(--font); font-variant-numeric: tabular-nums; cursor: pointer; white-space: nowrap; }
  .menu button:hover { background: var(--c3); }
  .menu .wide { grid-column: span 3; }
  .blank { background: var(--c2); }
  .menu button.on { background: var(--sel-bg); color: var(--sel-fg); }
  .menu button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
</style>
