<script lang="ts">
  import { onMount } from 'svelte';
  import PuzzleBoard from './PuzzleBoard.svelte';
  import { Solver } from './solver.svelte';
  import { ladder, type Puzzle } from './data';
  import { progress, type RunMode } from './progress.svelte';
  import { missedPuzzle } from '../loop/cards';
  import { motifOf } from './explain';
  import StaticBoard from '../StaticBoard.svelte';
  import PlayerRow from '../PlayerRow.svelte';
  import { STANDARD_FEN } from '@rooq/rules';
  import Avatar from '../Avatar.svelte';
  import { analyse } from './analyse';
  import { clockText } from './util';
  import { playSound } from '../sound';
  import { icons } from '../icons';

  type Kind = 'storm' | 'survival' | 'streak';
  let { kind, onback }: { kind: Kind; onback: () => void } = $props();

  const START: Record<Kind, [number, number]> = { storm: [800, 32], survival: [800, 40], streak: [1000, 30] };
  const TITLE: Record<Kind, string> = { storm: 'Puzzle Storm', survival: 'Survival', streak: 'Streak' };
  const ICON: Record<Kind, string> = { storm: icons.storm, survival: icons.survival, streak: icons.streak };
  const LINE: Record<Kind, string> = {
    storm: 'As many as you can before the clock runs out.',
    survival: 'Puzzles get harder. Three misses and it ends.',
    streak: 'Puzzles get harder. One miss and it ends.',
  };
  /** the rules as short rows, icon and line */
  const RULES: Record<Kind, [string, string][]> = {
    storm: [[icons.clock, '3 or 5 minutes on the clock'], [icons.cross, 'A wrong move takes 10 s off'], [icons.add, '5 right moves in a row add 3 s, more after']],
    survival: [[icons.survival, 'Three lives, no clock'], [icons.cross, 'A wrong move costs a life'], [icons.arrow, 'Each puzzle a little harder']],
    streak: [[icons.streak, 'One wrong move ends the run'], [icons.next, 'You can skip one puzzle'], [icons.arrow, 'Each puzzle a little harder']],
  };
  /** storm bonus: right moves in a row -> seconds added */
  const BONUS: [number, number][] = [[5, 3], [12, 5], [20, 7], [30, 10]];
  const bonusAt = (c: number) => (c >= 30 && c % 10 === 0 ? 10 : BONUS.find(([n]) => n === c)?.[1] ?? 0);
  const nextBonus = (c: number) => (c < 30 ? BONUS.find(([n]) => n > c)! : [Math.floor(c / 10) * 10 + 10, 10]);
  const prevBonus = (c: number) => (c < 5 ? 0 : c < 30 ? [...BONUS].reverse().find(([n]) => n <= c)![0] : Math.floor(c / 10) * 10);

  const s = new Solver();
  s.onWrong = 'report';
  s.replyMs = 220;
  let phase = $state<'ready' | 'count' | 'run' | 'over'>('ready');
  let count = $state(3);
  let queue = $state.raw<Puzzle[]>([]);
  let i = $state(0);
  let loading = $state(true);
  let error = $state('');
  let minutes = $state<3 | 5>(progress.doc.prefs.stormLen);
  let left = $state(0);
  let score = $state(0);
  let tries = $state(0);
  let strikes = $state(0);
  let combo = $state(0);
  let topCombo = $state(0);
  let skipped = $state(false);
  let results = $state<{ p: Puzzle; ok: boolean; skip?: boolean }[]>([]);
  let newBest = $state(false);
  let prevBest = $state(0);
  let ms = $state(0);
  let plus = $state<{ n: number; k: number } | null>(null);
  let hit = $state(0);
  /** after a run: the puzzle from the results shown on the board */
  let look = $state<number | null>(null);
  let started = 0, last = 0, timer = 0, lastTick = 99, countTimer = 0;
  const exclude = new Set<string>();
  const mode = $derived<RunMode>(kind === 'storm' ? (minutes === 3 ? 'storm3' : 'storm5') : kind);
  const best = $derived(progress.doc.best[mode] ?? 0);
  /** the board under the card: the start position before a run, the last position after it */
  const lastFen = $derived(phase === 'over' && s.fen ? s.fen : STANDARD_FEN);
  const opp = $derived(s.color === 'white' ? 'black' : 'white');
  const runs = $derived(progress.doc.runs.filter((r) => r.mode === mode).slice(0, 8));

  async function fill(n: number) {
    const [from, step] = START[kind];
    const at = queue.length;
    const more = await ladder(from + at * step, step, n, exclude);
    queue = [...queue, ...more];
  }
  async function prepare() {
    loading = true;
    error = '';
    try { await fill(12); } catch { error = 'Could not load puzzles. Check the connection and try again.'; }
    loading = false;
  }
  onMount(() => { void prepare(); return () => { clearInterval(timer); clearInterval(countTimer); s.stop(); }; });

  function load() {
    const p = queue[i];
    if (!p) return;
    s.load(p, { onWrong: 'report', instant: kind === 'storm' });
    if (queue.length - i < 6) void fill(8).catch(() => {});
  }

  /** 3, 2, 1, then the run */
  function start() {
    if (loading || !queue.length) return;
    look = null;
    s.stop();
    phase = 'count';
    count = 3;
    playSound('tick');
    clearInterval(countTimer);
    countTimer = window.setInterval(() => {
      count--;
      if (count > 0) { playSound('tick'); return; }
      clearInterval(countTimer);
      run();
    }, 700);
  }
  function run() {
    phase = 'run';
    score = tries = strikes = combo = topCombo = 0;
    results = [];
    skipped = newBest = false;
    prevBest = best;
    i = 0;
    left = minutes * 60_000;
    started = last = performance.now();
    lastTick = 99;
    playSound('go');
    load();
    if (kind === 'storm') {
      clearInterval(timer);
      timer = window.setInterval(() => {
        const now = performance.now();
        left -= now - last;
        last = now;
        const sec = Math.ceil(left / 1000);
        if (sec <= 10 && sec < lastTick && sec > 0) { lastTick = sec; playSound('tick'); }
        if (left <= 0) { left = 0; end(); }
      }, 100);
    }
  }

  function addTime(sec: number) {
    left += sec * 1000;
    plus = { n: sec, k: (plus?.k ?? 0) + 1 };
  }

  s.onsolved = () => {
    if (phase !== 'run') return;
    const p = s.puzzle!;
    if (s.misses === 0) { score++; results = [...results, { p, ok: true }]; }
    tries++;
    window.setTimeout(advance, kind === 'storm' ? 160 : 450);
  };
  // every right move feeds the storm's run of moves
  s.onright = () => {
    if (phase !== 'run' || kind !== 'storm') return;
    combo++;
    topCombo = Math.max(topCombo, combo);
    const b = bonusAt(combo);
    if (b) { addTime(b); playSound('combo'); }
  };
  s.onwrongmove = () => {
    if (phase !== 'run') return;
    results = [...results, { p: s.puzzle!, ok: false }];
    // Streak and Survival have no clock: a miss there is a real miss and goes into the Mistake Deck (Storm's do not)
    if (kind === 'streak' || kind === 'survival') missedPuzzle(s.puzzle!, kind);
    tries++;
    combo = 0;
    hit++;
    if (kind === 'storm') { left = Math.max(0, left - 10_000); plus = { n: -10, k: (plus?.k ?? 0) + 1 }; if (left <= 0) { end(); return; } }
    if (kind === 'survival') { strikes++; if (strikes >= 3) { window.setTimeout(end, 500); return; } }
    if (kind === 'streak') { window.setTimeout(end, 700); return; }
    window.setTimeout(advance, kind === 'storm' ? 300 : 700);
  };
  function advance() {
    if (phase !== 'run') return;
    i++;
    load();
  }
  function skip() {
    if (skipped || phase !== 'run' || kind !== 'streak') return;
    skipped = true;
    results = [...results, { p: queue[i], ok: false, skip: true }];
    advance();
  }
  function end() {
    if (phase !== 'run') return;
    clearInterval(timer);
    s.stop();
    phase = 'over';
    playSound('over');
    ms = performance.now() - started;
    newBest = progress.finishRun({ mode, score, tries, ok: score, ms, best: topCombo });
    // the next run gets fresh puzzles
    queue = queue.slice(i + 1);
    i = 0;
    if (queue.length < 12) void fill(12 - queue.length).catch(() => {});
  }
  function setMinutes(m: 3 | 5) { minutes = m; progress.setPref('stormLen', m); }
  /** after a run: a puzzle from the list on the board, to solve again (it counts for nothing) */
  function show(k: number) {
    look = k;
    s.load(results[k].p, { onWrong: 'stop' });
  }
  const missed = $derived(results.map((r, k) => (r.ok ? -1 : k)).filter((k) => k >= 0));
  function nextMissed() {
    const after = missed.find((k) => k > (look ?? -1));
    show(after ?? missed[0]);
  }

  const clock = $derived(clockText(left + 999));
  const side = $derived(s.color === 'white' ? 'White' : 'Black');
  const nb = $derived(nextBonus(combo));
  const comboFill = $derived.by(() => { const a = prevBonus(combo), b = nb[0]; return Math.min(1, (combo - a) / Math.max(1, b - a)); });
  const avg = $derived(results.length ? Math.round(results.reduce((a, r) => a + r.p.rating, 0) / results.length) : 0);
  const topRated = $derived(results.filter((r) => r.ok).reduce((a, r) => Math.max(a, r.p.rating), 0));
  const name = (p: Puzzle) => motifOf(p);
  /** newest first, while running and after (each with its index in the run) */
  const newestFirst = $derived(results.map((r, k) => ({ r, k })).reverse());
  let listEl = $state<HTMLElement>();
  // the row being looked at stays in view
  $effect(() => { const k = look; if (k === null) return; queueMicrotask(() => listEl?.querySelector('.row.is-on')?.scrollIntoView({ block: 'nearest' })); });
  const fmtDay = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
