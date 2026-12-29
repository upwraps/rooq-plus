<script lang="ts">
  import { onMount } from 'svelte';
  import { Position, parseSanCode, sanOf, STANDARD_FEN } from '@rooq/rules';
  import StaticBoard from '../StaticBoard.svelte';
  import PuzzleBoard from './PuzzleBoard.svelte';
  import { Solver, codeOf } from './solver.svelte';
  import { pick, type Puzzle } from './data';
  import { progress } from './progress.svelte';
  import { playSound } from '../sound';
  import { icons } from '../icons';
  import Avatar from '../Avatar.svelte';
  import PlayerRow from '../PlayerRow.svelte';

  let { onback }: { onback: () => void } = $props();
  const RUN = 10;
  const LEVELS = [1, 3, 5] as const;
  const s = new Solver();
  let level = $state<number>(progress.doc.prefs.blind);
  let phase = $state<'ready' | 'ask' | 'right' | 'wrong' | 'over'>('ready');
  let p = $state.raw<Puzzle | null>(null);
  let ahead: Promise<Puzzle> | null = null;
  let n = $state(0);
  let score = $state(0);
  let sel = $state<string | undefined>(undefined);
  let typed = $state('');
  let shown = $state('');
  let error = $state('');
  let newBest = $state(false);
  let prevBest = $state(0);
  /** what you played, in SAN ('' when you asked for the answer) */
  let playedSan = $state('');
  /** the answer as an arrow on the board after you answer */
  let arrow = $state<string | undefined>(undefined);
  let t0 = 0;
  /** this run's answers, newest first */
  let log = $state<{ ok: boolean; played: string; answer: string }[]>([]);
  const exclude = new Set<string>();

  const fetchOne = () => pick({ rating: Math.max(600, progress.rating - 250 - (level - 1) * 60), minMoves: level + 1, exclude, seen: progress.isSeen });

  /** SAN of the moves to picture, and the position after them */
  const hidden = $derived.by(() => {
    if (!p) return { sans: [] as string[], after: '', answer: '' };
    const pos = Position.fromFen(p.fen);
    const sans: string[] = [];
    for (let k = 0; k < level; k++) {
      const c = codeOf(pos, p.moves[k]);
      if (c === undefined) break;
      sans.push(sanOf(pos, c));
      pos.make(c); pos.commit();
    }
    const after = pos.fen();
    const c = codeOf(pos, p.moves[level]);
    return { sans, after, answer: c === undefined ? '' : sanOf(pos, c) };
  });
  const firstNo = $derived(p ? +p.fen.split(' ')[5] || 1 : 1);
  const lines = $derived.by(() => {
    const out: string[] = [];
    if (!p) return out;
    const black = p.fen.split(' ')[1] === 'b';
    let no = firstNo, k = 0;
    if (black) { out.push(no + '… ' + (hidden.sans[0] ?? '')); k = 1; no++; }
    for (; k < hidden.sans.length; k += 2) out.push(no++ + '. ' + hidden.sans[k] + (hidden.sans[k + 1] ? ' ' + hidden.sans[k + 1] : ''));
    return out;
  });

  async function next() {
    error = '';
    try {
      const q = await (ahead ?? fetchOne());
      exclude.add(q.id);
      ahead = fetchOne();
      ahead.catch(() => (ahead = null));
      p = q;
      const pos = Position.fromFen(q.fen);
      s.color = pos.toMove === 'white' ? 'black' : 'white';
      shown = q.fen;
      arrow = undefined;
      playedSan = '';
      sel = undefined;
      typed = '';
      phase = 'ask';
      t0 = performance.now();
      (globalThis as { __rqBlind?: string }).__rqBlind = q.moves[level];
    } catch {
      error = 'Could not load a puzzle. Check the connection and try again.';
    }
  }
  function start() {
    progress.setPref('blind', level);
    n = 0; score = 0; newBest = false; prevBest = best; log = [];
    ahead = null;
    playSound('go');
    void next();
  }
  onMount(() => () => s.stop());

  function answer(uci: string) {
    if (!p || phase !== 'ask') return;
    const want = p.moves[level];
    const ok = uci.slice(0, 4) === want.slice(0, 4);
    n++;
    if (ok) score++;
    progress.record(p, ok, 'blind', performance.now() - t0, false);
    // show where the pieces really are, with the right move played and drawn
    const pos = Position.fromFen(hidden.after);
    const mine = uci === '0000' ? undefined : codeOf(pos, uci);
    playedSan = mine === undefined ? '' : sanOf(pos, mine);
    const c = codeOf(pos, want);
    if (c !== undefined) { pos.make(c); pos.commit(); }
    shown = pos.fen();
    arrow = want;
    phase = ok ? 'right' : 'wrong';
    log = [{ ok, played: playedSan, answer: hidden.answer }, ...log];
    playSound(ok ? 'solved' : 'bad');
  }
  function onsquare(sq: string) {
    if (phase !== 'ask') return;
    if (!sel) { sel = sq; return; }
    if (sel === sq) { sel = undefined; return; }
    const from = sel;
    // not a legal move from there: the click picks a new piece instead of counting as an answer
    if (codeOf(Position.fromFen(hidden.after), from + sq) === undefined) { sel = sq; return; }
    sel = undefined;
    answer(from + sq);
  }
  function submitTyped(e: SubmitEvent) {
    e.preventDefault();
    if (!typed.trim()) return;
    const pos = Position.fromFen(hidden.after);
    let c: number | undefined;
    try { c = parseSanCode(pos, typed.trim()); } catch { c = undefined; }
    if (c === undefined || c < 0) { error = typed.trim() + ' is not a legal move there.'; return; }
    error = '';
    answer(pos.uci(c));
  }
  function after() {
    if (n >= RUN) {
      phase = 'over';
      newBest = progress.finishRun({ mode: 'blind', score, tries: n, ok: score, ms: 0, level });
      playSound('over');
    } else void next();
  }
  const best = $derived(progress.doc.best.blind?.[level] ?? 0);
  const side = $derived(s.color === 'white' ? 'White' : 'Black');
  /** the answer with its move number, as it would be written after the moves above */
  const answerLine = $derived.by(() => {
    if (!p) return '';
    const black = p.fen.split(' ')[1] === 'b';
    // ply of the answer counted from the puzzle's start; white moves on even plies when white starts
    const whiteToAnswer = (level % 2 === 0) !== black;
    const no = firstNo + Math.floor((level + (black ? 1 : 0)) / 2);
    return whiteToAnswer ? no + '. ' + hidden.answer : no + '… ' + hidden.answer;
  });
