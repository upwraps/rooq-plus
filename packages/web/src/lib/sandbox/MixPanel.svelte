<script lang="ts">
  /** Mix your own: the start, who the pieces are, and the rules that are on. */
  import { icons } from '../icons';
  import { route } from '../route.svelte';
  import PieceImg from './PieceImg.svelte';
  import PiecePick from './PiecePick.svelte';
  import { mine, SLOTS, type Slot, type Who } from './mix.svelte';
  import { MIX_STARTS, SWITCHES, SWITCH_GROUPS } from './variants';

  let open = $state<Slot | ''>('');
  const WHO: [Who, string][] = [['both', 'Both sides'], ['white', 'White'], ['black', 'Black']];
  const any = $derived(SLOTS.some(([s]) => mine.piece(mine.slots[s])));
</script>

<div class="mx" data-testid="mix-panel">
  <div class="top">
    <div class="group">
      <button onclick={() => mine.shuffle()} data-testid="mix-shuffle">{@html icons.dice}Random rules</button>
      <button onclick={() => mine.clear()} data-testid="mix-clear">{@html icons.clear}Clear all</button>
    </div>
  </div>
  <section>
    <h3>Start</h3>
    <div class="seg" role="radiogroup" aria-label="Start">{#each MIX_STARTS as [k, l] (k)}<button role="radio" aria-checked={mine.start === k} class:on={mine.start === k} onclick={() => mine.setStart(k)} data-testid="mix-start-{k}">{l}</button>{/each}</div>
  </section>
  {#each SWITCH_GROUPS as name (name)}
    <section>
      <h3>{name}</h3>
      <div class="sw">
        {#each SWITCHES.filter((s) => s.group === name) as s (s.key)}
          {@const on = mine.keys.includes(s.key)}
          <button class:on role="switch" aria-checked={on} title={s.line} onclick={() => mine.flip(s.key)} data-testid="mix-{s.key}">{s.name}</button>
        {/each}
      </div>
    </section>
  {/each}
  <section>
    <h3>Swap the pieces</h3>
    <div class="slots">
      {#each SLOTS as [s, l] (s)}
        {@const p = mine.piece(mine.slots[s])}
        <button class="slot" aria-expanded={open === s} onclick={() => (open = open === s ? '' : s)} data-testid="mix-slot-{s}"><PieceImg look={s + '0'} size={30} /><b>{l}</b>{@html icons.arrow}<PieceImg look={p?.look ?? s + '0'} size={30} /><span class="nm">{p?.name ?? 'Normal'}</span></button>
        {#if open === s}<div class="pk"><PiecePick value={p ? p.id : ''} normal={{ look: s + '0', name: 'Normal' }} onpick={(id) => { mine.setSlot(s, id); open = ''; }} /></div>{/if}
      {/each}
    </div>
    {#if any}<div class="seg" role="radiogroup" aria-label="Who gets them">{#each WHO as [k, l] (k)}<button role="radio" aria-checked={mine.who === k} class:on={mine.who === k} onclick={() => mine.setWho(k)} data-testid="mix-who-{k}">{l}</button>{/each}</div>{/if}
    <button class="btn" onclick={() => route.sandbox('pieces/new')} data-testid="mix-new-piece">{@html icons.add}Make a piece</button>
  </section>
</div>

<style>
  .mx { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 18px 20px; display: grid; gap: 18px; align-content: start; }
  section { display: grid; gap: 10px; }
  h3 { font-size: 14.5px; font-weight: 650; }
  .seg button { padding: 0 6px; font-size: 13.5px; }
  .sw { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .sw button { appearance: none; border: 0; background: var(--c2); color: var(--t1); height: 38px; padding: 0 8px; font-size: 13.5px; font-weight: 600; cursor: pointer; }
  .sw button:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .sw button:hover { background: var(--c3); }
  .sw button.on { background: var(--sel-bg); color: var(--sel-fg); }
  .sw button:focus-visible, .slot:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .slots { display: grid; border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; background: var(--c2); }
  .slot { appearance: none; border: 0; border-top: 1px solid var(--div); background: transparent; color: var(--t1); height: 44px; padding: 0 12px; display: grid; grid-template-columns: 30px 74px 16px 30px minmax(0, 1fr); align-items: center; gap: 10px; cursor: pointer; text-align: left; }
  .slot:first-child { border-top: 0; }
  .slot:hover { background: var(--c3); }
  .slot b { font-size: 14px; font-weight: 600; }
  .slot :global(> svg) { width: 15px; height: 15px; }
  .nm { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pk { border-top: 1px solid var(--div); }
  .pk :global(.pp) { border: 0; border-radius: 0; }
</style>