</script>

<div class="gs stage pzs" data-testid="puzzle-rush" data-kind={kind} data-phase={phase}>
  <div class="gs-col pzc">
    <PlayerRow name="Opponent" color={opp} />
    <div class="gs-board">
      {#if phase === 'ready' || phase === 'count' || (phase === 'over' && look === null)}
        <!-- a board under a card: the mode before the run, the count-in, and the result after it -->
        <StaticBoard fen={lastFen} />
        <div class="intro {kind}" data-testid="rush-intro">
          <div class="card">
            {#if phase === 'count'}
              {#key count}<b class="count tabular" data-testid="rush-count">{count}</b>{/key}
            {:else if phase === 'over'}
              <span class="art" aria-hidden="true">{@html ICON[kind]}</span>
              <b class="ttl">Run over</b>
              <span class="ln">Pick a row to see a puzzle again.</span>
            {:else}
              <span class="art" aria-hidden="true">{@html ICON[kind]}</span>
              <b class="ttl">{TITLE[kind]}</b>
              <span class="ln">{LINE[kind]}</span>
              {#if best}<span class="bst tabular">Your best: {best}</span>{/if}
            {/if}
          </div>
        </div>
      {:else}
        <PuzzleBoard solver={s} />
      {/if}
    </div>
    <PlayerRow name="You" kind="me" color={s.color} />
  </div>
  <aside class="gs-side panel" aria-label={TITLE[kind]}>
    <div class="ph">
      <button class="icon-btn back" aria-label="Back to puzzles" onclick={onback}>{@html icons.back}</button>
      <h2>{TITLE[kind]}</h2>
      {#if phase === 'run' && best}<span class="rt tabular" data-testid="rush-best">Best {best}</span>{/if}
    </div>

    {#if phase === 'ready' || phase === 'count'}
      <div class="rules">
        {#each RULES[kind] as [ic, t] (t)}<div class="rule"><span class="ri">{@html ic}</span><span>{t}</span></div>{/each}
      </div>
      {#if kind === 'storm'}
        <div class="pad">
          <div class="seg" role="tablist" aria-label="Length">
            <button role="tab" aria-selected={minutes === 3} class:on={minutes === 3} onclick={() => setMinutes(3)} data-testid="storm-3">3 minutes</button>
            <button role="tab" aria-selected={minutes === 5} class:on={minutes === 5} onclick={() => setMinutes(5)} data-testid="storm-5">5 minutes</button>
          </div>
        </div>
      {/if}
      <div class="grow">
        {#if !runs.length}
          <p class="none" data-testid="rush-none">No runs yet.</p>
        {/if}
        {#if runs.length}
          <h3>Your last runs</h3>
          {#each runs as r (r.id)}
            <div class="row"><span class="tabular sc">{r.score}</span><span>{r.score === best ? 'Best' : ''}</span><span class="tabular r">{fmtDay(r.at)}</span></div>
          {/each}
        {/if}
      </div>
      {#if error}<p class="err">{error}</p>{/if}
      <div class="acts" class:hide={phase === 'count'}><button class="btn primary" onclick={error ? prepare : start} disabled={(loading && !error) || phase === 'count'} data-testid="rush-start">{@html icons.play}{loading && !error ? 'Getting puzzles ready' : error ? 'Try again' : 'Start'}</button></div>
    {:else if phase === 'run'}
      <div class="stats">
        {#if kind === 'storm'}
          {#key hit}
            <div class="stat clockbox" class:warn={left < 30_000} class:low={left < 10_000} class:hit={hit > 0}>
              <b class="tabular" data-testid="storm-clock">{clock}</b><span>Time left</span>
              {#if plus}{#key plus.k}<em class="plus" class:minus={plus.n < 0}>{plus.n > 0 ? '+' + plus.n : '−' + Math.abs(plus.n)} s</em>{/key}{/if}
            </div>
          {/key}
        {/if}
        <div class="stat"><b class="tabular" data-testid="rush-live-score">{score}</b><span>Solved</span></div>
        {#if kind === 'survival'}
          <div class="stat"><span class="lives" data-testid="rush-strikes" aria-label="{3 - strikes} lives left">{#each [0, 1, 2] as k (k)}<i class:gone={k >= 3 - strikes}></i>{/each}</span><span>Lives</span></div>
        {/if}
        {#if kind === 'streak'}
          <div class="stat"><b class="tabular">{queue[i]?.rating ?? ''}</b><span>This puzzle's rating</span></div>
        {/if}
      </div>
      {#if kind === 'storm'}
        <div class="combo" data-testid="storm-combo">
          {#if combo}<div class="cb"><i style="width: {comboFill * 100}%"></i></div>{/if}
          <span class="tabular">{combo ? combo + ' right ' + (combo === 1 ? 'move' : 'moves') + ' in a row · ' : ''}{nb[0] - combo} more for +{nb[1]} s</span>
        </div>
      {/if}
      <div class="st"><Avatar name={side} kind="side" side={s.color} size={26} /><b>{side} to move</b></div>
      <div class="list">
        {#each [...results].reverse() as r, k (results.length - k)}
          <div class="row"><span class="mk" class:ok={r.ok}>{@html r.ok ? icons.check : r.skip ? icons.next : icons.cross}</span><span>{name(r.p)}</span><span class="tabular r">{r.p.rating}</span></div>
        {/each}
      </div>
      <div class="acts">
        {#if kind === 'streak'}
          <div class="group">
            <button onclick={skip} disabled={skipped} data-testid="streak-skip">{@html icons.next}{skipped ? 'No skips left' : 'Skip (1 left)'}</button>
            <button onclick={end} data-testid="rush-end">{@html icons.flag}End run</button>
          </div>
        {:else}
          <button class="btn" onclick={end} data-testid="rush-end">{@html icons.flag}End run</button>
        {/if}
      </div>
    {:else}
      {#if look !== null}
        <div class="st" data-testid="rush-look"><Avatar name={side} kind="side" side={s.color} size={26} /><b>{s.phase === 'solved' ? 'Solved' : s.phase === 'wrong' ? 'Not the move' : s.phase === 'shown' ? 'Solution' : side + ' to move'}</b><span class="tabular lk">Puzzle {look + 1} · {results[look].p.rating}</span></div>
      {/if}
      <div class="res">
        <b class="tabular" data-testid="rush-score">{score}</b>
        <span data-testid="rush-best">{newBest && prevBest ? 'New best, up from ' + prevBest : newBest || !prevBest ? 'Your first run' : 'Best ' + best}</span>
      </div>
      <div class="stats">
        {#if kind !== 'streak'}<div class="stat"><b class="tabular">{tries ? Math.round((score / tries) * 100) : 0}%</b><span>Right</span></div>{/if}
        {#if kind === 'storm'}<div class="stat"><b class="tabular">{topCombo}</b><span>Moves in a row</span></div>{/if}
        <div class="stat"><b class="tabular">{topRated || '–'}</b><span>Hardest solved</span></div>
        {#if kind !== 'storm'}<div class="stat"><b class="tabular">{clockText(ms)}</b><span>Time</span></div>{/if}
      </div>
      <div class="lh"><span></span><span>Puzzle</span><span class="r">Rating</span></div>
      <div class="list" data-testid="rush-results" bind:this={listEl}>
        {#each newestFirst as { r, k } (k)}
          <button class="row" class:is-on={look === k} onclick={() => show(k)}><span class="mk" class:ok={r.ok}>{@html r.ok ? icons.check : r.skip ? icons.next : icons.cross}</span><span>{name(r.p)}</span><span class="tabular r">{r.p.rating}</span></button>
        {/each}
        {#if results.length}<div class="lh foot"><span></span><span>Average rating</span><span class="tabular r">{avg}</span></div>{/if}
      </div>
      <div class="acts">
        {#if look !== null}
          <div class="group">
            <button onclick={() => s.showSolution()} disabled={s.phase === 'shown' || s.phase === 'solved'}>{@html icons.eye}Solution</button>
            <button onclick={() => look !== null && analyse(results[look].p, s.color, kind)}>{@html icons.analysis}Analyse</button>
            {#if missed.length > 1}<button onclick={nextMissed}>{@html icons.next}Next miss</button>{/if}
          </div>
        {:else if missed.length}
          <button class="btn" onclick={nextMissed} data-testid="rush-review">{@html icons.eye}Review missed ({missed.length})</button>
        {/if}
        <button class="btn primary" onclick={start} data-testid="rush-again">{@html icons.retry}Play again</button>
      </div>
    {/if}
  </aside>
</div>

<style>
  /* no player bars: the side panel matches the board column, borders included */
  .pzc { border-radius: var(--r); }
  .ph .back { margin-left: -8px; }
  .ph .rt { margin-left: auto; font-size: 15px; font-weight: 650; }
  .intro { position: absolute; inset: 0; display: grid; place-items: center; background: var(--veil); }
  .card { display: grid; justify-items: center; gap: 12px; text-align: center; background: var(--c1); border: 1px solid var(--hl2); border-radius: var(--r); padding: 32px 40px; min-width: 340px; box-shadow: var(--shadow); }
  .art { display: grid; place-items: center; color: var(--t1); margin-bottom: 4px; }
  .art :global(svg) { width: 48px; height: 48px; stroke-width: 1.6; }
  .ttl { font-size: 40px; font-weight: 750; letter-spacing: -0.02em; }
  .ln { font-size: 17px; font-weight: 550; }
  .bst { font-size: 16px; font-weight: 650; }
  .count { font-size: 120px; font-weight: 800; line-height: 1; color: var(--acc); animation: cnt 700ms ease-out both; }
  @keyframes cnt { from { transform: scale(1.35); opacity: 0; } 25% { opacity: 1; } to { transform: scale(0.9); opacity: 0.85; } }
  .rules { display: grid; border-bottom: 1px solid var(--hl); flex: none; padding: 6px 0; }
  .rule { display: flex; align-items: center; gap: 12px; padding: 9px 16px; font-size: 14.5px; font-weight: 550; }
  .ri { color: var(--t1); display: grid; flex: none; }
  .acts.hide { visibility: hidden; }
  .ri :global(svg) { width: 18px; height: 18px; }
  .pad { padding: 12px; border-bottom: 1px solid var(--hl); flex: none; }
  .grow { flex: 1; min-height: 0; overflow-y: auto; }
  h3 { font-size: 14px; font-weight: 650; padding: 14px 16px 6px; }
  .grow .row { grid-template-columns: 48px 1fr auto; }
  .sc { font-weight: 700; }
  .err { padding: 0 16px 12px; }
  .acts { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .acts .btn { width: 100%; }
  .stats { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; border-bottom: 1px solid var(--hl); flex: none; }
  .stat { display: grid; justify-items: center; align-content: center; gap: 2px; padding: 14px 8px; position: relative; min-height: 84px; }
  .stat + .stat { border-left: 1px solid var(--hl); }
  .stat b { font-size: 34px; font-weight: 750; line-height: 1.05; letter-spacing: -0.02em; }
  .stat > span { font-size: 13.5px; font-weight: 600; }
  .clockbox.warn b { color: var(--acc); }
  .clockbox.low b { color: #e48a96; }
  .clockbox.hit { animation: hitf 600ms ease-out; }
  @keyframes hitf { from { background: var(--wineT); } to { background: transparent; } }
  .plus { position: absolute; top: 50%; right: 14px; translate: 0 -50%; font-style: normal; font-weight: 750; font-size: 20px; color: #9cc77f; animation: rise 1100ms ease-out both; }
  .plus.minus { color: #e48a96; }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } 15% { opacity: 1; } 70% { opacity: 1; } to { opacity: 0; transform: translateY(-16px); } }
  .lives { display: flex; gap: 8px; height: 36px; align-items: center; }
  .lives i { width: 18px; height: 18px; border-radius: 50%; background: var(--t1); }
  .lives i.gone { background: transparent; box-shadow: inset 0 0 0 2px var(--hl2); }
  .combo { padding: 12px 16px; display: grid; gap: 8px; border-bottom: 1px solid var(--hl); flex: none; }
  .combo span { font-size: 14px; font-weight: 600; }
  .cb { height: 8px; border-radius: 4px; background: var(--c3); overflow: hidden; }
  .cb i { display: block; height: 100%; background: var(--acc); transition: width 160ms ease; }
  .st { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--hl); flex: none; }
  .st b { font-size: 18px; font-weight: 700; }
  .st .lk { margin-left: auto; font-size: 14px; font-weight: 600; }
  .dot { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--hl2); }
  .dot.white { background: #f5efe6; }
  .dot.black { background: #0c0b0a; border-color: var(--t2); }
  .mk { width: 22px; height: 22px; border-radius: 50%; background: var(--wine); display: grid; place-items: center; color: #fff; flex: none; }
  .mk.ok { background: #6f9a52; }
  .mk :global(svg) { width: 13px; height: 13px; stroke-width: 2.6; }
  .res { display: grid; gap: 2px; padding: 16px; border-bottom: 1px solid var(--hl); flex: none; }
  .res b { font-size: 56px; font-weight: 800; line-height: 1; letter-spacing: -0.03em; }
  .res span { font-size: 15px; font-weight: 650; }
  .list { flex: 1; min-height: 0; overflow-y: auto; }
  .row, .lh { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 0 16px; height: 40px; border-bottom: 1px solid var(--hl); font-size: 14.5px; font-weight: 550; }
  button.row { appearance: none; border: 0; border-bottom: 1px solid var(--hl); width: 100%; background: transparent; color: var(--t1); text-align: left; cursor: pointer; font: inherit; font-size: 14.5px; font-weight: 550; }
  button.row:hover { background: var(--hov); }
  .row > span:nth-child(2) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .r { font-weight: 650; text-align: right; }
  .lh { font-size: 13.5px; font-weight: 650; height: 34px; flex: none; }
  .lh.foot { border-bottom: 0; border-top: 1px solid var(--hl); height: 40px; }
  .none { padding: 16px 18px; font-size: 14.5px; line-height: 1.45; }
</style>
