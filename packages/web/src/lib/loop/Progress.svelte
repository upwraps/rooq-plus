<script lang="ts">
  import Info from '../Info.svelte';
  import { route } from '../route.svelte';
  import { icons } from '../icons';
  import { loop } from './loop.svelte';
  import { deck, ROUND } from './deck.svelte';
  import { today } from './today-state.svelte';
  import { weakest, type SkillState } from './weak';
  import { GROUPS, LEVELS } from './skills';
  import { XP, FREEZE_MAX, FREEZE_EVERY, addDays, dayOf, stillNeeded, type Act } from './core';
  import RatingCard from '../puzzles/RatingCard.svelte';
  import { history } from '../history.svelte';
  import { whenText } from './sources';

  /** Progress: XP, the streak and its freezes, the Mistake Deck and the mastery map */
  const st = $derived(loop.streak());
  const dk = $derived(deck.counts());
  const skills = $derived(today.skills());
  const focus = $derived(new Set(weakest(skills).map((s) => s.key)));
  const todayKey = dayOf(Date.now());
  const week = $derived(Array.from({ length: 7 }, (_, i) => { const d = addDays(todayKey, i - 6); return { d, xp: loop.xpOn(d), wd: new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' }) }; }));
  const weekXp = $derived(week.reduce((s, x) => s + x.xp, 0));
  const peak = $derived(Math.max(50, ...week.map((x) => x.xp)));
  const days = (n: number) => n + (n === 1 ? ' day' : ' days');
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  /** nothing on the map yet: one line, not 27 rows of "Not started" */
  const games = $derived(history.stats);
  const online = $derived(history.games.filter((g) => g.opp === 'online').length);

  /** the map in two balanced columns */
  const cols = [['Tactics', 'Mates'], ['Endgames', 'Phases', 'Visualisation']] as const;
  const byGroup = $derived(Object.fromEntries(GROUPS.map((g) => [g, skills.filter((s) => s.group === g)])) as Record<string, SkillState[]>);
  function evidence(s: SkillState): string {
    if (s.drill) return s.drillBest ? 'Best ' + s.drillBest + ' · target ' + s.drillTarget : '';
    return [
      s.puzzles.n ? Math.round((s.puzzles.ok / s.puzzles.n) * 100) + '% of ' + s.puzzles.n + (s.puzzles.n === 1 ? ' puzzle' : ' puzzles') : '',
      s.misses ? s.misses + (s.misses === 1 ? ' miss' : ' misses') + ' in games' : '',
      s.used ? 'found in ' + s.used + (s.used === 1 ? ' game' : ' games') : '',
      s.lessons.of && s.lessons.done ? s.lessons.done + ' of ' + s.lessons.of + (s.lessons.of === 1 ? ' lesson' : ' lessons') : '',
      s.cards ? s.cards + (s.cards === 1 ? ' card' : ' cards') : '',
    ].filter(Boolean).slice(0, 2).join(' · ');
  }
  /** everything, for the row's tooltip */
  function evidenceAll(s: SkillState): string {
    if (s.drill) return evidence(s);
    return [s.puzzles.n ? Math.round((s.puzzles.ok / s.puzzles.n) * 100) + '% of ' + s.puzzles.n + (s.puzzles.n === 1 ? ' puzzle' : ' puzzles') + ' right' : '', s.misses ? s.misses + ' missed in your games' : '', s.used ? 'found in ' + s.used + ' games' : '', s.lessons.of ? s.lessons.done + ' of ' + s.lessons.of + ' lessons done' : '', s.cards ? s.cards + ' deck cards' : ''].filter(Boolean).join('\n');
  }
  function openSkill(s: SkillState) {
    if (s.drill) route.learn('drill/' + s.drill);
    else if (s.theme) route.puzzles('theme/' + s.theme);
  }

  // the one reminder
  let blocked = $state(typeof Notification !== 'undefined' && Notification.permission === 'denied');
  const unsupported = typeof Notification === 'undefined';
  async function setReminder(on: boolean) {
    if (on && !unsupported && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch { /* ignore */ }
    }
    blocked = !unsupported && Notification.permission === 'denied';
    loop.setReminder(on && !blocked && !unsupported);
    if (on) loop.startReminder();
  }
  const TIMES = ['07:00', '08:00', '12:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];
  const XP_ROWS: [Act, string][] = [['step', 'Lesson step'], ['review', 'Game review'], ['card', 'Card answered'], ['solved', 'Puzzle solved'], ['retry', 'Retry passed'], ['game', 'Game finished']];
</script>

<div class="pg" data-testid="progress">
  <div class="top">
    <section class="panel" aria-label="XP" data-testid="progress-xp">
      <div class="ph"><h2>XP</h2><Info label="How XP works"><p>Learning counts most. Each source stops giving XP for the day at its cap.</p>
          <table class="xpt tabular"><tbody>{#each XP_ROWS as [k, name] (k)}<tr><td>{name}</td><td>{XP[k].each}</td><td>up to {XP[k].cap} a day</td></tr>{/each}</tbody></table></Info></div>
      <div class="rows">
        <div class="srow"><span>Today</span><b class="tabular" data-testid="xp-today">{loop.xpToday} XP</b></div>
        <div class="srow"><span>Last 7 days</span><b class="tabular">{weekXp} XP</b></div>
        <div class="srow"><span>In all</span><b class="tabular">{loop.xpTotal} XP</b></div>
      </div>
      {#if weekXp}
        <div class="bars" aria-label="XP by day">
          {#each week as w (w.d)}
            <div class="bar" title="{w.xp} XP"><small class="v tabular">{w.xp || ''}</small><span class="col"><i style="height: {(w.xp / peak) * 100}%" class:on={w.d === todayKey}></i></span><small>{w.wd}</small></div>
          {/each}
        </div>
      {:else}
        <p class="empty">No XP in the last 7 days.</p>
      {/if}
    </section>

    <section class="panel" aria-label="Streak" data-testid="progress-streak">
      <div class="ph"><h2>Streak</h2><Info label="How the streak works"><p>A day counts with one of these: a finished game, 5 puzzles, a lesson step, 10 cards, a game review, or the day's session. Every {FREEZE_EVERY} days of streak earn a freeze (you can hold {FREEZE_MAX}); a missed day uses one by itself. Freezes are never sold.</p>{#if !st.today}<p data-testid="streak-needs">Still counts today: {stillNeeded(loop.todayActs)}.</p>{/if}<p class="tabular">{st.freezes >= FREEZE_MAX ? 'You hold the most freezes there are.' : 'Next freeze at a ' + (st.days + st.nextFreeze) + ' day streak.'}{st.frozen.length ? ' Freezes covered ' + days(st.frozen.length) + ' so far.' : ''}</p></Info></div>
      <div class="rows">
        <div class="srow"><span>Streak</span><b class="tabular" data-testid="streak-days">{days(st.days)}</b></div>
        <div class="srow"><span>Today</span><b>{st.today ? 'Counted' : 'Not yet'}</b></div>
        <div class="srow"><span>Best</span><b class="tabular">{days(st.best)}</b></div>
        <div class="srow"><span>Freezes</span><b class="tabular" data-testid="streak-freezes">{st.freezes} of {FREEZE_MAX}</b></div>
      </div>
      <div class="rem">
        <span class="rl"><b>Daily reminder</b>{#if unsupported || blocked || loop.doc.reminder.on}<small>{unsupported ? 'This browser has no notifications.' : blocked ? 'Notifications are blocked for this site.' : 'At ' + loop.doc.reminder.at + ' while Rooq is open, if nothing counts yet.'}</small>{/if}</span>
        {#if loop.doc.reminder.on}
          <select class="sel" aria-label="Reminder time" value={loop.doc.reminder.at} onchange={(e) => loop.setReminder(loop.doc.reminder.on, (e.target as HTMLSelectElement).value)} data-testid="reminder-at">
            {#each TIMES as t (t)}<option value={t}>{t}</option>{/each}
          </select>
        {/if}
        <div class="seg" role="radiogroup" aria-label="Daily reminder">
          <button role="radio" aria-checked={!loop.doc.reminder.on} class:on={!loop.doc.reminder.on} onclick={() => void setReminder(false)} data-testid="reminder-off">Off</button>
          <button role="radio" aria-checked={loop.doc.reminder.on} class:on={loop.doc.reminder.on} onclick={() => void setReminder(true)} disabled={unsupported} data-testid="reminder-on">On</button>
        </div>
      </div>
    </section>

    <section class="panel" aria-label="Mistake Deck" data-testid="progress-deck">
      <div class="ph"><h2>Mistake Deck</h2><Info label="How the deck works"><p>Every Mistake, Blunder and Miss in a reviewed game, every puzzle you miss and every lesson exercise you get wrong becomes a card: find the better move. Any move as good as the best counts. A card comes back just before you would forget it, sooner when you miss it.</p></Info></div>
      <div class="rows">
        <div class="srow"><span>Due now</span><b class="tabular" data-testid="deck-due">{dk.due}</b></div>
        <div class="srow"><span>From your games</span><b class="tabular">{dk.game}</b></div>
        <div class="srow"><span>From puzzles</span><b class="tabular">{dk.puzzle}</b></div>
        <div class="srow"><span>From lessons</span><b class="tabular">{dk.lesson}</b></div>
        <div class="srow"><span>Next card</span><b>{dk.due ? 'Now' : dk.all ? cap(whenText(dk.next)) : 'No cards yet'}</b></div>
      </div>
      <div class="acts">
        {#if dk.due}<button class="btn primary" onclick={() => route.learn('deck')} data-testid="deck-solve">{@html icons.deck}Solve {Math.min(ROUND, dk.due)}</button>
        {:else if dk.all}<button class="btn" onclick={() => route.learn('deck/early')} data-testid="deck-early">{@html icons.deck}Practise {Math.min(ROUND, dk.all)} early</button>
        {:else}<button class="btn" onclick={() => route.go('review')} data-testid="deck-review">{@html icons.review}Review a game</button>{/if}
      </div>
    </section>
  </div>

  <div class="two">
    <section class="panel pad" aria-label="Puzzle rating" data-testid="progress-rating"><RatingCard onsolve={() => route.puzzles('rated')} /></section>
    <section class="panel" aria-label="Games" data-testid="progress-games">
      <div class="ph"><h2>Games</h2><button class="more" onclick={() => route.go('play')}>Play{@html icons.chev}</button></div>
      <div class="rows">
        <div class="srow"><span>Played here</span><b class="tabular">{games.played}</b></div>
        <div class="srow"><span>Won</span><b class="tabular">{games.wins}</b></div>
        <div class="srow"><span>Lost</span><b class="tabular">{games.losses}</b></div>
        <div class="srow"><span>Drawn</span><b class="tabular">{games.draws}</b></div>
        <div class="srow"><span>Online</span><b class="tabular">{online}</b></div>
        <div class="srow"><span>Against bots</span><b class="tabular">{games.played - online}</b></div>
      </div>
    </section>
  </div>

  <section class="panel map" aria-label="Mastery map" data-testid="mastery-map">
    <div class="ph"><h2>Mastery map</h2><Info label="How mastery works"><p>Each skill has a level from 0 to 5, from your puzzles of that theme, its lessons, how well its deck cards are remembered and, most of all, playing it in a real game (a reviewed game where you found it). A miss in a recent game holds the level back. The levels: 1 Seen, 2 Learning, 3 Solid, 4 Strong, 5 Mastered. Work on marks the three that Today picks from.</p><p>The map fills in as you solve puzzles, take lessons and review your games: {skills.length} skills in all.</p></Info></div>
    <div class="cols">
      {#each cols as groups, ci (ci)}
        <div class="col">
          {#each groups as g, gi (g)}
            <div class="gh"><b>{g}</b>{#if gi === 0}<span class="lv" aria-hidden="true">{#each [1, 2, 3, 4, 5] as n (n)}<small>{n}</small>{/each}</span>{:else}<span></span>{/if}<span></span></div>
            {#each byGroup[g] as s (s.key)}
              {@const ev = evidence(s)}
              <button class="sk" title={evidenceAll(s) || undefined} onclick={() => openSkill(s)} disabled={!s.theme && !s.drill} data-testid="skill" data-skill={s.key} data-level={s.level}>
                <span class="sn"><b>{s.name}{#if focus.has(s.key)}<span class="wo">Work on</span>{/if}</b>{#if ev}<small>{ev}</small>{/if}</span>
                <span class="lv" aria-label="Level {s.level} of 5">{#each [1, 2, 3, 4, 5] as n (n)}<i class:on={n <= s.level}></i>{/each}</span>
                <span class="lw">{LEVELS[s.level]}</span>
              </button>
            {/each}
          {/each}
        </div>
      {/each}
    </div>
  </section>
</div>

<style>
  .pg { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 24px; display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; gap: 20px; align-content: start; }
  .top { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; align-items: stretch; }
  .top .panel { display: flex; flex-direction: column; min-width: 0; }
  .xpt { border-collapse: collapse; font-size: 14px; }
  .xpt td { padding: 3px 12px 3px 0; font-weight: 550; }
  .xpt td:nth-child(2) { font-weight: 700; text-align: right; }
  .rows { display: grid; gap: 10px; padding: 18px 20px; align-content: start; }
  .srow { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 15px; font-weight: 550; }
  .srow b { font-weight: 700; }
  .empty { margin-top: auto; padding: 16px 20px 18px; font-size: 14.5px; line-height: 1.45; }
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: stretch; }
  .two .panel { display: flex; flex-direction: column; min-width: 0; }
  .pad { padding: 18px 20px; }
  .ph .more { font-size: 14px; font-weight: 600; color: var(--t1); }
  /* XP by day: the number over each day, a baseline under them, nothing drawn for an empty day */
  .bars { margin-top: auto; display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; padding: 0 20px 18px; height: 140px; }
  .bar { display: grid; grid-template-rows: auto 1fr auto; gap: 4px; justify-items: center; }
  .bar .v { font-size: 12px; font-weight: 650; min-height: 15px; }
  .bar .col { width: 100%; max-width: 34px; display: flex; align-items: flex-end; border-bottom: 1px solid var(--hl2); }
  .bar i { display: block; width: 100%; background: var(--hl2); border-radius: 3px 3px 0 0; }
  .bar i.on { background: var(--acc); }
  .bar small { font-size: 12.5px; font-weight: 600; }
  .rem { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--hl); }
  .rl { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .rl b { font-size: 15px; font-weight: 650; }
  .rl small { font-size: 13.5px; color: var(--t1); line-height: 1.35; }
  .rem .seg { flex: none; }
  .rem .seg button { width: 56px; }
  .sel { height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); background: var(--c2); color: var(--t1); font: 600 14px/1 var(--font); padding: 0 10px; flex: none; }
  .acts { margin-top: auto; padding: 14px 20px; border-top: 1px solid var(--hl); }
  .acts .btn { width: 100%; }
  .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .col + .col { border-left: 1px solid var(--hl); }
  .gh, .sk { display: grid; grid-template-columns: minmax(0, 1fr) 150px 110px; gap: 16px; align-items: center; padding: 0 20px; }
  .gh { height: 54px; background: var(--c2); border-bottom: 1px solid var(--hl); font-size: 14px; }
  .gh b { font-weight: 700; }
  .gh .lv small { font-size: 12px; font-weight: 600; text-align: center; }
  .sk { appearance: none; width: 100%; height: 54px; border: 0; border-bottom: 1px solid var(--hl); background: transparent; color: var(--t1); font: inherit; text-align: left; cursor: pointer; }
  .sk:hover:not(:disabled) { background: var(--hov); }
  .sk:disabled { cursor: default; }
  .sk:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .sn { display: grid; gap: 2px; min-width: 0; }
  .sn b { font-size: 15px; font-weight: 650; display: flex; align-items: center; gap: 8px; white-space: nowrap; }
  .sn small { font-size: 13px; color: var(--t1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .wo { font-size: 12px; font-weight: 700; padding: 3px 7px; border-radius: 5px; background: var(--accT); color: var(--acc); }
  .lv { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
  .lv i { height: 10px; border-radius: 3px; background: var(--c3); }
  .lv i.on { background: var(--acc); }
  .lw { font-size: 14px; font-weight: 600; text-align: right; }
</style>
