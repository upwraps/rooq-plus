<script lang="ts">
  import { onMount } from 'svelte';
  import { analysis as an } from './analysis.svelte';
  import { route } from './route.svelte';
  import { play } from './play-state.svelte';
  import { brain } from './brain.svelte';
  import PlayBoard from './PlayBoard.svelte';
  import PlayerRow from './PlayerRow.svelte';
  import Avatar from './Avatar.svelte';
  import { icons } from './icons';
  import { settings } from './settings.svelte';
  import { history } from './history.svelte';
  import { ui } from './ui.svelte';
  import { bandText, strengthText } from './engines';
  import { loadOpenings, openingName } from './openings';
  import type { OpeningBook } from '@rooq/review';
  import type { Color } from '@rooq/rules';

  let { onreview }: { onreview: (pgn: string, you: Color) => void } = $props();

  let confirmResign = $state(false);
  let confirmTimer = 0;
  let listEl = $state<HTMLElement>();
  let book = $state.raw<OpeningBook | null>(null);

  onMount(() => { void loadOpenings().then((b) => (book = b)); });

  const bot = $derived<Color>(play.you === 'white' ? 'black' : 'white');
  const top = $derived<Color>(play.orientation === 'white' ? 'black' : 'white');
  const bottom = $derived<Color>(play.orientation);
  const over = $derived(play.phase === 'over');
  /** your record against this opponent, from the games kept on this device */
  const record = $derived.by(() => {
    const gs = history.games.filter((g) => g.oppName === play.persona.name);
    if (!gs.length) return '';
    const w = gs.filter((g) => g.outcome === 'win').length, l = gs.filter((g) => g.outcome === 'loss').length;
    return w + ' won, ' + l + ' lost, ' + (gs.length - w - l) + ' drawn';
  });
  /** captures each side made, from the moves */
  const caps = $derived.by(() => {
    let you = 0, them = 0;
    play.sans.forEach((s, i) => { if (s.includes('x')) { if ((i % 2 === 0) === ((play.startFen.split(' ')[1] === 'b' ? 'black' : 'white') === play.you)) you++; else them++; } });
    return { you, them };
  });
  const viewFen = $derived(play.view === null ? play.fen : play.fens[play.view]);
  const opening = $derived(play.standardStart ? openingName(book, play.fens.slice(0, (play.view ?? play.ply) + 1)) : '');

  /** what the bot says: hello, check, and a word at the end */
  const chat = $derived.by(() => {
    if (play.engine) return '';
    const p = play.persona;
    if (over && play.result) {
      const r = play.result;
      if (r.reason === 'botresign') return 'I resign. Well played.';
      if (r.winner === null) return 'A draw, then. Good game.';
      return r.winner === play.you ? 'Well played.' : 'Good game.';
    }
    const last = play.sans.at(-1);
    if (last && play.turn === play.you && /\+$/.test(last)) return 'Check.';
    return {
      steady: `Hi, I'm ${p.name}. Good luck.`,
      aggressive: `I'm ${p.name}. I'm coming for your king.`,
      solid: `I'm ${p.name}. Let's take it slow.`,
      trappy: `I'm ${p.name}. Watch your pieces.`,
    }[p.temperament];
  });

  function fmt(ms: number): string {
    const s = Math.max(0, ms) / 1000;
    if (s < 10) return '0:0' + s.toFixed(1);
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
  }

  function resign() {
    if (!confirmResign) {
      confirmResign = true;
      clearTimeout(confirmTimer);
      confirmTimer = window.setTimeout(() => (confirmResign = false), 6000);
      return;
    }
    confirmResign = false;
    play.resign();
  }

  function step(d: number) {
    const cur = play.view ?? play.ply;
    const nx = Math.max(0, Math.min(play.ply, cur + d));
    play.view = nx === play.ply ? null : nx;
  }
  const goto = (ply: number) => (play.view = ply >= play.ply ? null : ply);
  const flip = () => (play.orientation = play.orientation === 'white' ? 'black' : 'white');

  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { goto(0); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { goto(play.ply); e.preventDefault(); }
    else if (e.key === 'f' || e.key === 'F') flip();
    else if (e.key === 'h' || e.key === 'H') ui.togglePanel();
    else if (e.key === 'Escape' && ui.focus) { ui.exitFocus(); e.preventDefault(); }
  }

  const rows = $derived.by(() => {
    const out: { no: number; w?: [string, number]; b?: [string, number] }[] = [];
    const startBlack = play.gameStart.split(' ')[1] === 'b';
    const startNo = +(play.gameStart.split(' ')[5] ?? 1);
    play.sans.forEach((s, i) => {
      const abs = i + (startBlack ? 1 : 0);
      const no = startNo + Math.floor(abs / 2);
      if (abs % 2 === 0 || !out.length) out.push({ no });
      out[out.length - 1][abs % 2 === 0 ? 'w' : 'b'] = [s, i + 1];
    });
    return out;
  });
  const active = $derived(play.view ?? play.ply);
  const movesText = $derived(Math.ceil(play.ply / 2) + (Math.ceil(play.ply / 2) === 1 ? ' move' : ' moves'));
  const loadingBot = $derived(!play.engine && brain.state === 'loading' && play.phase === 'playing');
  const hintShown = $derived(!!play.hint && play.hint.fen === play.fen && play.view === null);
  const hintDone = $derived(hintShown && play.hintFull);
  /** king squares as board percentages, for the result badges */
  const kings = $derived.by(() => {
    const out: { c: Color; x: number; y: number; score: string }[] = [];
    const rows = play.fen.split(' ')[0].split('/');
    rows.forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { f += +ch; continue; }
        if (ch === 'K' || ch === 'k') {
          const c: Color = ch === 'K' ? 'white' : 'black';
          const w = play.result?.winner;
          const fx = play.orientation === 'white' ? f : 7 - f, ry = play.orientation === 'white' ? r : 7 - r;
          out.push({ c, x: fx * 12.5, y: ry * 12.5, score: w == null ? '½' : w === c ? '1' : '0' });
        }
        f++;
      }
    });
    return out;
  });
  const yourTurn = $derived(play.phase === 'playing' && play.turn === play.you && play.view === null);

  $effect(() => {
    active;
    rows.length;
    queueMicrotask(() => listEl?.querySelector('.mc.cur')?.scrollIntoView({ block: 'nearest' }));
  });
  /** the bot failed: the game so far goes to the analysis board (the game itself is called off, it was not your doing) */
  function analyseHere() {
    const pgn = play.pgn();
    play.abort();
    if (an.load(pgn).ok) { an.last(); route.go('analysis'); }
  }
