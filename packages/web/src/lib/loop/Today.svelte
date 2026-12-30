<script lang="ts">
  import { untrack } from 'svelte';
  import { route } from '../route.svelte';
  import { icons } from '../icons';
  import { play } from '../play-state.svelte';
  import PuzzleSolve from '../puzzles/PuzzleSolve.svelte';
  import LessonPlay from '../learn/LessonPlay.svelte';
  import { deckSource, themeRound } from './sources';
  import { today, GAME_TC, type Part, type PartKey } from './today-state.svelte';
  import { loop } from './loop.svelte';
  import { weakest } from './weak';
  import { LEVELS } from './skills';
  import { themeName } from '../puzzles/themes';
  import { addDays, dayOf } from './core';
  import Info from '../Info.svelte';

  /** The Daily Session: the four parts on one page, each opened in turn. */
  const part = $derived(route.hash as PartKey | '');
  const parts = $derived(today.parts());
  const plan = $derived(today.plan());
  const done = $derived(today.done(parts));
  const nextPart = $derived(parts.find((p) => !p.done && p.key !== 'game') ?? parts.find((p) => !p.done));
  const mins = $derived(today.minutes(parts));
  const st = $derived(loop.streak());
  const focus = $derived(weakest(today.skills()));
  const todayKey = dayOf(Date.now());
  const counted = $derived(new Set(loop.days()));
  const week = $derived(Array.from({ length: 7 }, (_, i) => { const d = addDays(todayKey, i - 6); return { d, xp: loop.xpOn(d), counted: counted.has(d), wd: new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' }) }; }));
  $effect(() => { void today.pack; today.fix(); });
  $effect(() => { void parts; today.settle(); });

  const back = { label: 'Back to Today', key: '', mode: 'today' as const };
  /** a part's round is made once when it opens: answering changes the counts, and the round must not change under you */
  const source = $derived.by(() => {
    const k = part;
    return untrack(() => {
      if (k === 'cards') return deckSource({ key: 'today-cards', backLabel: 'Back to Today', back, then: thenOf('cards') });
      if (k === 'puzzles') {
        const left = today.parts().find((p) => p.key === 'puzzles')?.left ?? 0;
        const th = today.plan().theme;
        return themeRound(th, Math.max(1, left), { title: themeName(th), backLabel: 'Back to Today', back, then: thenOf('puzzles') });
      }
      return null;
    });
  });
  const lesson = $derived.by(() => { const k = part; return untrack(() => (k === 'lesson' ? today.plan().lesson : undefined)); });
  const toToday = () => route.go('today');
  function open(k: PartKey) {
    if (k === 'game') { play.tcId = GAME_TC; play.saveSetup(); if (play.phase === 'over') play.newGame(); route.go('play'); return; }
    route.go('today', k);
  }
  /** after a part: the next one not done, by its own name */
  function thenOf(after: PartKey) {
    return () => {
      const n = today.parts().find((p) => !p.done && p.key !== after && p.key !== 'game');
      return n ? { label: 'Next: ' + n.line, go: () => open(n.key) } : { label: 'Back to Today', go: toToday };
    };
  }
  const icon: Record<PartKey, string> = { cards: icons.deck, puzzles: icons.puzzle, lesson: icons.learn, game: icons.play };
  const startLabel = (p: Part | undefined) => (!p ? '' : p.key === 'cards' ? 'Solve the cards' : p.key === 'puzzles' ? 'Solve the puzzles' : p.key === 'lesson' ? 'Do the lesson step' : 'Set up the game');
</script>

{#key part}
  {#if part === 'cards' && source}
    <PuzzleSolve {source} onback={toToday} />
  {:else if part === 'puzzles' && source}
    <PuzzleSolve {source} onback={toToday} />
  {:else if part === 'lesson' && lesson}
    <LessonPlay {lesson} where="Today" onback={toToday} backLabel="Back to Today" />
  {:else}
    <div class="td" data-testid="today">
      <section class="panel sess" aria-label="Today's session">
        <div class="ph"><h2>Today's session</h2>{#if !done && mins}<span class="ps tabular">About {mins} {mins === 1 ? 'minute' : 'minutes'}</span>{/if}</div>
        {#if done}
          <div class="moment" data-testid="today-done">
            <span class="big" aria-hidden="true">{@html icons.check}</span>
            <span class="mt"><b>Done for today</b><small class="tabular">{loop.xpToday} XP today{st.days ? ' · ' + st.days + (st.days === 1 ? ' day' : ' days') + ' in a row' : ''}{st.days && st.days === st.best && st.days > 1 ? ', your best' : ''}</small></span>
          </div>
        {/if}
        <ol class="parts">
          {#each parts as p (p.key)}
            <li class="part" class:done={p.done} data-testid="today-part" data-part={p.key} data-done={p.done ? '1' : '0'}>
              <button class="pr" onclick={() => open(p.key)} disabled={p.done && p.key !== 'game'} data-testid="today-open-{p.key}">
                <span class="ic">{@html p.done ? icons.check : icon[p.key]}</span>
                <span class="pt"><b>{p.name}</b><small>{p.line}</small></span>
                {#if !p.done}<span class="go">{p.key === 'game' ? 'Set up' : 'Start'}{@html icons.chev}</span>{/if}
              </button>
            </li>
          {/each}
        </ol>
        <div class="foot">
          {#if done}
            {#if parts.find((p) => p.key === 'game' && !p.done)}<button class="btn primary" onclick={() => open('game')} data-testid="today-game">{@html icons.play}Play the game</button>{/if}
            <button class="btn" onclick={() => route.puzzles('rated')} data-testid="today-more">{@html icons.puzzle}Solve more puzzles</button>
            <button class="btn" onclick={() => route.go('progress')} data-testid="today-progress">{@html icons.progress}Progress</button>
          {:else if nextPart}
            <button class="btn primary go" onclick={() => open(nextPart.key)} data-testid="today-start">{@html icons.play}{startLabel(nextPart)}</button>
          {/if}
        </div>
      </section>
      <section class="panel why" aria-label="Why these">
        <div class="ph"><h2>Why these</h2><Info label="What the levels mean"><p>Each skill has a level from your puzzles, lessons, Mistake Deck cards and real games: Seen, Learning, Solid, Strong, Mastered. Progress shows them all.</p></Info></div>
        <div class="wb">
          {#if focus.length}
            <ol class="wk">
              {#each focus as s (s.key)}
                <li data-testid="today-weak"><b>{s.name}</b><small>{[s.misses ? s.misses + (s.misses === 1 ? ' miss' : ' misses') + ' in your games' : '', s.puzzles.n ? Math.round((s.puzzles.ok / s.puzzles.n) * 100) + '% of ' + s.puzzles.n + (s.puzzles.n === 1 ? ' puzzle' : ' puzzles') : '', LEVELS[s.level]].filter(Boolean).join(' · ')}</small></li>
              {/each}
            </ol>
          {:else}
            <p class="lead">Nothing to go on yet, so today's puzzles are {themeName(plan.theme).toLowerCase()}, one of the core ideas.</p>
          {/if}
          <dl class="facts">
            <div><dt>Puzzles</dt><dd>{themeName(plan.theme)}, 100 below your rating</dd></div>
            <div><dt>Lesson</dt><dd>{plan.lesson ? plan.lesson.title + (plan.why ? ' (' + plan.why.toLowerCase() + ')' : ' (next on the path)') : 'Every lesson done'}</dd></div>
            <div><dt>Game</dt><dd>{GAME_TC.replace('+', ' + ')} against {play.chosen().name}, or online</dd></div>
          </dl>
        </div>
      </section>
      <section class="panel wkp" aria-label="This week" data-testid="today-week">
        <div class="ph"><h2>This week</h2><span class="ps tabular">{st.days ? st.days + (st.days === 1 ? ' day' : ' days') + ' in a row' : 'No streak yet'} · best {st.best} · {st.freezes} {st.freezes === 1 ? 'freeze' : 'freezes'}</span></div>
        <ol class="days">
          {#each week as w (w.d)}
            <li class:on={w.d === todayKey} class:counted={w.counted}>
              <small>{w.wd}</small>
              <span class="dm" aria-label={w.counted ? 'Counted' : 'Not counted'}>{#if w.counted}{@html icons.check}{/if}</span>
              <b class="tabular">{w.xp} XP</b>
            </li>
          {/each}
        </ol>
      </section>
    </div>
  {/if}
{/key}

<style>
  .td { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 24px; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 20px; align-content: start; align-items: stretch; }
  .sess, .why { display: flex; flex-direction: column; min-width: 0; }
  .ps { margin-left: auto; font-size: 14px; font-weight: 600; }
  .moment { display: flex; align-items: center; gap: 18px; padding: 22px 20px; border-bottom: 1px solid var(--hl); }
  .big { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: #6f9a52; color: #fff; flex: none; }
  .big :global(svg) { width: 30px; height: 30px; stroke-width: 2.6; }
  .mt { display: grid; gap: 4px; }
  .mt b { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
  .mt small { font-size: 15px; font-weight: 550; }
  .parts { list-style: none; display: grid; margin: 0; padding: 0; }
  .part { border-bottom: 1px solid var(--hl); }
  .pr { appearance: none; border: 0; background: transparent; color: var(--t1); font: inherit; text-align: left; width: 100%; display: flex; align-items: center; gap: 16px; height: 84px; padding: 0 20px; cursor: pointer; }
  .pr:hover:not(:disabled) { background: var(--hov); }
  .pr:disabled { cursor: default; }
  .pr:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .ic { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--c3); color: var(--t1); flex: none; }
  .ic :global(svg) { width: 20px; height: 20px; }
  .part.done .ic { background: #6f9a52; color: #fff; }
  .part.done .ic :global(svg) { stroke-width: 2.6; }
  .pt { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .pt b { font-size: 16px; font-weight: 700; }
  .pt small { font-size: 14.5px; color: var(--t1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .go { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 600; flex: none; }
  .go :global(svg) { width: 16px; height: 16px; }
  .foot { margin-top: auto; display: flex; justify-content: flex-end; gap: 10px; padding: 16px 20px; }
  .foot .btn { min-width: 200px; }
  .wb { flex: 1; display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; }
  .lead { font-size: 15px; line-height: 1.45; }
  .wk { list-style: none; margin: 0; padding: 0; display: grid; }
  .wk li { display: grid; gap: 3px; padding: 10px 0; border-bottom: 1px solid var(--hl); }
  .wk li:first-child { padding-top: 2px; }
  .wk b { font-size: 15px; font-weight: 650; }
  .wk small { font-size: 13.5px; color: var(--t1); }
  .facts { display: grid; gap: 10px; padding-top: 6px; margin-top: auto; }
  .facts div { display: grid; grid-template-columns: 80px minmax(0, 1fr); gap: 12px; font-size: 14.5px; }
  .facts dt { font-weight: 650; }
  .wkp { grid-column: 1 / -1; }
  /* the week's cells stay inside the panel's rounded corners (today's fill in the last cell too) */
  .wkp { overflow: hidden; }
  .days { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .days li { display: grid; justify-items: center; gap: 10px; padding: 18px 8px 20px; }
  .days li + li { border-left: 1px solid var(--hl); }
  .days li.on { background: var(--c2); }
  .days small { font-size: 13.5px; font-weight: 650; }
  .days b { font-size: 14.5px; font-weight: 650; }
  .dm { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; box-shadow: inset 0 0 0 2px var(--hl2); }
  .counted .dm { background: #6f9a52; color: #fff; box-shadow: none; }
  .dm :global(svg) { width: 18px; height: 18px; stroke-width: 2.6; }
</style>
