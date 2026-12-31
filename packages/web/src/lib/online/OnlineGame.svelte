<script lang="ts">
  import { B } from '../base';
  /** One online game: invite while waiting, then the board, clocks, offers, quick messages, result and rematch. */
  import { onMount } from 'svelte';
  import type { Color } from '@rooq/rules';
  import { SAY } from '@rooq/online/protocol';
  import { OnlineRoom } from './room.svelte';
  import { onlineTitle } from './title.svelte';
  import OnlineBoard from './OnlineBoard.svelte';
  import PlayerRow from '../PlayerRow.svelte';
  import { icons } from '../icons';
  import { ui } from '../ui.svelte';
  import { route } from '../route.svelte';
  import { guest } from './guest.svelte';

  let { code, watch = false, onreview }: { code: string; watch?: boolean; onreview: (pgn: string, you?: Color) => void } = $props();

  // svelte-ignore state_referenced_locally
  const room = new OnlineRoom(code, watch);
  let confirmResign = $state(false);
  let confirmTimer = 0;
  let copied = $state('');
  let copyTimer = 0;
  let listEl = $state<HTMLElement>();
  let flagged = -1;

  onMount(() => {
    room.start();
    return () => { room.stop(); onlineTitle.t = 'Play online'; };
  });

  const s = $derived(room.s);
  const you = $derived(room.you);
  const opp = $derived(room.opp);
  const status = $derived(s?.status);
  const waiting = $derived(status === 'waiting');
  const over = $derived(status === 'over' || status === 'aborted');
  const top = $derived<Color>(room.orientation === 'white' ? 'black' : 'white');
  const bottom = $derived<Color>(room.orientation);
  const serverPly = $derived(s?.ucis.length ?? 0);
  const link = $derived(location.origin + B + 'online/' + code);
  const watchLink = $derived(location.origin + B + 'online/' + code + '/watch');
  const sans = $derived(room.line.sans);
  const fens = $derived(room.line.fens);
  const active = $derived(room.view ?? room.ply);
  const viewFen = $derived(fens[active] ?? fens[fens.length - 1]);
  const timed = $derived(!!s && s.tc.base > 0);
  const movesText = $derived(Math.ceil(serverPly / 2) + (Math.ceil(serverPly / 2) === 1 ? ' move' : ' moves'));
  const oppOnline = $derived(!!(opp && s?.players[opp]?.online));
  const claimLeft = $derived((room.now, room.claimLeft()));
  const firstLeft = $derived((room.now, room.firstLeft()));
  const canDraw = $derived(!!s && !!you && room.playing && serverPly >= 2 && !s.offers.draw && serverPly >= s.drawFrom[you]);
  const canTakeback = $derived(!!s && !!you && room.playing && !s.offers.takeback && (serverPly >= 2 || (serverPly === 1 && you === 'white')));

  $effect(() => {
    if (!s) return;
    const w = s.players.white?.name ?? 'White', b = s.players.black?.name ?? 'Black';
    onlineTitle.t = waiting ? 'Play a friend' : you ? 'You vs ' + (you === 'white' ? b : w) : w + ' vs ' + b;
  });

  // your clock or theirs reached zero here: ask the server to look (once a turn)
  $effect(() => {
    room.now;
    if (!s?.running) return;
    const turn: Color = s.ucis.length % 2 === 0 ? 'white' : 'black';
    if (room.remaining(turn) <= 0 && flagged !== s.ucis.length) { flagged = s.ucis.length; room.flag(); }
  });

  function fmt(ms: number): string {
    const sec = Math.max(0, ms) / 1000;
    if (sec < 10) return '0:0' + sec.toFixed(1);
    const m = Math.floor(sec / 60), r = Math.floor(sec % 60);
    return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
  }
  const secs = (ms: number) => Math.ceil(ms / 1000);

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); } catch { /* the field can still be selected by hand */ }
    copied = what;
    clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => (copied = ''), 2000);
  }

  function resign() {
    if (!confirmResign) {
      confirmResign = true;
      clearTimeout(confirmTimer);
      confirmTimer = window.setTimeout(() => (confirmResign = false), 6000);
      return;
    }
    confirmResign = false;
    room.resign();
  }

  function step(d: number) {
    const nx = Math.max(0, Math.min(room.ply, active + d));
    room.view = nx === room.ply ? null : nx;
  }
  const goto = (ply: number) => (room.view = ply >= room.ply ? null : ply);
  const flip = () => (room.orientation = room.orientation === 'white' ? 'black' : 'white');

  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { goto(0); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { goto(room.ply); e.preventDefault(); }
    else if (e.key === 'f' || e.key === 'F') flip();
    else if ((e.key === 'h' || e.key === 'H') && !waiting && s) ui.togglePanel();
  }

  const rows = $derived.by(() => {
    const out: { no: number; w?: [string, number]; b?: [string, number] }[] = [];
    sans.forEach((san, i) => {
      if (i % 2 === 0) out.push({ no: i / 2 + 1 });
      out[out.length - 1][i % 2 === 0 ? 'w' : 'b'] = [san, i + 1];
    });
    return out;
  });
  $effect(() => {
    active; rows.length;
    queueMicrotask(() => listEl?.querySelector('.mc.cur')?.scrollIntoView({ block: 'nearest' }));
  });

  const kings = $derived.by(() => {
    const out: { c: Color; x: number; y: number; score: string }[] = [];
    if (!s?.result || status !== 'over') return out;
    viewFen.split(' ')[0].split('/').forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { f += +ch; continue; }
        if (ch === 'K' || ch === 'k') {
          const c: Color = ch === 'K' ? 'white' : 'black';
          const w = s!.result!.winner;
          const fx = room.orientation === 'white' ? f : 7 - f, ry = room.orientation === 'white' ? r : 7 - r;
          out.push({ c, x: fx * 12.5, y: ry * 12.5, score: w == null ? '½' : w === c ? '1' : '0' });
        }
        f++;
      }
    });
    return out;
  });
  const score = $derived.by(() => {
    if (!s || !you || !opp) return '';
    const a = s.score[you], b = s.score[opp];
    if (a + b === 0) return '';
    const n = (x: number) => (x % 1 ? (Math.floor(x) || '') + '½' : String(x));
    return 'You ' + n(a) + ' – ' + n(b) + ' ' + room.name(opp);
  });
