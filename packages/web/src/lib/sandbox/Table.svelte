<script lang="ts">
  import { B } from '../base';
  /** One variant: its rules and setup, then the game, on the same board. */
  import { onMount, untrack } from 'svelte';
  import { route } from '../route.svelte';
  import { icons } from '../icons';
  import { settings } from '../settings.svelte';
  import PlayerRow from '../PlayerRow.svelte';
  import Info from '../Info.svelte';
  import SandboxBoard from './SandboxBoard.svelte';
  import HandRow from './HandRow.svelte';
  import Guide from './Guide.svelte';
  import { strangers } from './pieces';
  import { game as g, LEVELS, type Opp, type Pick } from './game.svelte';
  import { createNet } from './net.svelte';
  import MixPanel from './MixPanel.svelte';
  import { mine } from './mix.svelte';
  import { LISTED, mixHow, type Variant } from './variants';
  import { letterOf, typeOf, type Side } from './engine';

  /** a variant to set up and play, or the code of an online game */
  let { v: given, code = '' }: { v?: Variant; code?: string } = $props();
  const owner = ++g.owner;
  onMount(() => () => g.leave(owner));
  // svelte-ignore state_referenced_locally
  if (code) g.join(code); else if (given) g.show(given);
  const v = $derived(code ? g.variant : given!);
  const net = $derived(g.net);
  const nv = $derived(g.net?.v ?? null);
  const waiting = $derived(!!code && nv?.status === 'waiting');
  /** an online game with nothing from the server yet, or none to be had */
  const blank = $derived(!!code && !g.states.length);

  // svelte-ignore state_referenced_locally
  const mix = given?.id === 'mix';
  // the board follows the mix while it is being put together
  if (mix) $effect(() => { const r = mine.rules; untrack(() => g.setRules(r)); });
  const how = $derived(v.id === 'mix' ? mixHow(g.rules) : v.how);
  const solo = $derived(!!v.solo || !!g.rules.fog);

  const OPPS = $derived<[Opp, string][]>(solo ? [['cpu', 'CPU'], ['net', 'Online']] : [['cpu', 'CPU'], ['two', 'Two players'], ['net', 'Online']]);
  const opp = $derived<Opp>(solo && g.opp === 'two' ? 'cpu' : g.opp);

  // ---- online ----
  let making = $state(false);
  let netError = $state('');
  async function invite() {
    making = true; netError = '';
    g.remember();
    const x = await createNet(v.id, g.rules, g.side);
    making = false;
    if (x.code) route.sandbox('play/' + x.code); else netError = x.error ?? '';
  }
  const link = $derived(location.origin + B + 'sandbox/play/' + code);
  let copied = $state(false);
  async function copy() { try { await navigator.clipboard.writeText(link); copied = true; setTimeout(() => (copied = false), 2000); } catch { /* the field can be selected by hand */ } }
  const them = $derived((g.you ^ 1) as Side);
  const here = $derived(!!nv?.players[them]?.online);
  const pts = (x: number) => (x % 1 ? (Math.floor(x) || '') + '½' : String(x));
  const SIDES: [Pick, string][] = [['white', 'White'], ['random', 'Random'], ['black', 'Black']];
  const shuffled = $derived(g.rules.start === '960' || ['armies', 'different', 'lottery'].includes(g.rules.start) || !!g.rules.portals);
  const hands = $derived(!!g.rules.drops || !!g.rules.pocket);
  const guide = $derived(g.states[0] ? strangers(g.states[0], g.rules) : []);
  /** different armies: who has what, read off the back ranks */
  const armies = $derived(g.rules.armies && g.states[0] ? [0, 7].map((k) => { const row = Array.from({ length: 8 }, (_, f) => letterOf(typeOf(g.states[0].b[k * 8 + f]), g.rules)).join(''); return g.rules.armies!.find((a) => a.row === row)?.name ?? ''; }) : null);
  const over = $derived(g.phase === 'over');
  const bottom = $derived(g.bottom);
  const top = $derived((bottom ^ 1) as Side);
  const youAre = $derived<Side>(code ? g.you : g.phase === 'setup' ? (g.side === 'black' ? 1 : 0) : g.you);

  let confirm = $state(false);
  let timer = 0;
  function resign() {
    if (!confirm) { confirm = true; clearTimeout(timer); timer = window.setTimeout(() => (confirm = false), 6000); return; }
    confirm = false;
    g.resign();
  }
  const last = $derived(g.states.length - 1);
  const goto = (i: number) => (g.view = i >= last ? null : Math.max(0, i));
  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, [role="dialog"]')) return;
    if (g.phase === 'setup') return;
    if (e.key === 'ArrowLeft') goto(g.shownAt - 1);
    else if (e.key === 'ArrowRight') goto(g.shownAt + 1);
    else if (e.key === 'ArrowUp' || e.key === 'Home') goto(0);
    else if (e.key === 'ArrowDown' || e.key === 'End') goto(last);
    else if (e.key === 'f' || e.key === 'F') g.flipped = !g.flipped;
    else return;
    e.preventDefault();
  }
  const rows = $derived.by(() => {
    const out: { no: number; w?: (typeof g.turns)[number]; b?: (typeof g.turns)[number] }[] = [];
    for (const t of g.turns) { if (t.side === 0 || !out.length) out.push({ no: out.length + 1 }); out[out.length - 1][t.side ? 'b' : 'w'] = t; }
    return out;
  });
  let list = $state<HTMLElement>();
  $effect(() => { g.shownAt; rows.length; queueMicrotask(() => list?.querySelector('.mc.cur')?.scrollIntoView({ block: 'nearest' })); });
  const is = (t: { from: number; to: number }) => g.shownAt >= t.from && g.shownAt <= t.to;
  function surprise() { const o = LISTED.filter((x) => x.id !== v.id); route.sandbox(o[Math.floor(Math.random() * o.length)].id); }
