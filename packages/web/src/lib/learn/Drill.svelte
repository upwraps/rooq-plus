<script lang="ts">
  import Info from '../Info.svelte';
  import { onDestroy } from 'svelte';
  import { Position } from '@rooq/rules';
  import LearnBoard from './LearnBoard.svelte';
  import { icons } from '../icons';
  import { playSound } from '../sound';
  import { learn } from './progress.svelte';
  import { LADDER, isKnightJump, knightDistance, knightFen, randomSquare, squareColour } from './drills';
  import type { Pack } from './types';

  let { id, pack, onback, onnext }: { id: string; pack: Pack; onback: () => void; onnext?: (id: string) => void } = $props();
  const def = $derived(LADDER.find((d) => d.id === id)!);
  const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';

  type Phase = 'ready' | 'running' | 'over';
  let phase = $state<Phase>('ready');
  let score = $state(0);
  let misses = $state(0);
  let left = $state(0);
  let timer = 0;
  let last = $state<{ ok: boolean; text: string }[]>([]);
  let flash = $state<{ sq: string; ok: boolean } | null>(null);
  let newBest = $state(false);
  let bestBefore = $state(0);

  // the question in front of you
  let target = $state('');
  let knightAt = $state('');
  let path = $state<string[]>([]);
  let need = $state(0);
  let idx = $state(0);
  let order: number[] = [];
  let picks = $state<string[]>([]);
  let fen = $state(EMPTY);
  let checked = $state<null | { missed: string[]; extra: string[] }>(null);

  const orientation = $derived<'white' | 'black'>(id === 'coords-black' ? 'black' : 'white');
  const best = $derived(learn.doc.drills[id]?.best ?? 0);
  /** a best only once the drill has been played */
  const played = $derived(!!learn.doc.drills[id]?.runs?.length);
  const at = $derived(LADDER.findIndex((d) => d.id === id));
  /** the next drill, when this one's target has opened it */
  const nextDrill = $derived(at >= 0 && at + 1 < LADDER.length && best >= def.target ? LADDER[at + 1] : null);
  const shuffle = (n: number) => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // what the board shows before the start: a sample of the drill
  $effect(() => {
    if (phase !== 'ready') return;
    if (id === 'knight') { fen = knightFen('b1'); target = 'f5'; }
    else if (id === 'hang') fen = pack.drills.hang[0].fen;
    else if (id === 'mate') fen = pack.drills.mate1[0].fen;
    else { fen = EMPTY; target = 'e4'; }
  });

  function ask() {
    if (id === 'coords' || id === 'coords-black' || id === 'colours') { target = randomSquare(target); fen = EMPTY; }
    else if (id === 'knight') {
      let a: string, b: string;
      do { a = randomSquare(); b = randomSquare(a); need = knightDistance(a, b); } while (need < 2 || need > 4);
      knightAt = a; target = b; path = []; fen = knightFen(a);
    } else if (id === 'hang') { const h = pack.drills.hang[order[idx % order.length]]; fen = h.fen; picks = []; checked = null; }
    else if (id === 'mate') { const m = pack.drills.mate1[order[idx % order.length]]; fen = m.fen; }
  }
  function start() {
    flash = null;
    score = 0; misses = 0; last = []; idx = 0; newBest = false; bestBefore = best;
    order = shuffle(id === 'hang' ? pack.drills.hang.length : pack.drills.mate1.length);
    phase = 'running';
    ask();
    if (def.secs) {
      left = def.secs;
      clearInterval(timer);
      timer = window.setInterval(() => { left -= 1; if (left <= 0) end(); }, 1000);
    }
  }
  function end() {
    clearInterval(timer);
    if (phase !== 'running') return;
    phase = 'over';
    newBest = score > bestBefore;
    learn.drill(id, score, def.of);
    playSound('solved');
  }
  onDestroy(() => clearInterval(timer));

  function result(ok: boolean, text: string) {
    if (ok) score += 1; else misses += 1;
    last = [{ ok, text }, ...last].slice(0, 40);
    playSound(ok ? 'move' : 'bad');
  }

  function onsquare(sq: string) {
    if (phase !== 'running') return;
    if (id === 'coords' || id === 'coords-black') {
      const ok = sq === target;
      result(ok, ok ? target : target + ': you clicked ' + sq);
      ask();
      const f = { sq, ok };
      flash = f;
      setTimeout(() => { if (flash === f) flash = null; }, ok ? 250 : 600);
    } else if (id === 'knight') {
      if (!isKnightJump(knightAt, sq)) return;
      path = [...path, sq];
      knightAt = sq;
      fen = knightFen(sq);
      if (sq === target) { result(path.length === need, path.length === need ? target + ' in ' + need : target + ': ' + path.length + ' moves, ' + need + ' was enough'); setTimeout(ask, 350); }
      else if (path.length >= need) { result(false, target + ': not reached in ' + need); setTimeout(ask, 450); }
    } else if (id === 'hang' && !checked) {
      const p = Position.fromFen(fen).pieceAt(sq);
      if (!p || p.role === 'king') return;
      picks = picks.includes(sq) ? picks.filter((x) => x !== sq) : [...picks, sq];
    }
  }
  function answer(c: 'light' | 'dark') {
    if (phase !== 'running' || id !== 'colours') return;
    const real = squareColour(target);
    const ok = real === c;
    result(ok, ok ? target + ' is ' + real : target + ' is ' + real + ', you said ' + c);
    ask();
  }
  function check() {
    if (id !== 'hang' || phase !== 'running') return;
    if (checked) { idx += 1; if (idx >= (def.of ?? 10)) { end(); return; } ask(); return; }
    const h = pack.drills.hang[order[idx % order.length]];
    const missed = h.hanging.filter((s) => !picks.includes(s));
    const extra = picks.filter((s) => !h.hanging.includes(s));
    checked = { missed, extra };
    const ok = !missed.length && !extra.length;
    result(ok, 'Position ' + (idx + 1) + (ok ? ': all found' : (missed.length ? ': missed ' + missed.join(', ') : '') + (extra.length ? (missed.length ? ';' : ':') + ' not in danger ' + extra.join(', ') : '')));
  }
  function onmove(uci: string) {
    if (phase !== 'running' || id !== 'mate') return false;
    const m = pack.drills.mate1[order[idx % order.length]];
    const pos = Position.fromFen(fen);
    const code = pos.legalCodes().find((c) => pos.uci(c) === uci);
    if (code === undefined) return false;
    pos.make(code); pos.commit();
    const ok = m.mates.includes(uci) || pos.isCheckmate();
    fen = pos.fen();
    result(ok, 'Position ' + (idx + 1) + (ok ? ': mate' : ': not mate'));
    idx += 1;
    setTimeout(ask, ok ? 350 : 600);
    return true;
  }
  function onKey(e: KeyboardEvent) {
    if (id === 'colours' && phase === 'running') { if (e.key === 'l' || e.key === 'L') answer('light'); if (e.key === 'd' || e.key === 'D') answer('dark'); }
    if (e.key === 'Enter' && phase !== 'running') start();
  }

  const marks = $derived.by(() => {
    const m = new Map<string, string>();
    if (flash) m.set(flash.sq, flash.ok ? 'ok' : 'bad');
    if (id === 'hang' && phase === 'running') {
      for (const s of picks) m.set(s, 'pick');
      if (checked) {
        const h = pack.drills.hang[order[idx % order.length]];
        for (const s of h.hanging) m.set(s, picks.includes(s) ? 'ok' : 'missed');
        for (const s of checked.extra) m.set(s, 'bad');
      }
    }
    return m;
  });
  const shapes = $derived(id === 'knight' ? [target] : []);
  const showsBoard = $derived(id !== 'colours');
  const sideToMove = $derived(fen.split(' ')[1] === 'b' ? 'black' : 'white');
  const boardOrient = $derived<'white' | 'black'>(id === 'mate' ? sideToMove : orientation);
  const bigName = $derived((id === 'coords' || id === 'coords-black') && phase === 'running');
  const prompt = $derived.by(() => {
    if (phase === 'ready') return 'Target: ' + def.goal;
    if (phase === 'over') return score + (def.of ? ' of ' + def.of : '') + ' right';
    if (id === 'coords' || id === 'coords-black') return 'Click ' + target;
    if (id === 'colours') return 'Is ' + target + ' light or dark?';
    if (id === 'knight') return 'Knight to ' + target + ' in ' + need + ' jumps';
    if (id === 'hang') return checked ? (checked.missed.length || checked.extra.length ? 'Not right' : 'Right') : 'Click every piece in danger, white or black';
    return (sideToMove === 'white' ? 'White' : 'Black') + ' mates in one';
  });
  /** the line under the prompt while a drill runs */
  const runLine = $derived.by(() => {
    const left = score >= def.target ? 'Target reached.' : def.target - score + ' more to reach the target.';
    if (id === 'knight') return 'Click each square the knight jumps to. ' + left;
    if (id === 'hang') return (sideToMove === 'white' ? 'White' : 'Black') + ' is to move. ' + left;
    return left + (misses ? ' ' + misses + ' missed.' : '');
  });
  const overLine = $derived.by(() => {
    if (phase !== 'over') return '';
    if (score >= def.target) return (newBest ? 'A new best. ' : '') + 'Target reached: ' + (LADDER.indexOf(def) + 1 < LADDER.length ? 'the next drill is open.' : 'Blind tactics is open.');
    return 'The target is ' + def.target + '.' + (bestBefore >= def.target ? ' Your best, ' + bestBefore + ', has already opened the next drill.' : bestBefore ? ' Your best is ' + bestBefore + '.' : '');
  });
  const missList = $derived(last.filter((l) => !l.ok));
