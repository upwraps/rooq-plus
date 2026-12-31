<script lang="ts">
  import { B } from './base';
  import { BOARD_THEMES, PIECE_SETS, SPEEDS, settings, type Coords } from './settings.svelte';
  import StaticBoard from './StaticBoard.svelte';
  /** wide: the preview board sits left of the options (Settings page); otherwise it sits on top (the sheet) */
  let { wide = false }: { wide?: boolean } = $props();
  const coordOptions: { id: Coords; name: string }[] = [
    { id: 'edge', name: 'Edge' },
    { id: 'squares', name: 'Squares' },
    { id: 'none', name: 'Off' },
  ];
  /** a crisp 4 x 4 checker (cells, not a gradient, so the edges stay straight) */
  const cells = Array.from({ length: 16 }, (_, i) => (Math.floor(i / 4) + (i % 4)) % 2 === 1);
  /** every piece type of both sides in sight */
  const PREVIEW = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5';
  let hover = $state<string | null>(null);
  const shown = $derived(hover ?? settings.pieces);
  /** wide: the preview fills the panel's height, flush to its left edge and bottom (board in a panel, app.css .bip): as tall
      as the settings beside it, rounded up to whole multiples of 8 px (the settings column takes the few pixels over), and
      leaving the settings at least 600 px */
  let rowsH = $state(0);
  let lw = $state(1200);
  const pvs = $derived(Math.max(280, Math.min(Math.ceil(rowsH / 8) * 8, Math.floor((lw - 560) / 8) * 8)));
</script>

