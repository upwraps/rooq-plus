<script lang="ts">
  import { LADDER, TEMPERAMENT_NAME, type Persona } from '@rooq/bots';
  import { onMount } from 'svelte';
  import { play } from './play-state.svelte';
  import { GROUPS, groupOf } from './marks';
  import { LEVELS, CPU_LINE } from './engines';
  import { route } from './route.svelte';
  import Avatar from './Avatar.svelte';
  import { icons } from './icons';

  let scroller = $state<HTMLElement>();
  const live = $derived(play.phase === 'playing');
  const groups = GROUPS.map((g) => ({ ...g, bots: LADDER.filter((p) => groupOf(p.band) === g.id) }));
  function level(elo: number) {
    play.cpu = { ...play.cpu, elo };
    choose('cpu');
  }

  onMount(() => {
    scroller?.querySelector('.card.on')?.scrollIntoView({ block: 'nearest' });
  });

  function choose(id: string) {
    play.pick = id;
    play.saveSetup();
    if (live) return;
    if (play.phase === 'over') play.newGame();
    route.go('play');
  }
</script>

{#snippet card(p: Persona)}
  <button class="card" class:on={play.pick === p.id} aria-pressed={play.pick === p.id} onclick={() => choose(p.id)} data-testid="bot-{p.id}">
    <Avatar name={p.name} id={p.id} band={p.band} size={48} />
    <span class="txt">
      <span class="nl"><b>{p.name}</b><span class="rt tabular">{p.band}</span></span>
      <span class="line">{p.line}</span>
      <span class="style">{@html icons[p.temperament]}{TEMPERAMENT_NAME[p.temperament]}</span>
    </span>
    {#if play.pick === p.id}<span class="cur">Your opponent</span>{/if}
  </button>
{/snippet}

<div class="page" bind:this={scroller}>
  {#if live}
    <div class="live panel" data-testid="bots-live">
      <Avatar name={play.persona.name} id={play.persona.id} band={play.persona.band} kind={play.engine ? 'engine' : 'bot'} size={32} />
      <span>You have a game in progress against <b>{play.persona.name}</b>. Pick a bot here for your next game.</span>
      <button class="btn small" onclick={() => route.go('play')}>Continue game</button>
    </div>
  {/if}
  {#each groups as g, gi (g.id)}
    <section aria-labelledby="g-{g.id}">
      <header class="head"><h2 id="g-{g.id}">{g.name}</h2><span class="range tabular">{g.bots[0].band} to {g.bots[g.bots.length - 1].band}</span></header>
      <div class="grid">
        {#each g.bots as p (p.id)}{@render card(p)}{/each}
        {#each { length: (4 - (g.bots.length % 4)) % 4 } as _, i (i)}<span class="card empty" aria-hidden="true"></span>{/each}
      </div>
    </section>
  {/each}
  <section aria-labelledby="g-levels">
    <header class="head"><h2 id="g-levels">CPU</h2><span class="range tabular">800 to 2600, and Max</span><span class="cpuline">{CPU_LINE}</span>{#if play.pick === 'cpu'}<span class="cur">Your opponent</span>{/if}</header>
    <div class="levels" role="radiogroup" aria-labelledby="g-levels" data-testid="bot-cpu">
      {#each LEVELS as l (l.id)}
        <button role="radio" aria-checked={play.pick === 'cpu' && play.cpu.elo === l.elo} class:on={play.pick === 'cpu' && play.cpu.elo === l.elo} onclick={() => level(l.elo)} data-testid="bots-level-{l.id}">
          <b>{l.name}</b><span class="tabular">{l.elo || 'No limit'}</span>
        </button>
      {/each}
    </div>
  </section>
</div>

<style>
  .page { height: 100%; overflow-y: auto; overscroll-behavior: contain; padding: 22px max(24px, calc((100% - 1600px) / 2)) 24px; display: grid; gap: 24px; align-content: start; }
  .live { display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 12px; color: var(--t2); font-size: 14px; }
  .live b { color: var(--t1); }
  .live .btn { margin-left: auto; }
  .head { display: flex; align-items: baseline; gap: 12px; margin: 0 2px 12px; }
  .head h2 { font-size: 19px; font-weight: 650; }
  .range { color: var(--t1); font-size: 15px; font-weight: 600; }
  /* one shape per group: one rounded border, thin dividers between the cards, selected = fill */
  .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 1fr; gap: 1px; background: var(--hl); border: 1px solid var(--hl); border-radius: var(--r); overflow: hidden; }
  .card { appearance: none; text-align: left; display: flex; align-items: center; gap: 14px; padding: 16px; background: var(--c1); border: 0; border-radius: 0; cursor: pointer; color: var(--t1); }
  .card:hover { background: var(--hov); }
  .card.on { background: var(--sel-bg); color: var(--sel-fg); }
  .card.on .rt, .card.on .line, .card.on .style { color: var(--sel-fg); }
  .card .txt { flex: 1; }
  .card.empty { cursor: default; }
  .card.empty:hover { background: var(--c1); }
  /* the selected card says what it means */
  .card { position: relative; }
  .card > .cur { position: absolute; top: 8px; right: 8px; }
  .cur { flex: none; font-size: 12.5px; font-weight: 650; padding: 4px 8px; border-radius: 6px; background: var(--c3); color: var(--t1); white-space: nowrap; }
  .card.on .cur { background: color-mix(in srgb, var(--sel-fg) 12%, transparent); color: var(--sel-fg); }
  .head .cur { margin-left: auto; align-self: center; }
  .cpuline { color: var(--t1); font-size: 14px; font-weight: 500; margin-left: 8px; }
  .card:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .levels { display: grid; grid-template-columns: repeat(11, minmax(0, 1fr)); gap: 1px; background: var(--hl); border: 1px solid var(--hl); border-radius: var(--r); overflow: hidden; }
  .levels button { appearance: none; border: 0; border-radius: 0; background: var(--c1); color: var(--t1); height: 64px; display: grid; place-content: center; justify-items: center; gap: 4px; cursor: pointer; }
  .levels button:hover { background: var(--hov); }
  .levels button.on { background: var(--sel-bg); color: var(--sel-fg); }
  .levels button.on span { color: var(--sel-fg); }
  .levels b { font-size: 16px; font-weight: 700; }
  .levels span { font-size: 13.5px; font-weight: 550; color: var(--t1); }
  .levels button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .txt { display: grid; gap: 3px; min-width: 0; }
  .nl { display: flex; align-items: baseline; gap: 8px; }
  b { font-weight: 650; font-size: 15.5px; }
  .rt { color: var(--t2); font-size: 13.5px; font-weight: 550; }
  .line { color: var(--t1); font-size: 13.5px; line-height: 1.35; }
  .style { display: inline-flex; align-items: center; gap: 6px; color: var(--t1); font-size: 13.5px; font-weight: 600; margin-top: 2px; }
  .style :global(svg) { width: 17px; height: 17px; }
</style>
