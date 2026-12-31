<script lang="ts">
  import { B } from '../base';
  /** /online: play a friend (an invite link) or quick pair (the public lobby). Guests only, no accounts yet. */
  import { onMount } from 'svelte';
  import { STANDARD_FEN } from '@rooq/rules';
  import { SEEK_TCS, TCS, readCode } from '@rooq/online/protocol';
  import { guest } from './guest.svelte';
  import { lobby, createGame, peek } from './lobby.svelte';
  import { route } from '../route.svelte';
  import PlayerRow from '../PlayerRow.svelte';
  import StaticBoard from '../StaticBoard.svelte';
  import TimePicker from '../TimePicker.svelte';
  import { icons } from '../icons';

  const SETUP = 'rooq.online.setup.v1';
  let saved: { tc?: string; side?: string } = {};
  try { saved = JSON.parse(localStorage.getItem(SETUP) ?? '{}') ?? {}; } catch { /* none */ }

  let tab = $state<'friend' | 'quick'>(route.hash === 'quick' ? 'quick' : 'friend');
  let tc = $state(TCS.some((t) => t.id === saved.tc) ? saved.tc! : '10+0');
  let side = $state(saved.side === 'white' || saved.side === 'black' ? saved.side : 'random');
  let name = $state(guest.name);
  let busy = $state(false);
  let error = $state('');
  let codeIn = $state('');
  let codeErr = $state('');

  const keep = () => { try { localStorage.setItem(SETUP, JSON.stringify({ tc, side })); } catch { /* full */ } };
  const tcOf = (id: string) => TCS.find((t) => t.id === id)!;
  const base = $derived(tcOf(tc).base);
  const clockText = $derived(Math.floor(base / 60) + ':' + String(base % 60).padStart(2, '0'));
  const mine = $derived(side === 'black' ? 'black' : 'white');
  const speed = (id: string) => { const t = tcOf(id), e = t.base + 40 * t.inc; return e < 180 ? 'Bullet' : e < 480 ? 'Blitz' : e < 1500 ? 'Rapid' : 'Classical'; };
  const others = $derived(Object.values(lobby.seeks).reduce((a, b) => a + b, 0));
  const alone = $derived(lobby.conn === 'open' && lobby.online <= 1 && !others);
  const plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's');

  onMount(() => {
    lobby.open((code) => route.online(code));
    return () => lobby.close();
  });
  $effect(() => { route.hash; tab = route.hash === 'quick' ? 'quick' : 'friend'; });

  function setTab(t: 'friend' | 'quick') {
    tab = t;
    history.replaceState(null, '', B + 'online' + (t === 'quick' ? '#quick' : ''));
  }
  function saveName() {
    guest.setName(name);
    name = guest.name;
  }
  async function create() {
    saveName();
    busy = true;
    error = '';
    const r = await createGame(tc, side);
    busy = false;
    if (r.code) route.online(r.code);
    else error = r.error ?? '';
  }
  async function join(e: SubmitEvent) {
    e.preventDefault();
    codeErr = '';
    const c = readCode(codeIn);
    if (!c) { codeErr = 'A code is 6 letters and digits.'; return; }
    saveName();
    const p = await peek(c);
    if (!p) { codeErr = 'No game with this code.'; return; }
    route.online(c);
  }
</script>