<div class="looks" class:wide style="--pvs: {pvs}px" bind:clientWidth={lw}>
  <!-- the board beside the pieces and boards, as tall as they are; the four small settings under both, across the panel -->
  <div class="lt">
  <div class="pv">
    <div class="pvb bip" data-testid="pieces-preview"><StaticBoard fen={PREVIEW} lastMove="f1c4" pieces={shown} coords /></div>
  </div>
  <div class="rows"><div class="rin" bind:clientHeight={rowsH}>
    <div class="row top">
      <span class="k">Pieces</span>
      <div class="sets" role="radiogroup" tabindex="-1" aria-label="Pieces" onpointerleave={() => (hover = null)}>
        {#each PIECE_SETS as p (p.id)}
          <button class="set" role="radio" class:on={settings.pieces === p.id} aria-checked={settings.pieces === p.id} onclick={() => (settings.pieces = p.id)} onpointerenter={() => (hover = p.id)} onfocus={() => (hover = p.id)} onblur={() => (hover = null)} data-testid="pieces-{p.id}">
            <span class="pair"><img src="{B}pieces/{p.id}/wN.svg" alt="" /><img src="{B}pieces/{p.id}/bQ.svg" alt="" /></span>
            <span class="name">{p.name}</span>
          </button>
        {/each}
      </div>
    </div>
    <div class="row top">
      <span class="k">Board</span>
      <div class="swatches" role="radiogroup" aria-label="Board" style="--n: {BOARD_THEMES.length}">
        {#each BOARD_THEMES as t (t.id)}
          <button class="swatch" role="radio" class:on={settings.board === t.id} aria-label={t.name} aria-checked={settings.board === t.id} onclick={() => (settings.board = t.id)}>
            <span class="checker">{#each cells as d, i (i)}<i style="background: {d ? t.dark : t.light};"></i>{/each}</span><span class="name">{t.name}</span>
          </button>
        {/each}
      </div>
    </div>
  </div></div>
  </div>
    <div class="pairs">
    <div class="row">
      <span class="k" id="co-l">Coordinates</span>
      <div class="seg" role="radiogroup" aria-labelledby="co-l">
        {#each coordOptions as c (c.id)}
          <button role="radio" aria-checked={settings.coords === c.id} class:on={settings.coords === c.id} onclick={() => (settings.coords = c.id)}>{c.name}</button>
        {/each}
      </div>
    </div>
    <div class="row">
      <span class="k" id="an-l">Animation</span>
      <div class="seg" role="radiogroup" aria-labelledby="an-l">
        {#each SPEEDS as s (s.ms)}
          <button role="radio" aria-checked={settings.speed === s.ms} class:on={settings.speed === s.ms} onclick={() => (settings.speed = s.ms)}>{s.name}</button>
        {/each}
      </div>
    </div>
    <div class="row">
      <span class="k" id="md-l">Move dots</span>
      <div class="seg" role="radiogroup" aria-labelledby="md-l">
        <button role="radio" aria-checked={settings.hints} class:on={settings.hints} onclick={() => (settings.hints = true)}>On</button>
        <button role="radio" aria-checked={!settings.hints} class:on={!settings.hints} onclick={() => (settings.hints = false)}>Off</button>
      </div>
    </div>
    <div class="row">
      <span class="k" id="pr-l">Promotion</span>
      <div class="seg" role="radiogroup" aria-labelledby="pr-l">
        <button role="radio" aria-checked={!settings.autoQueen} class:on={!settings.autoQueen} onclick={() => (settings.autoQueen = false)}>Ask</button>
        <button role="radio" aria-checked={settings.autoQueen} class:on={settings.autoQueen} onclick={() => (settings.autoQueen = true)}>Queen</button>
      </div>
    </div>
    </div>
</div>

<style>
  .looks { display: flex; flex-direction: column; container-type: inline-size; }
  .lt { display: flex; flex-direction: column; }
  .wide .lt { flex-direction: row; align-items: flex-start; }
  .wide .pairs { border-top: 1px solid var(--hl); }
  /* the board flush in its panel: no padding round it, no line beside it, square corners (the panel's corner clips it) */
  .pv { display: grid; justify-items: center; }
  .wide .pv { flex: none; align-self: stretch; align-content: end; }
  .pvb { width: 304px; height: 304px; }
  .wide .pvb { width: var(--pvs, 480px); height: var(--pvs, 480px); }
  .wide .rows { min-height: var(--pvs, 480px); }
    .rows { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  /* label column then the control right next to it */
  .row { display: grid; grid-template-columns: 116px minmax(0, 1fr); align-items: center; gap: 16px; min-height: 56px; padding: 8px 16px; border-bottom: 1px solid var(--hl); }
  .row > :last-child { justify-self: start; }
  .row > .sets, .row > .swatches { justify-self: stretch; }
  .row:last-child { border-bottom: 0; }
  /* the four small settings two to a row on the Settings page, each control filling its half */
  .pairs .row:last-child { border-bottom: 0; }
  /* wide enough: two to a row, each control filling its half */
  @container (min-width: 820px) {
    .wide .pairs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .wide .pairs .row:nth-child(odd) { border-right: 1px solid var(--hl); }
    .wide .pairs .row:nth-last-child(-n + 2) { border-bottom: 0; }
    .wide .pairs .row > .seg { justify-self: stretch; }
  }
  .row.top { align-items: start; padding-top: 14px; padding-bottom: 14px; }
  .k { font-size: 14px; font-weight: 600; color: var(--t1); padding-top: 2px; }
  /* one column per board, so no empty cell is left over */
  /* every name on one line: a long one ("Warm stone") takes the room it needs, the rest share what is left */
  .swatch .name { white-space: nowrap; padding: 0 4px; }
  .swatches { display: grid; grid-template-columns: repeat(var(--n), minmax(max-content, 1fr)); gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .sets { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .looks:not(.wide) .swatches { grid-template-columns: repeat(4, 76px); }
  .looks:not(.wide) .sets { grid-template-columns: repeat(4, 96px); }
  .swatch, .set { appearance: none; border: 0; background: var(--c2); padding: 10px 4px; cursor: pointer; display: grid; gap: 6px; justify-items: center; font-size: 13px; font-weight: 600; color: var(--t1); min-width: 0; }
  .swatch:hover, .set:hover { background: var(--c3); }
  .swatch.on, .set.on { background: var(--sel-bg); color: var(--sel-fg); }
  .swatch:focus-visible, .set:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .checker { width: 44px; height: 44px; display: grid; grid-template-columns: repeat(4, 11px); grid-template-rows: repeat(4, 11px); border-radius: 4px; overflow: hidden; }
  .checker i { display: block; }
  .pair { display: flex; gap: 0; }
  .pair img { width: 38px; height: 38px; display: block; }
  /* names wrap to two lines rather than being cut */
  .name { text-align: center; line-height: 1.2; max-width: 100%; overflow-wrap: anywhere; }
</style>
