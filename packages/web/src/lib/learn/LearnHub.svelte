<script lang="ts">
  import { B } from '../base';
  import Info from '../Info.svelte';
  import LearnBoard from './LearnBoard.svelte';
  import { icons } from '../icons';
  import { LIB_PICKS } from '../library/counts';
  import { route, linkClick } from '../route.svelte';
  import { learn, PASS, starsOf } from './progress.svelte';
  import { LADDER } from './drills';
  import { thumbOf } from './thumb';
  import { settings } from '../settings.svelte';
  import type { Lesson, Pack, Step } from './types';
  import { deck, ROUND } from '../loop/deck.svelte';
  import { loop } from '../loop/loop.svelte';
  import { progress as puzzles } from '../puzzles/progress.svelte';

  let { pack, go }: { pack: Pack; go: (sub: string) => void } = $props();
  const units = $derived(pack.units);
  const nx = $derived(learn.next(units));
  const c = $derived(learn.counts(pack));
  const dk = $derived(deck.counts());
  const streak = $derived(loop.streak().days);
  const started = $derived(c.done > 0);
  let unfold = $state<Record<string, boolean>>({});
  let pathW = $state(1200);
  /** nodes per row: as many as fit at 132 px; every unit uses the same columns, so the spacing never changes unit to unit,
      and a unit that needs two rows splits evenly (6 and 6, never 11 and 1) */
  const maxRow = $derived(Math.max(3, Math.floor((pathW - 40) / 132)));
  const perRow = (n: number) => Math.ceil(n / Math.ceil(n / maxRow));
  const rowsOf = <T,>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, r) => xs.slice(r * n, r * n + n));

  /** the board a lesson is about: its first idea screen (with its arrows), or its first position */
  const firstIdea = (l: Lesson): Step => l.steps.find((s) => s.t === 'idea') ?? l.steps[0];
  const heroStep = $derived(nx ? firstIdea(nx.lesson) : null);

  function stateOf(i: number, j: number, l: Lesson): { cls: string; t: string } {
    const r = learn.doc.lessons[l.id];
    if (r) return r.best >= PASS ? { cls: 'ok', t: l.check ? 'Done' : 'Mastered' } : { cls: 'done', t: l.check ? 'Not passed' : 'Done' };
    if (learn.complete(units, i)) return { cls: 'open', t: 'Open' };
    if (!learn.lessonOpen(units, i, j)) return { cls: 'locked', t: 'Locked' };
    return { cls: 'open', t: nx?.lesson.id === l.id ? 'Up next' : 'Open' };
  }
  const steps = (l: Lesson) => l.steps.length;
  const ladderOpen = (i: number) => i === 0 || (learn.doc.drills[LADDER[i - 1].id]?.best ?? 0) >= LADDER[i - 1].target;
  const blindOpen = $derived(ladderOpen(LADDER.length));
  /** the six drills and blind tactics: seven rows, so the count is of seven (blind counts once a run is done) */
  const blindDone = $derived(Object.keys(puzzles.doc.best.blind ?? {}).length > 0);
  const ladderPassed = $derived(LADDER.filter((d) => (learn.doc.drills[d.id]?.best ?? 0) >= d.target).length + (blindDone ? 1 : 0));
  const nextEnd = $derived(pack.endgames.find((e) => !learn.done(e.id))?.id);
  const PICK_ICON: Record<string, string> = { openings: icons.secOpenings, endgames: icons.secEndgames, checkmates: icons.secMates, tactics: icons.secTactics, glossary: icons.secGlossary, rules: icons.secRules, games: icons.secGames };
  const lock = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
</script>