{#snippet clock()}
  {#if base}<span class="clock tabular">{clockText}</span>{/if}
{/snippet}

<div class="gs setup" data-testid="online-hub">
  <div class="gs-col">
    <PlayerRow name={tab === 'friend' ? 'Your friend' : 'Opponent'} kind="player" color={mine === 'white' ? 'black' : 'white'} right={tab === 'friend' ? clock : undefined} />
    <div class="gs-board"><StaticBoard fen={STANDARD_FEN} orientation={tab === 'friend' ? mine : 'white'} /></div>
    <PlayerRow name={guest.name} kind="me" color={tab === 'friend' ? mine : 'white'} right={tab === 'friend' ? clock : undefined} />
  </div>
  <section class="gs-side panel op" aria-label="Play online">
    <div class="tabs">
      <div class="seg" role="tablist" aria-label="Play online">
        <button role="tab" aria-selected={tab === 'quick'} class:on={tab === 'quick'} onclick={() => setTab('quick')} data-testid="tab-quick">{@html icons.user}Online</button>
        <button role="tab" aria-selected={tab === 'friend'} class:on={tab === 'friend'} onclick={() => setTab('friend')} data-testid="tab-friend">{@html icons.link}Friend</button>
        <button role="tab" aria-selected="false" onclick={() => route.go('play')} data-testid="tab-bot">{@html icons.bots}Bot</button>
      </div>
    </div>

    <div class="field me">
      <label class="label" for="guest-name">Your name</label>
      <input id="guest-name" class="inp" bind:value={name} onchange={saveName} onblur={saveName} maxlength="20" autocomplete="off" spellcheck="false" data-testid="guest-name" />
    </div>

    {#if tab === 'friend'}
      <div class="body">
        <div class="field">
          <span class="label" id="oside">Play as</span>
          <div class="seg" role="radiogroup" aria-labelledby="oside">
            {#each [['white', 'White'], ['random', 'Random'], ['black', 'Black']] as [v, l] (v)}
              <button role="radio" aria-checked={side === v} class:on={side === v} onclick={() => { side = v; keep(); }} data-testid="online-side-{v}">{l}</button>
            {/each}
          </div>
        </div>
        <div class="field">
          <span class="label">Time</span>
          <TimePicker prefix="online-tc" down value={tc} onpick={(id) => { tc = id; keep(); }} />
        </div>
        <button class="btn primary" disabled={busy} onclick={create} data-testid="create-invite">{@html icons.link}{busy ? 'Making the link' : 'Create invite link'}</button>
        {#if error}<p class="err" role="alert">{error}</p>{/if}
      </div>
      <form class="codef" onsubmit={join}>
        <label class="label" for="code-in">Code</label>
        <div class="find">
          <input id="code-in" bind:value={codeIn} placeholder="K7QF2M" maxlength="80" autocapitalize="characters" autocomplete="off" spellcheck="false" data-testid="code-input" />
          <button type="submit" data-testid="code-join">Join</button>
        </div>
        {#if codeErr}<p class="err" role="alert">{codeErr}</p>{/if}
      </form>
    {:else}
      <div class="body">
        <p class="line tabular" data-testid="online-count">
          {#if lobby.conn === 'failed'}Could not reach the game server.
          {:else if lobby.conn !== 'open'}Connecting
          {:else if lobby.online <= 1}Only you are here right now.
          {:else}{plural(lobby.online, 'person').replace('persons', 'people')} online · {plural(lobby.games, 'game')} on{/if}
        </p>
        {#if lobby.conn === 'failed'}
          <button class="btn" onclick={() => lobby.retry()}>{@html icons.retry}Try again</button>
        {:else}
          <div class="tcs" role="group" aria-label="Time controls">
            {#each SEEK_TCS as id (id)}
              {@const n = lobby.seeks[id] ?? 0}
              <button class="tcb" aria-pressed={lobby.mine === id} class:on={lobby.mine === id} disabled={lobby.conn !== 'open'} onclick={() => lobby.seek(id)} data-testid="seek-{id}">
                <b class="tabular">{tcOf(id).label}</b>
                <small>{n ? n + ' waiting' : speed(id)}</small>
              </button>
            {/each}
          </div>
          {#if lobby.mine}
            <div class="seeking" data-testid="seeking">
              <span>Looking for someone to play {tcOf(lobby.mine).label}</span>
              <button class="btn" onclick={() => lobby.cancel()} data-testid="seek-cancel">Cancel</button>
            </div>
          {:else if alone || (lobby.conn === 'open' && !others)}
            <div class="empty" data-testid="nobody">
              <p>Nobody is waiting for a game right now.</p>
              <div class="group">
                <button onclick={() => setTab('friend')} data-testid="nobody-friend">{@html icons.link}Invite a friend</button>
                <button onclick={() => route.go('play')} data-testid="nobody-bot">{@html icons.bots}Play a bot</button>
              </div>
            </div>
          {/if}
        {/if}
      </div>
    {/if}
  </section>
</div>

<style>
  .op { display: flex; flex-direction: column; overflow: hidden; }
  .tabs { padding: 14px 16px; border-bottom: 1px solid var(--hl); flex: none; }
  .tabs .seg button { flex: 1; }
  .body { display: grid; gap: 12px; padding: 16px 18px; align-content: start; flex: 1; min-height: 0; overflow-y: auto; }
  .line { font-size: 14.5px; line-height: 1.45; font-weight: 550; text-wrap: pretty; }
  .field { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 12px; position: relative; }
  .field :global(.tp) { position: static; }
  .me { padding: 14px 18px; border-bottom: 1px solid var(--hl); flex: none; }
  .label { font-size: 14px; font-weight: 650; color: var(--t1); }
  .inp { height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); background: var(--c2); color: var(--t1); font: 600 14.5px/1 var(--font); padding: 0 12px; outline: none; min-width: 0; }
  .inp:focus { border-color: var(--accR); }
  .body > .btn { width: 100%; }
  .err { color: #e48a95; font-weight: 600; font-size: 13.5px; }
  .codef { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 8px 12px; padding: 14px 18px 18px; border-top: 1px solid var(--hl); flex: none; }
  .codef .err { grid-column: 2; }
  .find { display: flex; height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; background: var(--c2); }
  .find:focus-within { border-color: var(--accR); }
  .find input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--t1); font: 650 15px/1 var(--mono); letter-spacing: 0.08em; padding: 0 12px; outline: none; text-transform: uppercase; }
  .find input::placeholder { color: var(--ph); }
  .find button { appearance: none; border: 0; border-left: 1px solid var(--div); background: var(--c2); color: var(--t1); padding: 0 18px; font: 650 14px/1 var(--font); cursor: pointer; }
  .find button:hover { background: var(--c3); }
  /* the clocks: one shape, cells divided by 1 px lines */
  .tcs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .tcb { appearance: none; border: 0; background: var(--c2); color: var(--t1); height: 58px; display: grid; align-content: center; justify-items: start; gap: 3px; padding: 0 14px; cursor: pointer; font: inherit; text-align: left; }
  .tcb:hover:not(:disabled) { background: var(--c3); }
  .tcb b { font-size: 16px; font-weight: 700; }
  .tcb small { font-size: 13px; font-weight: 600; }
  .tcb.on { background: var(--sel-bg); color: var(--sel-fg); }
  .tcb:disabled { cursor: default; }
  .tcb:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .seeking { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-weight: 600; font-size: 14.5px; }
  .empty { display: grid; gap: 12px; }
  .empty p { font-size: 14.5px; line-height: 1.45; font-weight: 550; }
  .empty .group > button { flex: 1; }
</style>