</script>

<svelte:window onkeydown={onKey} />

{#snippet player(c: Color)}
  {@const toMove = room.playing && room.turn === c && serverPly >= 2}
  {@const ms = room.remaining(c)}
  {@const p = s?.players[c]}
  {#snippet clock()}
    {#if timed}<span class="clock" class:on={toMove} class:low={toMove && ms < 20000} data-testid="clock-{c === you ? 'you' : c === opp ? 'opp' : c}">{fmt(ms)}</span>{/if}
  {/snippet}
  <PlayerRow
    name={p ? p.name : waiting ? 'Waiting for your friend' : '…'}
    kind={c === you ? 'me' : 'player'}
    tag={p && !p.online && !over ? (c === you ? 'Reconnecting' : 'Away') : undefined}
    color={c}
    fen={viewFen}
    right={clock}
    testid={c === you ? 'you-row' : c === opp ? 'opp-row' : 'row-' + c}
  />
{/snippet}

{#if room.conn === 'gone'}
  <div class="gone" data-testid="online-gone">
    <section class="panel">
      <h2>No game with this code</h2>
      <p>{code} is not a game on Rooq, or it ended a few days ago.</p>
      <div class="group">
        <button onclick={() => route.online('')}>{@html icons.link}Play a friend</button>
        <button onclick={() => route.go('play')}>{@html icons.bots}Play a bot</button>
      </div>
    </section>
  </div>
{:else}
<div class="gs play" class:over class:focused={ui.focus} class:bare={ui.bare} data-testid="online-game" data-status={status ?? 'connecting'}>
  <div class="gs-col">
    {@render player(top)}
    <div class="gs-board">
      <OnlineBoard {room} />
      {#each kings as k (k.c)}
        <span class="kb" class:win={k.score === '1'} class:lose={k.score === '0'} style="left: {k.x}%; top: {k.y}%" aria-hidden="true">{#if k.score === '1'}{@html icons.check}{:else if k.score === '0'}{#if s?.result?.reason === 'checkmate'}#{:else if s?.result?.reason === 'time'}{@html icons.clock}{:else}{@html icons.flag}{/if}{:else}½{/if}</span>
      {/each}
    </div>
    {@render player(bottom)}
  </div>
  {#if ui.bare}
    <button class="btn showp" onclick={() => ui.togglePanel()} data-testid="show-panel">{@html icons.expand}Show panel (H)</button>
  {:else}
  <aside class="gs-side panel" aria-label="Game">
    {#if ui.focus}
      <div class="fxbar">
        <div class="group">
          <button onclick={() => ui.exitFocus()} data-testid="focus">{@html icons.close}Leave focus (Esc)</button>
          <button onclick={() => ui.fullscreen()} data-testid="fullscreen">{@html icons.fullscreen}Full screen</button>
        </div>
      </div>
    {/if}

    {#if !s}
      <p class="note" data-testid="online-connecting">Connecting to the game</p>
    {:else if waiting}
      {#if you}
        <section class="invite" data-testid="invite">
          <h2>Invite a friend</h2>
          <div class="find">
            <input readonly value={link.replace(/^https?:\/\//, '')} aria-label="Invite link" onfocus={(e) => (e.target as HTMLInputElement).select()} data-testid="invite-link" />
            <button onclick={() => copy(link, 'link')} data-testid="copy-link">{@html icons.copy}{copied === 'link' ? 'Copied' : 'Copy link'}</button>
          </div>
          <div class="codebox">
            <span class="cl">Or give them the code</span>
            <b class="code" data-testid="invite-code">{code}</b>
            <button class="btn" onclick={() => copy(code, 'code')} data-testid="copy-code">{copied === 'code' ? 'Copied' : 'Copy code'}</button>
          </div>
          <p class="wait">Waiting for your friend · {s.tc.base ? s.tc.label : 'No clock'} · you play {you === 'white' ? 'White' : 'Black'}</p>
          <button class="btn" onclick={() => route.online('')} data-testid="invite-back">{@html icons.back}Back</button>
        </section>
      {:else}
        <p class="note">Waiting for the players to start.</p>
      {/if}
    {:else}
      {#if room.conn === 'lost'}
        <div class="bar warn" role="status" data-testid="you-reconnecting"><span>Connection lost. Reconnecting</span></div>
      {/if}
      {#if !you}
        <div class="bar" data-testid="watching"><span>You are watching. {s.watchers > 1 ? s.watchers + ' watching' : ''}</span></div>
      {/if}
      {#if room.playing && you && opp && !oppOnline}
        <div class="bar warn" role="status" data-testid="opp-away">
          {#if claimLeft !== null && claimLeft > 0}
            <span>{room.name(opp)} left the game. You can claim the win in <b class="tabular">{secs(claimLeft)}</b> s.</span>
          {:else}
            <span>{room.name(opp)} has not come back.</span>
            <div class="group">
              <button onclick={() => room.claim('win')} data-testid="claim-win">Claim the win</button>
              <button onclick={() => room.claim('draw')} data-testid="claim-draw">Call it a draw</button>
            </div>
          {/if}
        </div>
      {/if}
      {#if room.playing && firstLeft !== null && serverPly < 2}
        <div class="bar" data-testid="first-move"><span>{room.turn === you ? 'Your first move' : room.name(room.turn) + ' to make a first move'}: <b class="tabular">{secs(firstLeft)}</b> s, then the game is called off.</span></div>
      {/if}
      {#if room.playing && you && opp && s.offers.draw === opp}
        <div class="bar ask" data-testid="draw-offer">
          <span>{room.name(opp)} offers a draw.</span>
          <div class="group">
            <button onclick={() => room.act('draw', 'accept')} data-testid="draw-accept">Accept</button>
            <button onclick={() => room.act('draw', 'decline')} data-testid="draw-decline">Decline</button>
          </div>
        </div>
      {/if}
      {#if room.playing && you && opp && s.offers.takeback === opp}
        <div class="bar ask" data-testid="takeback-offer">
          <span>{room.name(opp)} asks to take back a move.</span>
          <div class="group">
            <button onclick={() => room.act('takeback', 'accept')} data-testid="takeback-accept">Accept</button>
            <button onclick={() => room.act('takeback', 'decline')} data-testid="takeback-decline">Decline</button>
          </div>
        </div>
      {/if}
      {#if room.error}<div class="bar err" role="alert">{room.error}</div>{/if}

      {#if over}
        <section class="result" data-testid="result" aria-live="polite">
          <h2>{room.resultText()}</h2>
          <p class="reason">{room.reasonText()} · {movesText} · {s.tc.base ? s.tc.label : 'No clock'}</p>
          {#if score}<p class="reason tabular" data-testid="series">{score}</p>{/if}
          {#if status === 'over'}<button class="btn primary" onclick={() => { ui.exitFocus(); onreview(room.pgn(), you ?? undefined); }} data-testid="review-game">{@html icons.review}Review this game</button>{/if}
          {#if you && opp}
            {#if s.offers.rematch === opp}
              <div class="bar ask inline" data-testid="rematch-offer">
                <span>{room.name(opp)} wants a rematch.</span>
                <div class="group">
                  <button onclick={() => room.act('rematch', 'accept')} data-testid="rematch-accept">Accept</button>
                  <button onclick={() => room.act('rematch', 'decline')} data-testid="rematch-decline">Decline</button>
                </div>
              </div>
            {:else}
              <div class="ractions group">
                <button disabled={s.offers.rematch === you || !oppOnline} onclick={() => room.act('rematch', 'offer')} data-testid="rematch">{@html icons.retry}{s.offers.rematch === you ? 'Rematch offered' : !oppOnline ? room.name(opp) + ' left' : 'Rematch'}</button>
                <button onclick={() => route.online('')} data-testid="new-game">{@html icons.link}New game</button>
              </div>
            {/if}
          {/if}
        </section>
      {/if}

      {#if you}
        <div class="say" data-testid="say">
          {#each room.said as m (m.at)}
            <p class="msg" class:mine={m.from === you}><b>{m.from === you ? 'You' : room.name(m.from)}</b>{m.text}</p>
          {/each}
          <div class="group presets" role="toolbar" aria-label="Quick messages">
            {#each ['hi', 'gl', 'gg', 'ty'] as id (id)}
              <button onclick={() => room.say(id)} data-testid="say-{id}">{SAY[id]}</button>
            {/each}
          </div>
        </div>
      {/if}
    {/if}

    <div class="mvl" bind:this={listEl} data-testid="play-moves">
      {#each rows as r (r.no)}
        <div class="mr">
          <span class="mn tabular">{r.no}</span>
          {#if r.w}<button class="mc" class:cur={active === r.w[1]} onclick={() => goto(r.w![1])}>{r.w[0]}</button>{/if}
          {#if r.b}<button class="mc" class:cur={active === r.b[1]} onclick={() => goto(r.b![1])}>{r.b[0]}</button>{:else}<span></span>{/if}
        </div>
      {/each}
    </div>

    {#if s && !waiting}
      <div class="share">
        <span class="tabular">{s.watchers ? s.watchers + ' watching' : 'Nobody watching'}</span>
        <button class="btn small ghost" onclick={() => copy(watchLink, 'watch')} data-testid="copy-watch">{@html icons.eye}{copied === 'watch' ? 'Copied' : 'Copy watch link'}</button>
      </div>
    {/if}

    {#if s && !waiting}
    <div class="foot">
      <div class="group nav" role="toolbar" aria-label="Moves">
        <button aria-label="First move" disabled={active === 0} onclick={() => goto(0)} onpointerdown={(e) => e.preventDefault()}>{@html icons.first}</button>
        <button aria-label="Previous move" disabled={active === 0} onclick={() => step(-1)} onpointerdown={(e) => e.preventDefault()}>{@html icons.prev}</button>
        <button aria-label="Next move" disabled={room.view === null} onclick={() => step(1)} onpointerdown={(e) => e.preventDefault()}>{@html icons.next}</button>
        <button aria-label="Last move" disabled={room.view === null} onclick={() => goto(room.ply)} onpointerdown={(e) => e.preventDefault()}>{@html icons.last}</button>
        <button class="wide" onclick={flip} data-testid="flip">{@html icons.flip}Flip</button>
        {#if ui.focus}<button class="wide" onclick={() => ui.togglePanel()} title="Hide this panel: the board and clocks only (H)" data-testid="hide-panel">{@html icons.collapse}Hide</button>
        {:else if !over}<button class="wide" onclick={() => ui.enterFocus()} title="Focus mode: only the board and this panel" data-testid="focus">{@html icons.focus}Focus</button>{/if}
      </div>
      {#if room.playing && you}
        {#if confirmResign}
          <div class="group acts" role="toolbar" aria-label="Resign">
            <button onclick={() => (confirmResign = false)} data-testid="resign-cancel">Keep playing</button>
            <button class="armed" onclick={resign} data-testid="resign">{@html icons.flag}Resign game</button>
          </div>
        {:else}
          <div class="group acts" role="toolbar" aria-label="Game controls">
            <button disabled={!canDraw} onclick={() => room.act('draw', 'offer')} data-testid="offer-draw">½ {s?.offers.draw === you ? 'Draw offered' : 'Offer draw'}</button>
            <button disabled={!canTakeback} onclick={() => room.act('takeback', 'offer')} data-testid="takeback">{@html icons.undo}{s?.offers.takeback === you ? 'Asked' : 'Takeback'}</button>
            {#if serverPly >= 2}
              <button onclick={resign} data-testid="resign">{@html icons.flag}Resign</button>
            {:else}
              <button onclick={() => room.abort()} data-testid="abort" title="Call the game off. It is not saved.">{@html icons.close}Abort</button>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
    {/if}
  </aside>
  {/if}
</div>
{/if}

<style>
  .gone { height: 100%; display: grid; place-items: start center; padding: 48px 24px; }
  .gone .panel { width: min(560px, 100%); padding: 24px; display: grid; gap: 14px; }
  .gone h2 { font-size: 22px; font-weight: 700; }
  .gone p { font-size: 15px; font-weight: 550; }
  .gone .group > button { flex: 1; }
  .fxbar { padding: 12px; border-bottom: 1px solid var(--hl); flex: none; }
  .fxbar .group > button { flex: 1; }
  .note { padding: 16px; font-weight: 600; font-size: 14.5px; border-bottom: 1px solid var(--hl); }
  .invite { padding: 18px 16px; display: grid; gap: 12px; border-bottom: 1px solid var(--hl); flex: none; }
  .invite h2 { font-size: 22px; font-weight: 700; }
  .invite p { font-size: 14.5px; font-weight: 550; line-height: 1.45; }
  .find { display: flex; height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; background: var(--c2); }
  .find input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--t1); font: 550 14px/1 var(--font); padding: 0 12px; outline: none; }
  .find button { appearance: none; border: 0; border-left: 1px solid var(--div); background: var(--c2); color: var(--t1); padding: 0 14px; display: inline-flex; align-items: center; gap: 8px; font: 650 14px/1 var(--font); cursor: pointer; white-space: nowrap; }
  .find button:hover { background: var(--c3); }
  .find button :global(svg) { width: 17px; height: 17px; }
  .codebox { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 12px; }
  .cl { font-size: 13.5px; font-weight: 650; grid-column: 1 / -1; }
  .code { font: 700 30px/1.1 var(--mono); letter-spacing: 0.14em; color: var(--acc); }
  .wait { color: var(--t1); }
  .invite > .btn { justify-self: start; }
  .bar { padding: 10px 16px; border-bottom: 1px solid var(--hl); display: grid; gap: 10px; font-size: 14px; font-weight: 600; line-height: 1.4; flex: none; }
  .bar .group > button { flex: 1; }
  .bar.warn { background: var(--wineT); }
  .bar.ask { background: var(--accT); }
  .bar.err { color: #e48a95; }
  .bar.inline { padding: 0; border: 0; background: transparent; }
  .result { padding: 18px 16px; border-bottom: 1px solid var(--hl); flex: none; display: grid; gap: 12px; }
  .result h2 { font-size: 26px; font-weight: 700; }
  .reason { color: var(--t1); font-size: 14.5px; margin-top: -6px; }
  .ractions > button { flex: 1; }
  .say { padding: 12px 16px; border-bottom: 1px solid var(--hl); display: grid; gap: 8px; flex: none; }
  .msg { display: flex; gap: 8px; align-items: baseline; font-size: 14px; font-weight: 550; background: var(--c2); border-radius: 4px 12px 12px 12px; padding: 7px 12px; justify-self: start; }
  .msg.mine { justify-self: end; border-radius: 12px 4px 12px 12px; }
  .msg b { font-weight: 700; }
  .presets > button { flex: 1; padding: 0 6px; font-size: 13.5px; }
  .mvl { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px 0; display: flex; flex-direction: column; }
  .mr { display: grid; grid-template-columns: 52px 104px 104px; align-items: center; height: 34px; padding: 0 12px 0 0; flex: none; }
  .mn { color: var(--t1); font-size: 14px; font-weight: 550; padding-left: 18px; }
  .mc { appearance: none; border: 0; background: transparent; justify-self: start; text-align: left; height: 30px; padding: 0 10px; border-radius: 6px; font-weight: 600; font-size: 14.5px; cursor: pointer; color: var(--t1); }
  .mc:hover { background: var(--c2); }
  .mc.cur { background: var(--sel-bg); color: var(--sel-fg); }
  .share { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px 8px 16px; border-top: 1px solid var(--hl); font-size: 13.5px; font-weight: 600; flex: none; }
  .share .btn { color: var(--t1); }
  .foot { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .foot .group > button { flex: 1; padding: 0 8px; }
  .nav > button:not(.wide) { flex: 0.6; }
  .acts > .armed { background: var(--acc); color: var(--accOn); }
  .gs-board .kb { position: absolute; z-index: 5; width: 26px; height: 26px; margin: 2px 0 0 calc(12.5% - 28px); border-radius: 50%; display: grid; place-items: center; font: 800 15px/1 var(--font); background: var(--t1); color: var(--c0); box-shadow: 0 0 0 2px var(--c0); pointer-events: none; }
  .gs-board .kb :global(svg) { width: 16px; height: 16px; stroke-width: 2.4; }
  .gs-board .kb.win { background: var(--acc); color: var(--accOn); }
  .gs-board .kb.lose { background: var(--c0); color: var(--t1); box-shadow: 0 0 0 2px var(--t1); }
  .focused { align-items: center; }
</style>
