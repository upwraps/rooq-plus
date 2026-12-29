<script lang="ts">
  import { route, linkClick, PATH } from '../route.svelte';
  import Pic from './Pic.svelte';
  import { game } from './game.svelte';
  import MoveGrid from './MoveGrid.svelte';
  import PieceImg from './PieceImg.svelte';
  import { mine } from './mix.svelte';
  import { around } from './pieces';
  import { DIE } from './art';
  import { GROUPS, LISTED, MIX, variantOf, type Variant } from './variants';

  const going = $derived(game.going.map((x) => variantOf(x.id)).filter((x): x is Variant => !!x).slice(0, 4));
  const random = () => route.sandbox(LISTED[Math.floor(Math.random() * LISTED.length)].id);
</script>

{#snippet cell(v: Variant, line: string, id: string)}
  <a class="cell" href="{PATH.sandbox}/{v.id}" onclick={(e) => linkClick(e, () => route.sandbox(v.id))} data-testid={id}>
    <Pic art={v.art} over={v.over} looks={v.looks} />
    <span class="tx"><b>{v.name}</b><span class="ln">{line}</span>{#if game.tally(v.id)}<span class="ln tabular">{game.tally(v.id)}</span>{/if}</span>
  </a>
{/snippet}

<div class="page" data-testid="sandbox-hub">
  <section class="panel" aria-label="Make your own">
    <div class="ph"><h2>Make your own</h2></div>
    <div class="grid three">
      {@render cell(MIX, MIX.line, 'sandbox-mix')}
      <a class="cell" href="{PATH.sandbox}/pieces/new" onclick={(e) => linkClick(e, () => route.sandbox('pieces/new'))} data-testid="sandbox-maker">
        <MoveGrid steps={[...around(1, 2), ...around(1, 1, 7), ...around(0, 3)]} size={66} />
        <span class="tx"><b>Piece maker</b><span class="ln">Decide how a piece moves and takes</span></span>
      </a>
      <button class="cell" onclick={random} data-testid="sandbox-random">
        <Pic art={['...', '...', '...']} over={DIE(150, 150, 2.1)} />
        <span class="tx"><b>Surprise me</b><span class="ln">A random one from below</span></span>
      </button>
    </div>
  </section>
  {#if mine.pieces.length}
    <section class="panel" aria-label="Your pieces">
      <div class="ph"><h2>Your pieces</h2></div>
      <div class="grid">
        {#each mine.pieces as p (p.id)}
          <a class="cell" href="{PATH.sandbox}/pieces/{p.id}" onclick={(e) => linkClick(e, () => route.sandbox('pieces/' + p.id))} data-testid="my-{p.id}"><PieceImg look={p.look} size={50} /><span class="tx"><b>{p.name}</b><span class="ln">Change it</span></span><span class="end"><MoveGrid steps={p.steps} size={66} /></span></a>
        {/each}
      </div>
    </section>
  {/if}
  {#if going.length}
    <section class="panel" aria-label="Games you left">
      <div class="ph"><h2>Games you left</h2></div>
      <div class="grid">{#each going as v (v.id)}{@render cell(v, 'Carry on', 'sandbox-going-' + v.id)}{/each}</div>
    </section>
  {/if}
  {#each GROUPS as name (name)}
    {@const list = LISTED.filter((v) => v.group === name)}
    {#if list.length}
      <section class="panel" aria-label={name}>
        <div class="ph"><h2>{name}</h2></div>
        <div class="grid">{#each list as v (v.id)}{@render cell(v, v.line, 'sandbox-' + v.id)}{/each}</div>
      </section>
    {/if}
  {/each}
</div>

<style>
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; grid-auto-rows: max-content; }
  .panel { overflow: hidden; }
  .three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  button.cell { appearance: none; border: 0; background: transparent; font: inherit; text-align: left; cursor: pointer; }
  .end { margin-left: auto; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); }
  /* one thin line between cells, drawn by each cell to its right and below, so an empty end of a row stays plain */
  .cell { display: flex; align-items: center; gap: 16px; padding: 15px 18px; min-width: 0; text-decoration: none; color: var(--t1); box-shadow: 1px 0 0 var(--hl), 0 1px 0 var(--hl); }
  .cell:hover { background: var(--hov); }
  .cell:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .tx { display: grid; gap: 3px; min-width: 0; }
  b { font-size: 15.5px; font-weight: 650; line-height: 1.25; }
  .ln { font-size: 13.5px; line-height: 1.3; }
</style>