</script>

<svelte:window onkeydown={onKey} />

<div class="gs stage drill" data-testid="drill" data-drill={id} data-phase={phase}>
  <div class="gs-col">
    <div class="gs-board">
      {#if showsBoard}
        <LearnBoard {fen} orientation={boardOrient} {marks} {shapes} coords={id === 'coords' || id === 'coords-black' ? false : undefined}
          onsquare={phase === 'running' && id !== 'mate' ? onsquare : undefined} movable={id === 'mate' && phase === 'running'} {onmove} />
        {#if bigName}<div class="name tabular" data-testid="drill-target" aria-live="polite">{target}</div>{/if}
      {:else}
        <!-- the board without its colours: where the square is, never what colour it is -->
        <div class="veil" data-testid="drill-veil">
          {#each Array.from({ length: 64 }, (_, i) => 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8))) as q (q)}<span class:on={phase === 'running' && q === target} data-sq={q}></span>{/each}
          {#if phase === 'running'}<b class="tabular" data-testid="drill-square">{target}</b>{:else if phase === 'over'}<b class="tabular" data-testid="drill-final">{score}</b>{/if}
        </div>
      {/if}
      {#if phase === 'ready'}
        <span class="hidden" data-testid="drill-ready"></span>
      {/if}
    </div>
  </div>
  <aside class="gs-side panel" aria-label={def.name}>
    <div class="ph">
      <button class="icon-btn back" aria-label="Back to Learn" onclick={onback}>{@html icons.back}</button>
      <h2>{def.name}</h2>
      {#if played}<span class="bst tabular" data-testid="drill-best">Best {best}</span>{/if}
      <Info label="How this drill works" testid="drill-help"><p>{def.rule}</p></Info>
    </div>
    {#if phase === 'running'}
    <div class="meter">
      {#if def.secs}
        <span class="tabular secs" data-testid="drill-time">{phase === 'running' ? left : def.secs} s</span>
        <span class="bar"><i style="width: {((phase === 'running' ? left : def.secs) / def.secs) * 100}%" class:low={phase === 'running' && left <= 10}></i></span>
      {:else}
        <span class="tabular secs">{phase === 'running' ? 'Position ' + Math.min(idx + 1, def.of ?? 10) + ' of ' + def.of : (def.of ?? 10) + ' positions'}</span>
        <span class="bar"><i style="width: {phase === 'running' ? ((idx + (checked ? 1 : 0)) / (def.of ?? 10)) * 100 : 0}%"></i></span>
      {/if}
      <span class="tabular sc" data-testid="drill-score">{score} right</span>
    </div>
    {/if}
    <div class="st" aria-live="polite">
      <div class="stt"><b data-testid="drill-prompt">{prompt}</b>
        {#if phase === 'over'}<small>{overLine}</small>{:else if phase === 'ready'}<small>{def.about}</small>{:else}<small class="tabular">{runLine}</small>{/if}
      </div>
    </div>
    <div class="body">
      {#if id === 'colours' && phase === 'running'}
        <div class="seg two" role="group" aria-label="Answer">
          <button onclick={() => answer('light')} data-testid="drill-light">Light</button>
          <button onclick={() => answer('dark')} data-testid="drill-dark">Dark</button>
        </div>
      {/if}
      {#if phase === 'over' && missList.length}
        <section class="log" data-testid="drill-misses"><h3>Missed</h3>{#each missList as l, i (i)}<div class="row"><span class="mk bad">{@html icons.cross}</span><span>{l.text}</span></div>{/each}</section>
      {:else if last.length}
        <section class="log" data-testid="drill-log">{#each last.slice(0, 12) as l, i (i)}<div class="row"><span class="mk" class:ok={l.ok} class:bad={!l.ok}>{@html l.ok ? icons.check : icons.cross}</span><span>{l.text}</span></div>{/each}</section>
      {/if}
    </div>
    <div class="acts">
      {#if phase === 'over' && nextDrill && onnext}
        <button class="btn primary" onclick={() => onnext(nextDrill.id)} data-testid="drill-next">{@html icons.next}Next drill: {nextDrill.name}</button>
        <button class="btn" onclick={start} data-testid="drill-start">{@html icons.retry}Start again</button>
      {:else if phase !== 'running'}
        <button class="btn primary" onclick={start} data-testid="drill-start">{@html phase === 'over' ? icons.retry : icons.play}{phase === 'over' ? 'Start again' : 'Start'}</button>
      {:else if id === 'hang'}
        <button class="btn primary" onclick={check} data-testid="drill-check">{@html checked ? icons.next : icons.check}{checked ? 'Next position' : 'Check'}</button>
      {:else}
        <button class="btn" onclick={end} data-testid="drill-stop">{@html icons.close}Stop</button>
      {/if}
    </div>
  </aside>
</div>

<style>
  .drill { --rows: 0px; --side: clamp(340px, 25vw, 460px); padding-left: 24px; --b: min(calc(100vh - var(--top) - 32px), calc(100vw - var(--sb) - var(--side) - 68px), 1040px); }
  @supports (width: round(down, 10px, 8px)) { .drill { --b: round(down, min(calc(100vh - var(--top) - 32px), calc(100vw - var(--sb) - var(--side) - 68px), 1040px), 8px); } }
  .gs-board { position: relative; }
  .ph .back { margin-left: -8px; }
  .ph h2 { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bst { font-size: 14px; font-weight: 650; }
  .meter { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 14px; padding: 0 18px; height: 56px; border-bottom: 1px solid var(--hl); flex: none; }
  .secs { font-size: 20px; font-weight: 750; min-width: 56px; }
  .meter .bar { height: 8px; border-radius: 4px; background: var(--c3); overflow: hidden; }
  .meter .bar i { display: block; height: 100%; background: var(--t1); transition: width 900ms linear; }
  .meter .bar i.low { background: var(--wine); }
  .sc { font-size: 16px; font-weight: 700; }
  .st { display: flex; gap: 14px; align-items: center; padding: 20px 18px; border-bottom: 1px solid var(--hl); flex: none; }
  .stt { display: grid; gap: 6px; min-width: 0; flex: 1; }
  .stt b { font-size: 23px; font-weight: 700; }
  .stt small { font-size: 16px; color: var(--t1); line-height: 1.45; }
  .body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
  .seg.two { margin: 18px; }
  .seg.two button { height: 56px; font-size: 18px; }
  .log { padding: 10px 0; }
  .log h3 { font-size: 13.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; padding: 6px 18px; }
  .row { display: flex; align-items: center; gap: 10px; padding: 6px 18px; font-size: 15px; font-weight: 550; }
  .mk { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--c3); }
  .mk.ok { background: #6f9a52; color: #fff; }
  .mk.bad { background: var(--wine); color: #fff; }
  .mk :global(svg) { width: 13px; height: 13px; stroke-width: 2.6; }
  .acts { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .acts .btn { width: 100%; }
  /* square colours: a board of one colour, the named square outlined, its name over the board */
  .veil { width: 100%; height: 100%; position: relative; display: grid; grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(8, 1fr); gap: 2px; padding: 2px; background: var(--c1); }
  .veil span { background: var(--c2); border-radius: 2px; }
  .veil span.on { background: var(--c3); box-shadow: inset 0 0 0 4px var(--t1); }
  .veil b { position: absolute; left: 0; right: 0; top: 0; height: 25%; display: grid; place-items: center; font-size: clamp(56px, 7vw, 110px); font-weight: 800; line-height: 1; pointer-events: none; }
  /* coordinates: the name sits on the top two ranks, square-aligned, and small enough to leave the middle clear */
  .name { position: absolute; z-index: 18; left: 37.5%; top: 0; width: 25%; height: 12.5%; display: grid; place-items: center; pointer-events: none; font-size: clamp(36px, 3.6vw, 60px); font-weight: 800; line-height: 1; border-radius: 0 0 14px 14px; background: rgba(12, 11, 10, 0.78); color: #f5efe6; }
  .hidden { display: none; }
</style>