<div class="lh" data-testid="learn-hub">
  <div class="top">
    <section class="panel bip-panel hero" aria-label="Your next lesson" data-testid="learn-next">
      {#if nx && heroStep}
        <!-- a preview: the position only; rings and arrows mean something only next to their step's text, in the lesson -->
        <div class="bip"><LearnBoard fen={heroStep.fen} orientation={heroStep.flip ? 'black' : 'white'} readOnly testid="learn-hero-board" /></div>
        <div class="hp">
          <span class="kick">Unit {nx.unit.n} · {nx.lesson.check ? 'Test' : 'Lesson ' + (nx.j + 1)}</span>
          <h2 class="pt">{nx.lesson.title}</h2>
          <p class="bio">{nx.lesson.about}</p>
          <p class="meta tabular">{steps(nx.lesson)} steps{nx.lesson.check ? ' · ' + Math.round(PASS * 100) + '% to pass' : ''}</p>
          <span class="grow"></span>
          <a class="btn primary go-btn" href="{B}learn/lesson/{nx.lesson.id}" onclick={(e) => linkClick(e, () => go('lesson/' + nx.lesson.id))} data-testid="learn-start">{@html icons.play}{started ? 'Continue' : 'Start'}</a>
        </div>
      {:else}
        <div class="hp">
          <span class="kick">The path</span>
          <h2 class="pt">All {units.length} units done</h2>
        </div>
      {/if}
    </section>
    <section class="panel side" aria-label="Your progress">
      <div class="ph"><h2>Your progress</h2><Info label="How progress works"><p>A lesson is done when you finish it, and mastered at {Math.round(PASS * 100)}% right first time (three stars). Every exercise comes back in Practice: a day later, then three days, a week and three weeks. A real position you miss goes into the Mistake Deck instead, with your game mistakes and missed puzzles. Lessons, games, puzzles and cards all count toward one streak (see Progress).</p></Info></div>
      <div class="stats">
        <div class="srow"><span>Lessons done</span><b class="tabular" data-testid="learn-counts">{c.done} of {c.lessons}</b></div>
        <span class="pbar" aria-hidden="true"><i style="width: {(c.done / Math.max(1, c.lessons)) * 100}%"></i></span>
        <div class="srow"><span>Mastered</span><b class="tabular">{c.mastered}</b></div>
        {#if streak}<div class="srow"><span>Streak</span><b class="tabular">{streak} {streak === 1 ? 'day' : 'days'}</b></div>{/if}
      </div>
      <div class="prac">
        <b>Practice</b>
        {#if c.cards}<span class="tabular" data-testid="learn-due-line"><b data-testid="learn-due">{c.due}</b> due</span>{:else}<span>Nothing to practise yet</span>{/if}
        {#if c.due}<button class="btn" onclick={() => go('review')} data-testid="learn-review">{@html icons.retry}Practise</button>{/if}
      </div>
      <div class="prac" data-testid="learn-deck">
        <b>Mistake Deck</b>
        {#if dk.all}<span class="tabular"><b data-testid="learn-deck-due">{dk.due}</b> due</span>{:else}<span>Your mistakes come here</span>{/if}
        {#if dk.due}<button class="btn" onclick={() => go('deck')} data-testid="learn-deck-open">{@html icons.deck}Solve</button>{/if}
      </div>
    </section>
  </div>

  <section class="panel libp" aria-label="Library" data-testid="learn-library">
    <div class="ph"><h2>Library</h2><a class="more" href="{B}learn/library" onclick={(e) => linkClick(e, () => go('library'))} data-testid="learn-library-open">All sections{@html icons.chev}</a></div>
    <!-- one entry from each section to start with, not the sections again (they are the Library's tabs) -->
    <div class="libs">
      {#each LIB_PICKS as p (p.path)}
        {@const k = p.path.split('/')[0]}
        <a href="{B}learn/library/{p.path}" onclick={(e) => linkClick(e, () => go('library/' + p.path))} data-testid="learn-library-{k}"><span class="li">{@html PICK_ICON[k]}</span><b>{p.name}</b><small>{p.what}</small></a>
      {/each}
    </div>
  </section>

  <section class="panel path" aria-label="The path" data-testid="learn-path" bind:clientWidth={pathW}>
    <div class="ph"><h2>The path</h2><Info label="How the path works"><p>Lessons open one after another. A unit ends with a test: {Math.round(PASS * 100)}% right first time passes it and opens the next unit. A unit you already know can be skipped with its test.</p></Info></div>
    {#each units as u, i (u.id)}
      {@const open = learn.open(units, i)}
      {@const complete = learn.complete(units, i)}
      {@const done = u.lessons.filter((l) => learn.done(l.id)).length}
      {@const check = u.lessons.find((l) => l.check)}
      {@const folded = complete && !unfold[u.id]}
      <div class="unit" class:locked={!open} data-testid="learn-unit" data-unit={u.id} data-open={open ? '1' : '0'}>
        <div class="uh">
          <span class="un tabular">Unit {u.n}</span>
          <span class="ut"><b>{u.title}</b><small>{u.about}</small></span>
          {#if complete}<span class="us ok">{@html icons.check}Done</span><button class="btn small" onclick={() => (unfold = { ...unfold, [u.id]: !unfold[u.id] })} data-testid="learn-unfold">{folded ? 'Show lessons' : 'Hide lessons'}</button>
          {:else if open}<span class="us tabular">{done} of {u.lessons.length} done</span>
          {:else if check}<a class="btn small" href="{B}learn/lesson/{check.id}" onclick={(e) => linkClick(e, () => go('lesson/' + check.id))} data-testid="learn-testout">{@html lock}Skip with the test</a>
          {/if}
        </div>
        {#if !folded}
          {#each rowsOf(u.lessons.map((l, j) => ({ l, j })), perRow(u.lessons.length)) as row, ri (ri)}
          <ol class="trail" style="--cols: {maxRow}">
            {#each row as { l, j } (l.id)}
              {@const st = stateOf(i, j, l)}
              {@const r = learn.doc.lessons[l.id]}
              {@const th = thumbOf(l)}
              <li class="node {st.cls}" class:next={nx?.lesson.id === l.id}>
                <svelte:element this={st.cls === 'locked' ? 'span' : 'a'} class="tile" class:off={st.cls === 'locked'} href={st.cls === 'locked' ? undefined : B + 'learn/lesson/' + l.id} role={st.cls === 'locked' ? 'link' : undefined} aria-disabled={st.cls === 'locked' ? 'true' : undefined} onclick={(e: MouseEvent) => { if (st.cls !== 'locked') linkClick(e, () => go('lesson/' + l.id)); }} data-testid="learn-lesson" data-lesson={l.id} data-state={st.cls}>
                  <span class="thumb">
                    {#if l.check}<span class="flagt">{@html icons.flag}</span>
                    {:else if th.piece}<span class="pc" style="background-image: url('{B}pieces/{settings.pieces}/{th.piece}.svg')"></span>
                    {:else}<span class="tx">{th.text}</span>{/if}
                    {#if st.cls === 'ok' || st.cls === 'done'}<span class="badge {st.cls}">{@html icons.check}</span>{/if}
                  </span>
                  <span class="nn tabular" class:hide={l.check}>{l.check ? 'Test' : 'Lesson ' + (j + 1)}</span>
                  <b>{l.title}</b>
                  {#if r}<span class="stars" aria-label="{starsOf(r.best)} of 3 stars">{#each [1, 2, 3] as s (s)}<i class:on={s <= starsOf(r.best)}>★</i>{/each}</span>
                  {:else if nx?.lesson.id === l.id}<span class="go">Up next</span>{/if}
                  <span class="sr-only">, {st.t}</span>
                </svelte:element>
              </li>
            {/each}
          </ol>
          {/each}
        {/if}
      </div>
    {/each}
  </section>

  <div class="two">
    <section class="panel" id="learn-endgames" aria-label="Endgame school" data-testid="learn-endgames">
      <div class="ph"><h2>Endgame school</h2><Info label="How the endgame school works"><p>Each lesson ends with a position to play out against best play, and every move you make is checked: a move that gives the result away can be taken back. Work down the list in order.</p></Info><span class="ps tabular">{c.passed} of {c.endgames} done</span></div>
      <div class="rows">
        {#each pack.endgames as e, i (e.id)}
          {@const th = thumbOf(e)}
          <a class="row" href="{B}learn/lesson/{e.id}" onclick={(ev) => linkClick(ev, () => go('lesson/' + e.id))} data-testid="learn-endgame" data-lesson={e.id}>
            <span class="lv tabular">{i + 1}</span>
            <span class="ico">{#if th.piece}<span class="pc" style="background-image: url('{B}pieces/{settings.pieces}/w{th.piece.slice(1)}.svg')"></span>{:else}{th.text}{/if}</span>
            <span class="rt"><b>{e.title}</b><small>{e.about}</small></span>
            <span class="rs">{#if learn.done(e.id)}{@html icons.check}Done{:else if nextEnd === e.id}Up next{/if}</span>
            {@html icons.chev}
          </a>
        {/each}
      </div>
    </section>
    <section class="panel" id="learn-vision" aria-label="Visualisation" data-testid="learn-vision">
      <div class="ph"><h2>Visualisation</h2><Info label="How the drills work"><p>Drills that train you to see the board in your head. Each opens the next once you reach its target, and the last opens blind tactics in Puzzles.</p></Info><span class="ps tabular">{ladderPassed} of {LADDER.length + 1} passed</span></div>
      <div class="rows">
        {#each LADDER as d, i (d.id)}
          {@const open = ladderOpen(i)}
          {@const b = learn.doc.drills[d.id]?.best}
          <svelte:element this={open ? 'a' : 'span'} class="row" class:off={!open} href={open ? B + 'learn/drill/' + d.id : undefined} role={open ? undefined : 'link'} aria-disabled={open ? undefined : 'true'} onclick={(e: MouseEvent) => { if (open) linkClick(e, () => go('drill/' + d.id)); }} data-testid="learn-drill" data-drill={d.id} data-open={open ? '1' : '0'}>
            <span class="lv tabular">{i + 1}</span>
            <span class="ico">{@html open ? icons.eye : lock}</span>
            <span class="rt"><b>{d.name}</b><small>{open ? d.about : LADDER[i - 1].target + ' in ' + LADDER[i - 1].name + ' opens this'}</small></span>
            <span class="rs tabular">{#if open && b !== undefined}{#if b >= d.target}{@html icons.check}{/if}Best {b} · target {d.target}{:else if open}Target {d.target}{/if}</span>
            {@html icons.chev}
          </svelte:element>
        {/each}
        <svelte:element this={blindOpen ? 'a' : 'span'} class="row" class:off={!blindOpen} href={blindOpen ? B + 'puzzles/blind' : undefined} role={blindOpen ? undefined : 'link'} aria-disabled={blindOpen ? undefined : 'true'} onclick={(e: MouseEvent) => { if (blindOpen) linkClick(e, () => route.puzzles('blind')); }} data-testid="learn-drill" data-drill="blind" data-open={blindOpen ? '1' : '0'}>
          <span class="lv tabular">{LADDER.length + 1}</span>
          <span class="ico">{@html blindOpen ? icons.puzzle : lock}</span>
          <span class="rt"><b>Blind tactics</b><small>{blindOpen ? 'The board stops a few moves early: play the puzzle in your head.' : LADDER.at(-1)!.target + ' in ' + LADDER.at(-1)!.name + ' opens this'}</small></span>
          <span class="rs">{#if blindOpen}In Puzzles{/if}</span>
          {@html icons.chev}
        </svelte:element>
      </div>
    </section>
  </div>
</div>

<style>
  .lh { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 24px; display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; gap: 20px; align-content: start; }
  .top { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 20px; align-items: stretch; }
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  /* board in a panel (app.css .bip): 296 inside the 1 px border, a whole multiple of 8 */
  .hero { display: flex; height: 298px; }
  .hp { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; padding: 22px 24px; }
  .kick { font-size: 14px; font-weight: 650; }
  .pt { font-size: 26px; font-weight: 750; }
  .bio { font-size: 16px; line-height: 1.45; }
  .meta { font-size: 14.5px; font-weight: 600; }
  .grow { flex: 1; }
  .go-btn { align-self: stretch; }
  .hp .bio { max-width: 52ch; }
  .side { display: flex; flex-direction: column; overflow: hidden; }
  .icon-btn.on { background: var(--c3); }
  .stats { display: grid; gap: 10px; padding: 18px 20px; border-bottom: 1px solid var(--hl); flex: 1; align-content: center; }
  .srow { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 15.5px; font-weight: 600; }
  .srow b { font-size: 20px; font-weight: 750; }
  .pbar { height: 8px; border-radius: 4px; background: var(--c3); overflow: hidden; }
  .pbar i { display: block; height: 100%; background: #6f9a52; }
  .prac { display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 20px; flex: none; }
  .prac > b { font-size: 15.5px; font-weight: 700; }
  .prac > span { font-size: 14.5px; margin-right: auto; }
  .prac > span b { font-weight: 750; }
  .prac .btn { flex: none; }
  .prac + .prac { border-top: 1px solid var(--hl); }
  .libp { overflow: hidden; }
  .libs { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .libs a { text-decoration: none; appearance: none; border: 0; border-left: 1px solid var(--hl); background: transparent; color: var(--t1); display: grid; justify-items: center; align-content: center; gap: 4px; height: 104px; padding: 0 10px; cursor: pointer; font: inherit; text-align: center; }
  .libs a:first-child { border-left: 0; }
  .libs a:hover { background: var(--hov); }
  .libs b { font-size: 15px; font-weight: 650; white-space: nowrap; }
  .libs small { font-size: 13.5px; font-weight: 550; white-space: nowrap; }
  .li { color: var(--acc); display: grid; place-items: center; margin-bottom: 4px; }
  .li :global(svg) { width: 28px; height: 28px; }
  .ps { margin-left: auto; font-size: 14px; font-weight: 600; }
  .unit { border-bottom: 1px solid var(--hl); }
  .unit:last-child { border-bottom: 0; }
  .uh { display: flex; align-items: baseline; gap: 16px; padding: 16px 20px; }
  .un { font-size: 14px; font-weight: 700; width: 56px; flex: none; }
  .ut { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .ut b { font-size: 18px; font-weight: 700; }
  .ut small { font-size: 14px; }
  .uh .btn, .us { align-self: center; }
  .us { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 650; flex: none; }
  .us :global(svg), .uh .btn :global(svg) { width: 16px; height: 16px; stroke-width: 2.2; }
  .us.ok :global(svg) { color: #9cc77f; stroke-width: 2.6; }
  .trail { list-style: none; margin: 0; padding: 4px 20px 22px; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); position: relative; }
  /* one column width for every unit: the same spacing on every row of the path */
  .node { min-width: 0; position: relative; display: flex; justify-content: center; }
  .node::before { content: ''; position: absolute; top: 46px; left: 50%; width: 100%; height: 4px; background: var(--c3); border-radius: 2px; }
  .node:last-child::before { display: none; }
  .node.ok::before, .node.done::before { background: #6f9a52; }
  .node > .tile { position: relative; z-index: 1; appearance: none; border: 0; background: transparent; color: var(--t1); font: inherit; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 0 6px; text-align: center; width: 100%; max-width: 160px; }
  .node > .tile.off { cursor: default; }
  /* locked: the thumbnail dims, the words stay readable (no grey text) */
  /* locked tiles dim what is on them, not the tile: the tile stays opaque, so the line between lessons stops at its edge */
  .unit.locked .node .thumb > *, .node.locked .thumb > * { opacity: 0.5; }
  .thumb { position: relative; width: 96px; height: 96px; border-radius: 16px; display: grid; place-items: center; background: var(--c2); border: 2px solid var(--hl2); transition: transform 120ms ease, border-color 120ms ease; }
  .pc { width: 72px; height: 72px; background-size: contain; background-repeat: no-repeat; background-position: center; }
  .tx { font-size: 34px; font-weight: 800; letter-spacing: -0.02em; }
  .node > .tile:not(.off):hover .thumb { transform: translateY(-2px); border-color: var(--t1); }
  /* one line round the next lesson: its own border in the accent */
  .node.next .thumb { border-color: var(--acc); }
  .node.ok .thumb, .node.done .thumb { border-color: #6f9a52; }
  .flagt { display: grid; place-items: center; }
  .flagt :global(svg) { width: 38px; height: 38px; }
  .badge { position: absolute; right: -8px; top: -8px; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; border: 2px solid var(--c1); }
  .badge.ok, .badge.done { background: #6f9a52; color: #fff; }
  .badge :global(svg) { width: 15px; height: 15px; stroke-width: 2.6; }
  .nn { font-size: 13px; font-weight: 650; }
  .nn.hide { visibility: hidden; }
  .node b { font-size: 14.5px; font-weight: 650; line-height: 1.25; }
  .go { font-size: 13px; font-weight: 700; color: var(--acc); }
  .stars { display: flex; gap: 3px; font-size: 19px; line-height: 1; }
  .stars i { font-style: normal; color: var(--c3); }
  .stars i.on { color: var(--acc); }
  .node > .tile:focus-visible, .row:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; border-radius: 12px; }
  .two .panel { display: flex; flex-direction: column; }
  .rows { display: grid; grid-auto-rows: minmax(66px, auto); }
  .row { appearance: none; border: 0; border-bottom: 1px solid var(--hl); background: transparent; color: var(--t1); font: inherit; display: flex; align-items: center; gap: 14px; padding: 8px 20px; cursor: pointer; text-align: left; }
  .row:last-child { border-bottom: 0; }
  .row:hover:not(.off) { background: var(--c2); }
  .row.off { cursor: default; }
  .row.off .ico { opacity: 0.6; }
  a.row, .node > a.tile { text-decoration: none; }
  .row > :global(svg) { width: 16px; height: 16px; flex: none; }
  .lv { width: 22px; font-size: 14px; font-weight: 700; flex: none; }
  .ico { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border-radius: 10px; background: var(--c2); font-size: 15px; font-weight: 800; }
  .ico .pc { width: 34px; height: 34px; }
  .ico :global(svg) { width: 20px; height: 20px; }
  .rt { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .rt b { font-size: 15px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rt small { font-size: 13.5px; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .rs { font-size: 13.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; flex: none; white-space: nowrap; }
  .rs :global(svg) { width: 14px; height: 14px; stroke-width: 2.4; }
</style>