</script>

<div class="gs stage pzs" data-testid="puzzle-blind" data-phase={phase}>
  <div class="gs-col pzc">
    <PlayerRow name="Opponent" color={s.color === 'white' ? 'black' : 'white'} />
    <div class="gs-board">{#if phase === 'ready' || (phase === 'over' && !shown)}
      <StaticBoard fen={STANDARD_FEN} />
      <div class="intro" data-testid="blind-intro">
        <div class="card">
          <span class="art" aria-hidden="true">{@html icons.blind}</span>
          <b class="ttl">Blind tactics</b>
          <span class="ln">Read the moves, see the position, find the best move.</span>
          {#if best}<span class="bst tabular">Your best at {level} {level === 1 ? 'move' : 'moves'}: {best} of {RUN}</span>{/if}
        </div>
      </div>
    {:else}
      <PuzzleBoard solver={s} frozen={shown} onsquare={phase === 'ask' ? onsquare : undefined} {sel} {arrow} />
    {/if}</div>
    <PlayerRow name="You" kind="me" color={s.color} />
  </div>
  <aside class="gs-side panel" aria-label="Blind tactics">
    <div class="ph">
      <button class="icon-btn back" aria-label="Back to puzzles" onclick={onback}>{@html icons.back}</button>
      <h2>Blind tactics</h2>
      {#if phase !== 'ready' && phase !== 'over'}<span class="rt tabular" data-testid="blind-count">{n + (phase === 'ask' ? 1 : 0)} of {RUN} · {score} right</span>{/if}
    </div>
    {#if phase === 'ready' || phase === 'over'}
      {#if phase === 'over'}
        <div class="res"><b class="tabular" data-testid="blind-score">{score} of {RUN}</b><span>{newBest && prevBest ? 'New best at this level, up from ' + prevBest : newBest || !prevBest ? 'Your first run at this level' : 'Best ' + best + ' of ' + RUN}</span></div>
      {/if}
      <div class="pad">
        <span class="lbl">Moves to picture</span>
        <div class="seg" role="tablist" aria-label="Moves to picture">
          {#each LEVELS as l (l)}<button role="tab" aria-selected={level === l} class:on={level === l} onclick={() => (level = l)} data-testid="blind-{l}">{l} {l === 1 ? 'move' : 'moves'}</button>{/each}
        </div>
      </div>
      <div class="grow"></div>
      <div class="acts"><button class="btn primary" onclick={start} data-testid="blind-start">{@html icons.play}{phase === 'over' ? 'Again' : 'Start'}</button></div>
    {:else}
      <div class="st" data-testid="blind-status">
        {#if phase === 'right'}<span class="mk ok" aria-hidden="true">{@html icons.check}</span>{:else if phase === 'wrong'}<span class="mk bad" aria-hidden="true">{@html icons.cross}</span>{:else}<Avatar name={side} kind="side" side={s.color} size={26} />{/if}
        <div><b>{phase === 'ask' ? 'Picture these moves' : phase === 'right' ? 'Right' : 'Not the move'}</b><small>{phase === 'ask' ? 'Then play the best move for ' + side + '.' : phase === 'right' ? hidden.answer + ' it is.' : (playedSan ? 'You played ' + playedSan + '. ' : '') + 'The answer was ' + hidden.answer + '.'}</small></div>
      </div>
      <ol class="moves" data-testid="blind-moves">
        {#each lines as l (l)}<li class="tabular">{l}</li>{/each}
        {#if phase === 'wrong' && playedSan}<li class="tabular yours">You: {playedSan}</li>{/if}
        {#if phase !== 'ask' && hidden.answer}<li class="tabular ans ok">{answerLine}</li>{/if}
      </ol>
      {#if phase === 'ask'}
        <form class="typed" onsubmit={submitTyped}>
          <input bind:value={typed} placeholder="Type the move, like Nf7" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Your move" data-testid="blind-input" />
          <button type="submit">Play</button>
        </form>
      {/if}
      {#if error}<p class="err">{error}</p>{/if}
      <div class="grow">
        {#if log.length}
          <h3 class="lh">This run</h3>
          {#each log as r, k (log.length - k)}
            <div class="lrow"><span class="mk sm" class:ok={r.ok} class:bad={!r.ok}>{@html r.ok ? icons.check : icons.cross}</span><span class="tabular">{r.answer}</span><span class="tabular">{r.ok ? '' : r.played ? 'You: ' + r.played : 'Shown'}</span></div>
          {/each}
        {/if}
      </div>
      <div class="acts">
        {#if phase === 'ask'}
          <div class="group"><button onclick={() => answer('0000')} data-testid="blind-give">{@html icons.eye}Show the answer</button></div>
        {:else}
          <button class="btn primary" onclick={after} data-testid="blind-next">{@html icons.next}{n >= RUN ? 'See the score' : 'Next puzzle'}</button>
        {/if}
      </div>
    {/if}
  </aside>
</div>

<style>
  .pzc { border-radius: var(--r); }
  .ph .back { margin-left: -8px; }
  .ph .rt { margin-left: auto; font-size: 15px; font-weight: 650; }
  .res { display: grid; gap: 4px; padding: 18px 16px; border-bottom: 1px solid var(--hl); }
  .res b { font-size: 34px; font-weight: 750; letter-spacing: -0.02em; }
  .res span { font-size: 15px; font-weight: 600; }
  .pad { padding: 12px; display: grid; gap: 8px; border-bottom: 1px solid var(--hl); }
  .lbl { font-size: 13.5px; font-weight: 650; padding-left: 2px; }
  .grow { flex: 1; }
  .acts { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .acts .btn { width: 100%; }
  .st { display: flex; gap: 12px; align-items: flex-start; padding: 16px; border-bottom: 1px solid var(--hl); }
  .st div { display: grid; gap: 3px; }
  .st b { font-size: 19px; font-weight: 700; }
  .st small { font-size: 14.5px; }
  .moves { list-style: none; margin: 0; padding: 12px 16px; display: grid; gap: 6px; border-bottom: 1px solid var(--hl); }
  .moves li { font-size: 16px; font-weight: 650; }
  .moves li.yours { color: #e48a96; }
  .moves li.ans.ok { color: #9cc77f; }
  .lh { font-size: 14px; font-weight: 650; padding: 14px 16px 6px; }
  .lrow { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 16px; font-size: 14px; font-weight: 600; }
  .mk.sm { width: 20px; height: 20px; margin-top: 0; }
  .mk.sm :global(svg) { width: 13px; height: 13px; }
  .grow { overflow-y: auto; min-height: 0; }
  .mk { width: 24px; height: 24px; border-radius: 50%; flex: none; margin-top: 2px; display: grid; place-items: center; color: #fff; background: var(--wine); }
  .mk.ok { background: #6f9a52; }
  .mk :global(svg) { width: 15px; height: 15px; stroke-width: 2.6; }
  .group { display: flex; }
  .intro { position: absolute; inset: 0; display: grid; place-items: center; background: var(--veil); }
  .card { display: grid; justify-items: center; gap: 12px; text-align: center; background: var(--c1); border: 1px solid var(--hl2); border-radius: var(--r); padding: 32px 40px; max-width: 80%; box-shadow: var(--shadow); }
  .art { display: grid; place-items: center; color: var(--t1); margin-bottom: 4px; }
  .art :global(svg) { width: 48px; height: 48px; stroke-width: 1.6; }
  .ttl { font-size: 40px; font-weight: 750; letter-spacing: -0.02em; }
  .ln { font-size: 17px; font-weight: 550; }
  .bst { font-size: 16px; font-weight: 650; }
  .typed { display: flex; margin: 12px; height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; background: var(--c2); }
  .typed:focus-within { border-color: var(--accR); }
  .typed input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--t1); font: 550 14.5px/1 var(--font); padding: 0 12px; outline: none; }
  .typed button { appearance: none; border: 0; border-left: 1px solid var(--div); background: var(--c2); color: var(--t1); padding: 0 16px; font: 600 14px/1 var(--font); cursor: pointer; }
  .typed button:hover { background: var(--c3); }
  .typed button:disabled, .typed input:disabled { opacity: 0.5; cursor: default; }
  .err { padding: 0 16px 8px; font-size: 14px; }
</style>