</script>

<svelte:window onkeydown={onKey} />

{#snippet row(c: Side)}
  {@const cpu = opp === 'cpu' && c !== youAre}
  {@const friend = opp === 'net' && c !== youAre}
  {@const who = code ? nv?.players[c] : null}
  {@const tag = friend && who && !who.online && g.phase === 'playing' ? 'Away' : g.rules.checks && g.shown.checks[c] ? g.shown.checks[c] + (g.shown.checks[c] === 1 ? ' check' : ' checks') : undefined}
  {#snippet right()}{#if hands}<HandRow side={c} />{/if}{/snippet}
  <PlayerRow
    name={opp === 'two' ? (c ? 'Black' : 'White') : cpu ? 'CPU' : friend ? who?.name ?? 'Your friend' : settings.displayName}
    rating={cpu ? LEVELS.find(([l]) => l === g.level)?.[1] : undefined}
    kind={opp === 'two' || friend ? 'player' : cpu ? 'engine' : 'me'} side={opp === 'two'}
    color={c ? 'black' : 'white'} thinking={(cpu && g.thinking) || (friend && g.phase === 'playing' && g.live.turn === c)} {tag} {right} testid="sandbox-row-{c ? 'black' : 'white'}"
  />
{/snippet}

{#if blank}
  <div class="off" data-testid="sandbox-off">
    {#if net?.conn === 'gone'}<h2>No game with this link</h2><p>It may have ended a few days ago.</p><button class="btn" onclick={() => route.sandbox('')}>{@html icons.dice}All variants</button>
    {:else if net?.conn === 'full'}<h2>This game already has two players</h2><button class="btn" onclick={() => route.sandbox('')}>{@html icons.dice}All variants</button>
    {:else}<p>Connecting to the game</p>{/if}
  </div>
{:else}
<div class="gs sandbox" data-testid="sandbox-table" data-phase={g.phase} data-you={g.you}>
  <div class="gs-col">
    {@render row(top)}
    <div class="gs-board"><SandboxBoard /></div>
    {@render row(bottom)}
  </div>
  <aside class="gs-side panel" aria-label={v.name}>
    <div class="ph">
      <button class="bk" onclick={() => route.sandbox('')} aria-label="All variants" title="All variants" data-testid="sandbox-back">{@html icons.back}</button>
      <h2>{v.name}</h2>
      {#if g.phase !== 'setup'}<Info label="Rules" testid="sandbox-rules">{#each how as h (h)}<p>{h}</p>{/each}{#if guide.length}<div class="gpop"><Guide pieces={guide} size={81} /></div>{/if}</Info>{/if}
    </div>

    {#if net?.conn === 'lost'}<p class="bar" role="status">Connection lost. Reconnecting</p>{/if}
    {#if net?.error}<p class="bar bad" role="alert">{net.error}</p>{/if}
    {#if waiting}
      <section class="invite" data-testid="sandbox-invite">
        <h3>Send your friend this link</h3>
        <div class="lk"><input readonly value={link.replace(/^https?:\/\//, '')} aria-label="Invite link" onfocus={(e) => (e.target as HTMLInputElement).select()} data-testid="sandbox-link" /><button class="btn primary" onclick={copy} data-testid="sandbox-copy">{@html icons.copy}{copied ? 'Copied' : 'Copy link'}</button></div>
        <p>The game starts when they open it. You play {g.you ? 'Black' : 'White'}.</p>
      </section>
      <div class="how">
        <ul>{#each how as h (h)}<li>{h}</li>{/each}{#if armies}<li>White: {armies[0]}. Black: {armies[1]}.</li>{/if}</ul>
        {#if guide.length}<Guide pieces={guide} />{/if}
      </div>
    {:else if g.phase === 'setup'}
      {#if mix}<MixPanel />{:else}
      <div class="how">
        <ul data-testid="sandbox-how">{#each v.how as h (h)}<li>{h}</li>{/each}{#if armies}<li>White: {armies[0]}. Black: {armies[1]}.</li>{/if}</ul>
        {#if guide.length}<Guide pieces={guide} />{/if}
      </div>
      {/if}
      <div class="opts">
          <div class="field"><span class="label" id="sx-opp">Against</span>
            <div class="seg" role="radiogroup" aria-labelledby="sx-opp">{#each OPPS as [k, l] (k)}<button role="radio" aria-checked={opp === k} class:on={opp === k} onclick={() => (g.opp = k)} data-testid="sandbox-opp-{k}">{l}</button>{/each}</div>
          </div>
        {#if opp === 'cpu'}
          <div class="field"><span class="label" id="sx-lvl">Level</span>
            <div class="seg" role="radiogroup" aria-labelledby="sx-lvl">{#each LEVELS as [k, l] (k)}<button role="radio" aria-checked={g.level === k} class:on={g.level === k} onclick={() => (g.level = k)} data-testid="sandbox-level-{k}">{l}</button>{/each}</div>
          </div>
        {/if}
        {#if opp !== 'two'}
          <div class="field"><span class="label" id="sx-side">Play as</span>
            <div class="seg" role="radiogroup" aria-labelledby="sx-side">{#each SIDES as [k, l] (k)}<button role="radio" aria-checked={g.side === k} class:on={g.side === k} onclick={() => (g.side = k)} data-testid="sandbox-side-{k}">{l}</button>{/each}</div>
          </div>
        {/if}
        {#if g.problem}<p class="bad" role="alert" data-testid="sandbox-problem">{g.problem}</p>{/if}
        {#if netError}<p class="bad" role="alert">{netError}</p>{/if}
        <div class="go">
          {#if shuffled && opp !== 'net'}<button class="btn" onclick={() => g.reroll()} data-testid="sandbox-reroll">{@html icons.retry}New start</button>{/if}
          {#if opp === 'net'}<button class="btn primary" disabled={!!g.problem || making} onclick={invite} data-testid="sandbox-online">{@html icons.link}{making ? 'Making the game' : 'Create invite link'}</button>
          {:else}<button class="btn primary" disabled={!!g.problem} onclick={() => g.start()} data-testid="sandbox-start">{@html icons.play}Play</button>{/if}
        </div>
      </div>
    {:else}
      {#if over}
        <section class="result" data-testid="sandbox-result" aria-live="polite">
          <h3>{g.resultText}</h3>
          <p>{g.reasonText}.{#if opp === 'cpu' && g.tally(v.id)}{' '}{v.name} so far: {g.tally(v.id)}.{/if}</p>
          {#if net}
            {#if nv && nv.score[0] + nv.score[1] > 0}<p class="tabular" data-testid="sandbox-score">You {pts(nv.score[g.you])} – {pts(nv.score[them])} {g.them}</p>{/if}
            {#if nv?.offers.rematch === them}<button class="btn primary" onclick={() => net.offer('rematch', 'accept')} data-testid="sandbox-rematch">{@html icons.retry}Accept a rematch</button>
            {:else}<button class="btn primary" disabled={!here || nv?.offers.rematch === g.you} onclick={() => net.offer('rematch')} data-testid="sandbox-rematch">{@html icons.retry}{nv?.offers.rematch === g.you ? 'Rematch offered' : here ? 'Rematch' : g.them + ' left'}</button>{/if}
            <button class="btn" onclick={() => route.sandbox('')}>{@html icons.dice}All variants</button>
          {:else}
          <button class="btn primary" onclick={() => g.start()} data-testid="sandbox-again">{@html icons.retry}Play again</button>
          <div class="group">
            <button onclick={() => g.toSetup()} data-testid="sandbox-change">{@html icons.settings}Change setup</button>
            <button onclick={surprise} data-testid="sandbox-surprise">{@html icons.dice}Another one</button>
          </div>
          {/if}
        </section>
      {:else}
        {#if net && nv}
          {#if net.claimIn !== null}
            <div class="bar" role="status" data-testid="sandbox-away"><span>{g.them} left the game.{net.claimIn > 0 ? ' You can take the win in ' + net.claimIn + ' s.' : ''}</span>{#if net.claimIn === 0}<button class="btn small" onclick={() => net.send({ t: 'claim' })} data-testid="sandbox-claim">Take the win</button>{/if}</div>
          {/if}
          {#each [['draw', 'offers a draw'], ['takeback', 'asks to take back a move']] as [k, say] (k)}
            {#if nv.offers[k as 'draw' | 'takeback'] === them}
              <div class="bar" role="status" data-testid="sandbox-ask-{k}"><span>{g.them} {say}.</span><span class="yn"><button class="btn small" onclick={() => net.offer(k as 'draw', 'accept')} data-testid="sandbox-yes">Accept</button><button class="btn small" onclick={() => net.offer(k as 'draw', 'decline')}>Decline</button></span></div>
            {/if}
          {/each}
        {/if}
        {#if g.notes.length}
        <ul class="notes" data-testid="sandbox-notes" aria-live="polite">{#each g.notes as n (n)}<li>{n}</li>{/each}</ul>{/if}
      {/if}
      <div class="mvl" bind:this={list} data-testid="sandbox-moves">
        {#each rows as r (r.no)}
          <div class="mr">
            <span class="mn tabular">{r.no}</span>
            {#if r.w}{@const t = r.w}<button class="mc" class:cur={is(t)} onclick={() => goto(t.to)}>{t.text}</button>{:else}<span class="mc gap">…</span>{/if}
            {#if r.b}{@const t = r.b}<button class="mc" class:cur={is(t)} onclick={() => goto(t.to)}>{t.text}</button>{:else}<span></span>{/if}
          </div>
        {/each}
      </div>
      {#if g.error}<div class="err" role="alert">{g.error}<button class="btn small" onclick={() => void g.bot()}>Try again</button></div>{/if}
      <div class="foot">
        <div class="group nav" role="toolbar" aria-label="Moves">
          <button aria-label="First move" disabled={g.shownAt === 0} onclick={() => goto(0)}>{@html icons.first}</button>
          <button aria-label="Previous move" disabled={g.shownAt === 0} onclick={() => goto(g.shownAt - 1)}>{@html icons.prev}</button>
          <button aria-label="Next move" disabled={g.view === null} onclick={() => goto(g.shownAt + 1)}>{@html icons.next}</button>
          <button aria-label="Last move" disabled={g.view === null} onclick={() => goto(last)}>{@html icons.last}</button>
          <button class="flip" onclick={() => (g.flipped = !g.flipped)} data-testid="sandbox-flip">{@html icons.flip}Flip</button>
        </div>
        {#if !over}
          <div class="group" role="toolbar" aria-label="Game controls">
            {#if confirm}
              <button onclick={() => (confirm = false)}>Keep playing</button>
              <button class="armed" onclick={resign} data-testid="sandbox-resign">{@html icons.flag}Resign game</button>
            {:else}
              <button disabled={!g.canTakeback || nv?.offers.takeback === g.you} onclick={() => g.takeback()} data-testid="sandbox-takeback">{@html icons.undo}{nv?.offers.takeback === g.you ? 'Asked' : 'Takeback'}</button>
              {#if net}<button disabled={nv?.offers.draw === g.you} onclick={() => net.offer('draw')} data-testid="sandbox-draw">{nv?.offers.draw === g.you ? 'Offered' : 'Draw'}</button>{/if}
              <button onclick={resign} data-testid="sandbox-resign">{@html icons.flag}Resign</button>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </aside>
</div>
{/if}

<style>
  .bk { appearance: none; border: 0; background: transparent; width: 32px; height: 32px; margin-left: -8px; border-radius: 6px; display: grid; place-items: center; cursor: pointer; color: var(--t1); flex: none; }
  .bk:hover { background: var(--c2); }
  .bk :global(svg) { width: 19px; height: 19px; }
  .how { padding: 18px 18px 20px; display: grid; gap: 20px; align-content: start; flex: 1; min-height: 0; overflow-y: auto; font-size: 15px; font-weight: 500; line-height: 1.45; }
  .how ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  .gpop { max-height: 56vh; overflow-y: auto; display: grid; gap: 12px; }
  .opts { display: grid; gap: 12px; padding: 16px 18px 18px; border-top: 1px solid var(--hl); flex: none; }
  .field { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 12px; }
  .label { font-size: 14px; font-weight: 650; }
  .off { height: 100%; display: grid; place-content: center; justify-items: center; gap: 14px; font-size: 15px; }
  .bar { margin: 0; padding: 10px 16px; border-bottom: 1px solid var(--hl); display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; font-weight: 600; flex: none; }
  .yn { display: flex; gap: 8px; flex: none; }
  .invite { padding: 18px; border-bottom: 1px solid var(--hl); display: grid; gap: 12px; flex: none; font-size: 14.5px; }
  .invite h3 { font-size: 16.5px; font-weight: 650; }
  .lk { display: flex; gap: 10px; }
  .lk input { flex: 1; min-width: 0; height: var(--ctl); border-radius: var(--rc); border: 1px solid var(--div); background: var(--c2); color: var(--t1); font: 550 13.5px/1 var(--font); padding: 0 12px; }
  .bad { color: #e48a95; font-weight: 600; font-size: 13.5px; }
  .go { display: flex; gap: 12px; }
  .go .primary { flex: 1; }
  .result { padding: 18px 16px; border-bottom: 1px solid var(--hl); flex: none; display: grid; gap: 12px; }
  .result h3 { font-size: 26px; font-weight: 700; }
  .result p { font-size: 14.5px; margin-top: -6px; }
  .notes { list-style: none; margin: 0; padding: 12px 16px; border-bottom: 1px solid var(--hl); display: grid; gap: 6px; font-size: 14.5px; font-weight: 650; flex: none; }
  .notes li::first-letter { text-transform: uppercase; }
  .mvl { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px 0; }
  .mr { display: grid; grid-template-columns: 48px minmax(0, 1fr) minmax(0, 1fr); align-items: center; min-height: 34px; padding: 0 12px 0 0; }
  .mn { font-size: 14px; font-weight: 550; padding-left: 18px; }
  .mc { appearance: none; border: 0; background: transparent; justify-self: start; text-align: left; min-height: 30px; padding: 0 10px; border-radius: 6px; font-weight: 600; font-size: 14.5px; cursor: pointer; color: var(--t1); }
  .mc:hover { background: var(--c2); }
  .mc.cur { background: var(--sel-bg); color: var(--sel-fg); }
  .mc.gap { cursor: default; display: flex; align-items: center; }
  .err { margin: 6px 16px; font-weight: 550; font-size: 13.5px; display: flex; align-items: center; gap: 10px; color: #e48a95; }
  .foot { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .nav > button:not(.flip) { flex: 0.6; padding: 0; }
  .group > .armed { background: var(--wine); color: #fff; }
  .group > .armed:hover { background: var(--wine); filter: brightness(1.1); }
</style>