</script>

<svelte:window onkeydown={onKey} />

{#snippet player(c: Color)}
  {@const isBot = c === bot}
  {@const toMove = play.phase === 'playing' && play.turn === c}
  {@const ms = play.remaining(c)}
  {#snippet clock()}
    {#if play.timed}
      <span class="clock" class:on={toMove} class:low={toMove && ms < 20000} data-testid="clock-{isBot ? 'bot' : 'you'}">{fmt(ms)}</span>
    {/if}
  {/snippet}
  {#if isBot}
    <PlayerRow name={play.persona.name} rating={play.engine ? strengthText(play.gameCpu) : bandText(play.persona)} kind={play.engine ? 'engine' : 'bot'} botId={play.persona.id} band={play.persona.band} color={c} fen={viewFen} base={play.gameStart} right={clock} testid="bot-row" thinking={play.thinking} />
  {:else}
    <PlayerRow name={settings.displayName} kind="me" color={c} fen={viewFen} base={play.gameStart} right={clock} testid="you-row" />
  {/if}
{/snippet}

<div class="gs play" class:over class:focused={ui.focus} class:bare={ui.bare}>
  <div class="gs-col">
    {@render player(top)}
    <div class="gs-board">
      <PlayBoard />
      {#if over && play.result}
        <!-- the result on the board: a badge on each king (1 and 0, or ½ each) -->
        {#each kings as k (k.c)}
          <span class="kb" class:win={k.score === '1'} class:lose={k.score === '0'} style="left: {k.x}%; top: {k.y}%" aria-hidden="true">{#if k.score === '1'}{@html icons.check}{:else if k.score === '0'}{#if play.result?.reason === 'checkmate'}#{:else if play.result?.reason === 'time'}{@html icons.clock}{:else}{@html icons.flag}{/if}{:else}½{/if}</span>
        {/each}
      {/if}
    </div>
    {@render player(bottom)}
  </div>
  {#if ui.bare}
    <!-- the panel hidden: the board and clocks only; the same button or H brings it back -->
    <button class="btn showp" onclick={() => ui.togglePanel()} data-testid="show-panel">{@html icons.expand}Show panel (H)</button>
  {:else}
  <aside class="gs-side panel" aria-label="Game">
    {#if ui.focus}
      <!-- in focus mode the way out is always in sight -->
      <div class="fxbar">
        <div class="group">
          <button onclick={() => ui.exitFocus()} data-testid="focus">{@html icons.close}Leave focus (Esc)</button>
          <button onclick={() => ui.fullscreen()} data-testid="fullscreen">{@html icons.fullscreen}Full screen</button>
        </div>
      </div>
    {/if}
    {#if over}
      <section class="result" data-testid="result" aria-live="polite">
        <h2>{play.resultText()}</h2>
        <p class="reason">{play.reasonText()} · {movesText} · {play.timed ? play.tc.label : 'No clock'}</p>
        {#if caps.you || caps.them}<p class="reason tabular">You took {caps.you} {caps.you === 1 ? 'piece' : 'pieces'}, {play.persona.name} took {caps.them}.</p>{/if}
        {#if record}<p class="reason tabular">Against {play.persona.name}: {record}</p>{/if}
        <button class="btn primary" onclick={() => { ui.exitFocus(); onreview(play.pgn(), play.you); }} data-testid="review-game">{@html icons.review}Review this game</button>
        <div class="ractions group">
          <button onclick={() => play.start()} data-testid="rematch">{@html icons.retry}Rematch {play.persona.name}</button>
          <button onclick={() => play.newGame()} data-testid="new-game">{@html icons.bots}Pick an opponent</button>
        </div>
      </section>
    {/if}
    {#if loadingBot && brain.progress < 1}
      <p class="chat tabular" data-testid="bot-loading">{play.persona.name} is getting ready · {Math.round(brain.progress * 100)}%</p>
    {:else if chat}
      <div class="chat" data-testid="bot-chat">
        {#if play.engine}<Avatar name="CPU" kind="engine" size={28} />{:else}<Avatar name={play.persona.name} id={play.persona.id} band={play.persona.band} size={28} />{/if}
        <p>{chat}</p>
      </div>
    {/if}
    {#if opening || !play.standardStart}<div class="opening" data-testid="play-opening">{opening || 'From a position'}</div>{/if}
    {#if !rows.length && !over}
      <p class="facts tabular" data-testid="game-facts">{record ? 'Against ' + play.persona.name + ': ' + record + '.' : 'Your first game against ' + play.persona.name + '.'}</p>
    {/if}
    <div class="mvl" bind:this={listEl} data-testid="play-moves">
      {#each rows as r (r.no)}
        <div class="mr">
          <span class="mn tabular">{r.no}</span>
          {#if r.w}<button class="mc" class:cur={active === r.w[1]} onclick={() => goto(r.w![1])}>{r.w[0]}</button>{:else}<span class="mc gap">…</span>{/if}
          {#if r.b}<button class="mc" class:cur={active === r.b[1]} onclick={() => goto(r.b![1])}>{r.b[0]}</button>{:else}<span></span>{/if}
        </div>
      {/each}
    </div>
    {#if play.error}
      <div class="note err" role="alert" data-testid="bot-error">{play.error} <button class="btn small" onclick={() => play.retryBot()}>Try again</button><button class="btn small" onclick={analyseHere} data-testid="bot-error-analyse">Open in analysis</button></div>
    {/if}
    <div class="foot">
      <div class="group nav" role="toolbar" aria-label="Moves">
        <button aria-label="First move" disabled={active === 0} onclick={() => goto(0)} onpointerdown={(e) => e.preventDefault()}>{@html icons.first}</button>
        <button aria-label="Previous move" disabled={active === 0} onclick={() => step(-1)} onpointerdown={(e) => e.preventDefault()}>{@html icons.prev}</button>
        <button aria-label="Next move" disabled={play.view === null} onclick={() => step(1)} onpointerdown={(e) => e.preventDefault()}>{@html icons.next}</button>
        <button aria-label="Last move" disabled={play.view === null} onclick={() => goto(play.ply)} onpointerdown={(e) => e.preventDefault()}>{@html icons.last}</button>
        <button class="flip" onclick={flip} data-testid="flip">{@html icons.flip}Flip</button>
        {#if ui.focus}<button class="flip" onclick={() => ui.togglePanel()} title="Hide this panel: the board and clocks only (H)" data-testid="hide-panel">{@html icons.collapse}Hide</button>
        {:else if !over}<button class="flip" onclick={() => ui.enterFocus()} title="Focus mode: only the board and this panel" data-testid="focus">{@html icons.focus}Focus</button>{/if}
      </div>
      {#if !over}
        {#if confirmResign}
          <div class="group acts" role="toolbar" aria-label="Resign">
            <button onclick={() => (confirmResign = false)} data-testid="resign-cancel">Keep playing</button>
            <button class="armed" onclick={resign} data-testid="resign">{@html icons.flag}Resign game</button>
          </div>
        {:else}
          <div class="group acts" role="toolbar" aria-label="Game controls">
            <button disabled={!yourTurn || play.hinting || hintDone} onclick={() => play.showHint()} data-testid="hint">{@html icons.hint}{hintDone ? 'Move shown' : hintShown ? 'Show move' : 'Hint'}</button>
            <button disabled={!play.canTakeback()} onclick={() => play.takeback()} data-testid="takeback">{@html icons.undo}Takeback</button>
            {#if play.youMoved}
              <button onclick={resign} data-testid="resign">{@html icons.flag}Resign</button>
            {:else}
              <button onclick={() => play.abort()} data-testid="abort" title="Cancel this game. It is not saved.">{@html icons.close}Abort</button>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
  </aside>
  {/if}
</div>

<style>
  .fxbar { padding: 12px; border-bottom: 1px solid var(--hl); flex: none; }
  .fxbar .group > button { flex: 1; }
  /* the bot speaks: its avatar and a bubble */
  .chat { margin: 0; padding: 12px 16px; display: flex; align-items: flex-start; gap: 10px; border-bottom: 1px solid var(--hl); flex: none; font-size: 14px; font-weight: 550; color: var(--t1); }
  .chat p { margin: 0; background: var(--c2); border-radius: 4px 12px 12px 12px; padding: 8px 12px; line-height: 1.4; }
  .opening { padding: 10px 16px; font-size: 14px; font-weight: 650; color: var(--t1); flex: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-bottom: 1px solid var(--hl); }
  .mvl { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px 0; display: flex; flex-direction: column; }
  .mr { display: grid; grid-template-columns: 52px 104px 104px; align-items: center; height: 34px; padding: 0 12px 0 0; flex: none; }
  .mn { color: var(--t1); font-size: 14px; font-weight: 550; padding-left: 18px; }
  .mc { appearance: none; border: 0; background: transparent; justify-self: start; text-align: left; height: 30px; padding: 0 10px; border-radius: 6px; font-weight: 600; font-size: 14.5px; cursor: pointer; color: var(--t1); }
  .mc:hover { background: var(--c2); }
  .mc.cur { background: var(--sel-bg); color: var(--sel-fg); }
  .mc.gap { cursor: default; display: flex; align-items: center; }
  .note { margin: 6px 16px; font-weight: 550; font-size: 13.5px; display: flex; align-items: center; gap: 10px; }
  .note.err { color: #e48a95; }
  .result { padding: 18px 16px; border-bottom: 1px solid var(--hl); flex: none; display: grid; gap: 12px; }
  .result h2 { font-size: 26px; font-weight: 700; }
  .reason { color: var(--t1); font-size: 14.5px; margin-top: -6px; }
  .ractions > button { flex: 1; }
  .foot { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .foot .group > button { flex: 1; padding: 0 8px; }
  .nav > button:not(.flip) { flex: 0.6; }
  /* the destructive choice never wears the accent */
  .acts > .armed { background: var(--wine); color: #fff; }
  .acts > .armed:hover { background: var(--wine); filter: brightness(1.1); }
  .gs-board .kb { position: absolute; z-index: 5; width: 26px; height: 26px; margin: 2px 0 0 calc(12.5% - 28px); border-radius: 50%; display: grid; place-items: center; font: 800 15px/1 var(--font); background: var(--t1); color: var(--c0); box-shadow: 0 0 0 2px var(--c0); pointer-events: none; }
  .gs-board .kb :global(svg) { width: 16px; height: 16px; stroke-width: 2.4; }
  .gs-board .kb.win { background: var(--acc); color: var(--accOn); }
  .gs-board .kb.lose { background: var(--c0); color: var(--t1); box-shadow: 0 0 0 2px var(--t1); }
  .focused { align-items: center; }
  .facts { margin: 0; padding: 12px 16px; border-bottom: 1px solid var(--hl); flex: none; font-size: 14.5px; font-weight: 550; }
</style>
