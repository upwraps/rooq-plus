<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import PuzzleBoard from './PuzzleBoard.svelte';
  import { Solver, type MoveKind } from './solver.svelte';
  import { progress } from './progress.svelte';
  import type { Source } from './sources';
  import { dayKey, type Puzzle } from './data';
  import { telling, themeName } from './themes';
  import Avatar from '../Avatar.svelte';
  import PlayerRow from '../PlayerRow.svelte';
  import { explain, motifOf } from './explain';
  import { analyse } from './analyse';
  import { clockText, untilTomorrow } from './util';
  import { settings } from '../settings.svelte';
  import { route } from '../route.svelte';
  import { icons } from '../icons';

  let { source, onback, ondone }: { source: Source; onback?: () => void; ondone?: () => void } = $props();
  const s = new Solver();
  // the source never changes here (the pages key this screen by it)
  const judge = untrack(() => source.judge);
  if (judge) s.judge = (fen, uci) => (s.puzzle ? judge(s.puzzle, fen, uci) : Promise.resolve(undefined));
  let puzzle = $state.raw<Puzzle | null>(null);
  let error = $state('');
  let finished = $state(false);
  let delta = $state<number | null>(null);
  let before = $state<number | null>(null);
  /** kind: solved first time, solved after a miss or a hint (counts as a miss), or missed */
  let session = $state<{ p: Puzzle; ok: boolean; kind: 'ok' | 'part' | 'miss'; d: number | null; ms: number }[]>([]);
  let flipped = $state(false);
  let now = $state(performance.now());
  /** the late result (daily puzzle) has been given */
  let told = false;
  /** solving a puzzle again after it ended: nothing is recorded */
  let practice = false;
  let busy = false;
  let lastVolume = settings.volume || 0.7;

  function tell(ok: boolean, ms: number) {
    const p = s.puzzle;
    if (!p || practice) return;
    const r0 = progress.rating;
    source.result(p, ok, ms, s.misses + 1);
    before = source.rated ? r0 : null;
    delta = source.rated ? progress.rating - r0 : null;
    const kind: 'ok' | 'part' | 'miss' = ok ? 'ok' : s.phase === 'solved' ? 'part' : 'miss';
    session = [{ p, ok, kind, d: delta, ms }, ...session].slice(0, 50);
  }
  // the first result counts at once, a miss included (as on lichess): the rating changes and is saved on the first
  // wrong move, so leaving or reloading the page cannot take the miss back
  s.onfirst = (ok) => {
    if (source.late) return;
    tell(ok, s.elapsed());
  };
  s.onsolved = () => {
    if (source.late && !told) { told = true; tell(s.misses < (source.hearts ?? 1), s.elapsed()); return; }
    // solved after a miss: the row says so (the miss already counted)
    const top = session[0];
    if (top && top.p === s.puzzle && top.kind === 'miss') session = [{ ...top, kind: 'part' }, ...session.slice(1)];
  };
  s.onwrongmove = () => {
    // out of hearts: the solution plays once the answer to the wrong move has been shown
    if (source.late && !told && s.misses >= (source.hearts ?? 1)) {
      told = true;
      tell(false, s.elapsed());
      window.setTimeout(() => { if (s.phase === 'wrong') s.showSolution(); }, 1500);
    }
  };
  function solution() {
    if (source.late && !told) { told = true; tell(false, s.elapsed()); }
    s.showSolution();
  }

  async function next() {
    if (busy) return;
    busy = true;
    error = '';
    delta = null;
    before = null;
    told = false;
    practice = false;
    try {
      const p = await source.next();
      if (!p) { finished = true; s.stop(); ondone?.(); return; }
      puzzle = p;
      s.load(p);
      // other moves that count on the last move (Mistake Deck cards carry them)
      s.alts = (p as Puzzle & { alts?: string[] }).alts ?? [];
    } catch {
      error = 'Could not load a puzzle. Check the connection and try again.';
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    void next();
    const t = window.setInterval(() => (now = performance.now()), 250);
    return () => { clearInterval(t); s.stop(); };
  });

  const side = $derived(s.color === 'white' ? 'White' : 'Black');
  const done = $derived(s.phase === 'solved' || s.phase === 'shown' || (s.phase === 'wrong' && source.late && told));
  const running = $derived(s.phase === 'yours' || s.phase === 'checking' || s.phase === 'reply' || s.phase === 'wrong');
  const hearts = $derived(source.hearts ? Math.max(0, source.hearts - s.misses) : 0);
  const note = $derived(puzzle && source.note ? source.note(puzzle) : '');
  /** your last right move, for the line between moves */
  const lastRight = $derived(s.sans[s.kinds.lastIndexOf('you')] ?? '');
  /** a new rating moves far on each puzzle until it settles (Glicko-2: a wide range at first) */
  const ratingLine = $derived(before !== null && delta !== null ? 'Rating ' + before + ' to ' + progress.rating + '.' + (progress.doc.rating.rd > 150 ? ' A new rating moves far at first.' : '') : '');
  const head = $derived.by(() => {
    if (error) return { t: 'No puzzle', d: error };
    if (finished) {
      const dt = source.doneText ?? { t: 'Set done', d: 'Every puzzle in this set has a result.' };
      if (!session.length) return dt;
      const right = session.filter((x) => x.kind === 'ok').length;
      return { t: dt.t, d: right + ' of ' + session.length + ' right first time. ' + dt.d };
    }
    switch (s.phase) {
      case 'idle': case 'setup': return { t: side + ' to move', d: '' };
      case 'yours': return s.ply > (puzzle?.start ?? 0) + 1 && lastRight ? { t: lastRight + ' is right', d: 'Find ' + side + "'s next move." } : { t: side + ' to move', d: s.hintUsed ? 'A hint counts as a miss.' : '' };
      case 'checking': return { t: 'Checking ' + (s.sans.at(-1) ?? 'the move'), d: 'Is it as good as the best move?' };
      case 'reply': return { t: (lastRight || 'That') + ' is right', d: 'Find ' + side + "'s next move." };
      case 'solved': {
        const t = s.first ? 'Solved' : s.misses ? 'Solved after a miss' : 'Solved with a hint';
        return { t, d: [s.alsoGood ? s.alsoGood + ' is as good as the best move.' : '', s.first ? '' : 'It counts as a miss.', ratingLine].filter(Boolean).join(' ') };
      }
      case 'wrong': {
        const r = s.refutationSan ? 'It runs into ' + s.refutationSan + '.' : '';
        if (source.hearts) return { t: 'Not the move', d: [r, hearts ? hearts + (hearts === 1 ? ' try' : ' tries') + ' left.' : 'No tries left.'].filter(Boolean).join(' ') };
        return { t: 'Not the move', d: [r, 'Retry, or see the solution.'].filter(Boolean).join(' ') };
      }
      case 'shown': return { t: 'Solution', d: ratingLine };
    }
  });
  const mark = $derived(error ? '' : finished ? 'ok' : s.phase === 'solved' ? (s.first ? 'ok' : 'part') : s.phase === 'wrong' ? 'bad' : s.phase === 'shown' ? 'shown' : '');

  /** the moves with the game's own move numbers; the move that set the puzzle up comes first */
  type Cell = { san: string; kind: MoveKind } | null;
  const rows = $derived.by(() => {
    const out: { n: number; w: Cell; b: Cell }[] = [];
    let n = s.firstNo;
    let i = 0;
    const cell = (k: number): Cell => (k < s.sans.length ? { san: s.sans[k], kind: s.kinds[k] } : null);
    if (s.firstBlack && s.sans.length) { out.push({ n: n++, w: null, b: cell(0) }); i = 1; }
    for (; i < s.sans.length; i += 2) out.push({ n: n++, w: cell(i), b: cell(i + 1) });
    return out;
  });
  // a move as good as the answer (the deck asks the engine) is explained as itself, then the engine's choice is named
  const why = $derived(puzzle && done ? explain(puzzle, s.alsoUci || undefined) : undefined);
  /** the tags under the explanation, less what it already says (mate in 2) */
  const names = $derived(puzzle ? telling(puzzle.themes).filter((t) => !(/^mateIn\d$/.test(t) && why?.lines.some((l) => /mate/i.test(l)))).map(themeName) : []);
  /** "3 of 5" names the one on the board; the bar fills by results, so it is full after the last one */
  const prog = $derived.by(() => {
    void s.ply; void session.length;
    const pr = source.progress?.();
    if (!pr) return null;
    const recorded = !!puzzle && session[0]?.p.id === puzzle.id;
    return { at: finished ? pr.of : Math.max(1, Math.min(pr.of, pr.done + (recorded ? 0 : 1))), of: pr.of, done: pr.done };
  });
  const opp = $derived(puzzle && source.opponent ? source.opponent(puzzle) : 'Opponent');
  const facts = $derived(puzzle && source.facts && !finished ? source.facts(puzzle) : '');
  /** the session table shows ratings only when every row has one (deck cards from your games have none) */
  const rated = $derived(session.length > 0 && session.every((x) => x.p.rating));
  /** nothing was there to solve at all (an empty deck) */
  const empty = $derived(finished && !session.length && !puzzle);
  const solved = $derived(session.filter((x) => x.ok).length);
  const timeText = $derived(clockText(s.elapsed(now)));
  const spent = $derived(source.spent ? clockText(source.spent() + (running ? s.elapsed(now) : 0)) : '');
  const daily = $derived(source.key === 'daily');
  const dailyRes = $derived(daily ? progress.doc.daily[dayKey()] : undefined);
  const nextDaily = $derived.by(() => { void now; return untilTomorrow(); });

  function again() {
    if (!puzzle) return;
    practice = true;
    told = true;
    s.load(puzzle);
  }
  const soundOn = $derived(settings.sound !== 'off' && settings.volume > 0);
  function toggleSound() {
    if (soundOn) { lastVolume = settings.volume; settings.volume = 0; }
    else { if (settings.sound === 'off') settings.sound = 'wood'; settings.volume = settings.volume || lastVolume; }
  }
  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t.closest?.('input, textarea')) return;
    if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && done && !source.single) { e.preventDefault(); void next(); }
    else if ((e.key === 'h' || e.key === 'H') && !source.noHints) s.askHint();
    else if ((e.key === 'r' || e.key === 'R') && s.phase === 'wrong' && !(source.late && told)) s.retry();
    else if (e.key === 'f' || e.key === 'F') flipped = !flipped;
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="gs stage pzs" data-testid="puzzle-solve" data-source={source.key}>
  {#snippet bar(c: 'white' | 'black')}
    {#if c === s.color}<PlayerRow name="You" kind="me" color={c} testid="you-row" />
    {:else}<PlayerRow name={opp} color={c} testid="opp-row" />{/if}
  {/snippet}
  {#if empty}
    <!-- nothing to solve: no board, one plain message and somewhere to go -->
    <section class="panel pz-empty" data-testid="puzzle-empty">
      <span class="em none" aria-hidden="true">{@html icons.deck}</span>
      <h2>{head.t}</h2>
      <p>{head.d}</p>
      <div class="ea">
        <button class="btn primary" onclick={() => route.go('review')} data-testid="empty-review">{@html icons.review}Review a game</button>
        <button class="btn" onclick={() => route.puzzles('rated')} data-testid="empty-puzzles">{@html icons.puzzle}Solve puzzles</button>
        {#if onback}<button class="btn" onclick={onback} data-testid="puzzle-done">{@html icons.back}{source.backLabel ?? 'Back to puzzles'}</button>{/if}
      </div>
    </section>
  {:else}
  <!-- player bars as on the game screen, so the board is the same size in the same place -->
  {#if finished}
    <div class="gs-col pzc fin" data-testid="puzzle-finish">
      <span class="em" aria-hidden="true">{@html icons.check}</span>
      <b>{head.t}</b>
      <span class="tabular">{session.filter((x) => x.kind === 'ok').length} of {session.length} right first time{spent || session.length ? ' · ' + clockText(session.reduce((a, x) => a + x.ms, 0)) : ''}</span>
    </div>
  {:else}
    <div class="gs-col pzc">
      {@render bar(flipped ? s.color : s.color === 'white' ? 'black' : 'white')}
      <div class="gs-board"><PuzzleBoard solver={s} {flipped} /></div>
      {@render bar(flipped ? (s.color === 'white' ? 'black' : 'white') : s.color)}
    </div>
  {/if}
  <aside class="gs-side panel" aria-label="Puzzle">
    <div class="ph">
      {#if onback}<button class="icon-btn back" aria-label="Back to puzzles" onclick={onback}>{@html icons.back}</button>{/if}
      <h2>{source.title}</h2>
      <span class="hr">
        {#if source.timed && puzzle && !error && !finished}<span class="tm tabular" class:on={running} data-testid="puzzle-timer" title="Time on this puzzle">{spent || timeText}</span>{/if}
        {#if source.rated}
          <span class="rt tabular" data-testid="puzzle-rating">{progress.rating}</span>
        {/if}
        <button class="icon-btn" aria-label="Flip the board" title="Flip the board (F)" onclick={() => (flipped = !flipped)} data-testid="puzzle-flip">{@html icons.flip}</button>
        <button class="icon-btn" class:off={!soundOn} aria-label={soundOn ? 'Sound off' : 'Sound on'} title={soundOn ? 'Sound off' : 'Sound on'} onclick={toggleSound} data-testid="puzzle-sound">{@html icons.sound}</button>
      </span>
    </div>
    {#if prog}
      <div class="prog" data-testid="puzzle-progress">
        <span class="tabular">{prog.at} of {prog.of}</span>
        {#if source.sub}<span class="tabular">{source.sub}</span>{/if}
        <span class="bar"><i style="width: {(prog.done / prog.of) * 100}%"></i></span>
      </div>
    {/if}
    {#if daily && puzzle}
      <div class="prog">
        <span>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' })}</span>
        <span class="tabular">Rated {puzzle.rating}</span>
        {#if progress.dailyStreak}<span class="tabular">{progress.dailyStreak} {progress.dailyStreak === 1 ? 'day' : 'days'} in a row</span>{/if}
        {#if source.noHints}<span>Hard mode</span>{/if}
      </div>
    {/if}
    <div class="st" data-testid="puzzle-status" aria-live="polite">
      {#if mark === 'ok'}<span class="mk ok" aria-hidden="true">{@html icons.check}</span>
      {:else if mark === 'bad'}<span class="mk bad" aria-hidden="true">{@html icons.cross}</span>
      {:else if mark === 'part'}<span class="mk" aria-hidden="true">{@html icons.hint}</span>
      {:else if mark === 'shown'}<span class="mk" aria-hidden="true">{@html icons.eye}</span>
      {:else}<Avatar name={side} kind="side" side={s.color} size={30} />{/if}
      <div class="stt">
        <b>{head.t}</b>
        {#if head.d}<small>{head.d}</small>{/if}
      </div>
      {#if source.hearts && !done}
        <span class="hearts" aria-label="{hearts} tries left" data-testid="puzzle-hearts"><small class="tabular">{hearts} {hearts === 1 ? 'try' : 'tries'} left</small>{#each Array(source.hearts) as _, k (k)}<i class:gone={k >= hearts}></i>{/each}</span>
      {/if}
    </div>
    <div class="body">
      {#if note && !finished}<p class="from" data-testid="puzzle-from">{note}</p>{/if}
      {#if facts}<p class="facts tabular" data-testid="puzzle-facts">{facts}</p>{/if}
      {#if !finished}
      <div class="mv" aria-label="Moves" data-testid="puzzle-moves">
        {#each rows as r (r.n)}
          <span class="n tabular">{r.n}</span>
          {#each [r.w, r.b] as c, k (k)}
            <span class="m {c?.kind ?? ''}" title={c?.kind === 'setup' ? 'The move before the puzzle' : undefined}>{c ? c.san : k === 0 && r.w === null ? '…' : ''}{#if c?.kind === 'bad'}<i>{@html icons.cross}</i>{/if}</span>
          {/each}
        {/each}
      </div>
      {/if}
      {#if puzzle && done && !finished}
        <section class="why" data-testid="puzzle-why">
          <h3>{why?.lines.length ? 'Why it works' : 'Solution'}</h3>
          {#each why?.lines ?? [] as l (l)}<p>{l}</p>{/each}
          <p class="meta tabular" data-testid="puzzle-info">
            {#if puzzle.rating}<span>Rated {puzzle.rating}</span>{/if}
            {#if puzzle.plays}<span>Played {puzzle.plays.toLocaleString('en-GB')} times</span>{/if}
            {#if names.length}<span>{names.join(', ')}</span>{/if}
            {#if puzzle.from}<span>{puzzle.from}</span>{/if}
          </p>
        </section>
        {#if daily}
          <p class="tomorrow tabular" data-testid="daily-next">The next daily puzzle is in {nextDaily}.</p>
        {/if}
      {/if}
      {#if session.length && !source.single}
        <section class="sess" aria-label="This session" data-testid="puzzle-session" style="--cols: 20px minmax(0, 1fr){rated ? ' 48px' : ''}{session.some((x) => x.d !== null) ? ' 44px' : ''} 44px">
          <h3>This session <span class="tabular">{solved} of {session.length} solved</span></h3>
          <div class="srow sh" aria-hidden="true"><span></span><span>Theme</span>{#if rated}<span>Rating</span>{/if}{#if session.some((x) => x.d !== null)}<span>Change</span>{/if}<span>Time</span></div>
          {#each session as x, k (k)}
            <div class="srow">
              <span class="mk sm" class:ok={x.kind === 'ok'} class:bad={x.kind === 'miss'} title={x.kind === 'part' ? 'Solved after a miss or a hint' : undefined}>{@html x.kind === 'ok' ? icons.check : x.kind === 'part' ? icons.hint : icons.cross}</span>
              <span class="nm">{motifOf(x.p, source.theme)}</span>
              {#if rated}<span class="tabular">{x.p.rating}</span>{/if}
              {#if x.d !== null}<span class="tabular dl" class:up={x.d >= 0}>{x.d >= 0 ? '+' + x.d : '−' + Math.abs(x.d)}</span>{/if}
              <span class="tabular tm">{clockText(x.ms)}</span>
            </div>
          {/each}
        </section>
      {/if}
    </div>
    <div class="acts">
      {#if error}
        <button class="btn primary" onclick={() => void next()} data-testid="puzzle-next">{@html icons.retry}Try again</button>
      {:else if finished}
        {@const then = source.then?.()}
        {#if then}<button class="btn primary" onclick={then.go} data-testid="puzzle-then">{@html icons.next}{then.label}</button>{/if}
        {#if onback}<button class={then ? 'btn' : 'btn primary'} onclick={onback} data-testid="puzzle-done">{@html icons.back}{source.backLabel ?? 'Back to puzzles'}</button>{/if}
      {:else if done}
        {#if !source.single}
          <button class="btn primary" onclick={() => void next()} data-testid="puzzle-next">{@html icons.next}{source.nextLabel ?? 'Next puzzle'}</button>
        {:else if daily}
          <button class="btn primary" onclick={() => route.puzzles('rated')} data-testid="puzzle-done">{@html icons.puzzle}Solve rated puzzles</button>
        {/if}
        <div class="group">
          <button onclick={() => puzzle && analyse(puzzle, s.color, source.back ?? (source.key === 'again' ? 'history' : source.key))} data-testid="puzzle-analyse">{@html icons.analysis}Analyse</button>
          <button onclick={again} data-testid="puzzle-again">{@html icons.retry}Try it again</button>
        </div>
      {:else if s.phase === 'wrong'}
        <button class="btn primary" onclick={() => s.retry()} data-testid="puzzle-retry">{@html icons.retry}Retry</button>
        <div class="group">
          <button onclick={solution} data-testid="puzzle-solution">{@html icons.eye}Solution</button>
          {#if !source.single}<button onclick={() => void next()} data-testid="puzzle-skip">{@html icons.next}{source.nextLabel ?? 'Next puzzle'}</button>{/if}
        </div>
      {:else}
        <div class="group">
          {#if !source.noHints}<button onclick={() => s.askHint()} disabled={s.phase !== 'yours' || s.hint >= 2} data-testid="puzzle-hint">{@html icons.hint}{s.hint === 1 ? 'Show the move' : s.hint === 2 ? 'Move shown' : s.hintUsed ? 'Another hint' : 'Hint'}</button>{/if}
          <button onclick={solution} disabled={s.phase === 'setup' || !puzzle} data-testid="puzzle-solution">{@html icons.eye}Solution</button>
        </div>
      {/if}
    </div>
  </aside>
  {/if}
</div>

<style>
  /* no player bars: the side panel matches the board column, borders included */
  .pzc { border-radius: var(--r); }
  .ph .back { margin-left: -8px; }
  .tm { font-size: 14.5px; font-weight: 600; margin-right: 8px; }
  .facts { padding: 0 16px 8px; font-size: 13.5px; font-weight: 550; flex: none; }
  /* the finished set: the board's place, cleared, with the result */
  .fin { height: calc(var(--b) + var(--rows) + 2px); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; }
  .fin b { font-size: 26px; font-weight: 700; letter-spacing: -0.01em; }
  .fin span.tabular { font-size: 16px; font-weight: 550; }
  .em { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: #6f9a52; color: #fff; }
  .em :global(svg) { width: 34px; height: 34px; stroke-width: 2.4; }
  .em.none { background: var(--c3); color: var(--t1); }
  .em.none :global(svg) { stroke-width: 1.8; }
  .pz-empty { margin: auto; width: min(560px, 100%); display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 36px 32px 28px; text-align: center; }
  .pz-empty h2 { font-size: 22px; font-weight: 700; }
  .pz-empty p { font-size: 15px; line-height: 1.45; max-width: 44ch; }
  .ea { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; margin-top: 10px; }
  .ea .btn:last-child:nth-child(3) { grid-column: 1 / -1; }
  .ph h2 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .hr { margin-left: auto; display: flex; align-items: center; gap: 2px; flex: none; }
  .hr .rt { font-size: 16px; font-weight: 700; margin-right: 6px; }
  .hr .icon-btn:last-child { margin-right: -8px; }
  .hr .icon-btn.off { opacity: 0.55; }
  .delta { font-size: 14px; font-weight: 700; color: #e48a96; margin-right: 8px; }
  .delta.up { color: #9cc77f; }
  .prog { display: flex; align-items: center; gap: 14px; padding: 0 16px; height: 44px; border-bottom: 1px solid var(--hl); font-size: 14px; font-weight: 600; flex: none; }
  .prog .bar { flex: 1; height: 6px; border-radius: 3px; background: var(--c3); overflow: hidden; }
  .prog .bar i { display: block; height: 100%; background: var(--acc); transition: width 200ms ease; }
  .st { display: flex; gap: 14px; align-items: center; padding: 16px; border-bottom: 1px solid var(--hl); flex: none; min-height: 78px; }
  .mk { width: 26px; height: 26px; border-radius: 50%; flex: none; display: grid; place-items: center; background: var(--c3); color: var(--t1); }
  .mk.ok { background: #6f9a52; color: #fff; }
  .mk.bad { background: var(--wine); color: #fff; }
  .mk :global(svg) { width: 16px; height: 16px; stroke-width: 2.6; }
  .mk.sm { width: 20px; height: 20px; }
  .mk.sm :global(svg) { width: 13px; height: 13px; }
  .stt { display: grid; gap: 3px; min-width: 0; flex: 1; }
  .stt b { font-size: 19px; font-weight: 700; letter-spacing: -0.01em; }
  .stt small { font-size: 14.5px; color: var(--t1); line-height: 1.4; }
  .time { font-size: 20px; font-weight: 650; flex: none; }
  .time.stopped { font-weight: 550; }
  .hearts { display: flex; align-items: center; gap: 5px; flex: none; }
  .hearts small { font-size: 13.5px; font-weight: 600; margin-right: 4px; }
  .hearts i { width: 14px; height: 14px; border-radius: 50%; background: var(--t1); }
  .hearts i.gone { background: transparent; box-shadow: inset 0 0 0 2px var(--hl2); }
  .body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
  .mv { display: grid; grid-template-columns: 52px 1fr 1fr; align-content: start; padding: 8px 0; flex: none; }
  .mv .n { font-size: 14px; font-weight: 550; padding: 6px 0 6px 16px; }
  .mv .m { font-size: 15px; font-weight: 600; padding: 6px 8px; display: flex; align-items: center; gap: 6px; }
  .mv .m.setup { font-weight: 450; font-style: italic; }
  .mv .m.bad { color: #e48a96; }
  .mv .m i { display: grid; }
  .mv .m i :global(svg) { width: 13px; height: 13px; stroke-width: 2.6; }
  .why { border-top: 1px solid var(--hl); padding: 14px 16px 16px; display: grid; gap: 6px; flex: none; }
  h3 { font-size: 14px; font-weight: 650; display: flex; gap: 8px; align-items: baseline; }
  h3 span { font-weight: 550; margin-left: auto; }
  .why p { font-size: 15px; line-height: 1.45; }
  .from { padding: 14px 16px 6px; font-size: 15px; line-height: 1.45; font-weight: 550; flex: none; }
  .why .meta { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: 13.5px; font-weight: 550; margin-top: 4px; }
  .tomorrow { border-top: 1px solid var(--hl); padding: 14px 16px; font-size: 14.5px; font-weight: 600; flex: none; }
  .sess { border-top: 1px solid var(--hl); padding: 12px 0 6px; flex: none; margin-top: auto; }
  .sess h3 { padding: 0 16px 6px; }
  .srow { display: grid; grid-template-columns: var(--cols); gap: 10px; align-items: center; padding: 6px 16px; font-size: 14px; font-weight: 550; }
  .srow .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .srow .dl { color: #e48a96; font-weight: 650; text-align: right; }
  .srow .dl.up { color: #9cc77f; }
  .srow .tm { text-align: right; }
  .srow.sh { font-size: 12.5px; font-weight: 650; padding-top: 2px; padding-bottom: 2px; }
  .srow.sh span:nth-child(n + 3) { text-align: right; }
  .acts { display: grid; gap: 8px; padding: 12px; border-top: 1px solid var(--hl); flex: none; }
  .acts .btn { width: 100%; }
</style>
