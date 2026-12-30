<script lang="ts">
  import { logEv, sendLog } from './log';
  import { loop } from './loop/loop.svelte';
  import { settings, SOUND_THEMES, THEMES, ACCENTS, type SoundTheme } from './settings.svelte';
  import { route } from './route.svelte';
  import Looks from './Looks.svelte';
  import Avatar from './Avatar.svelte';
  import Sheet from './Sheet.svelte';
  import { icons } from './icons';
  import { history } from './history.svelte';
  import { playSound, previewTheme } from './sound';
  import { downloadText, gamesToPgn } from './pgnfile';

  let confirmReset = $state(false);
  let keysOpen = $state(false);
  // Report a bug: a note and the app's recent events (src/lib/log.ts), sent to /api/log
  let bugOpen = $state(false);
  let bugNote = $state('');
  let bugBusy = $state(false);
  let bugId = $state<string | null>(null);
  let bugErr = $state('');
  async function sendBug() {
    bugBusy = true; bugErr = '';
    logEv('bug-report', { chars: bugNote.length });
    const id = await sendLog('report', bugNote);
    bugBusy = false;
    if (id) bugId = id; else bugErr = 'Could not send it. Check the connection and try again.';
  }
  const keyGroups: [string, [string, string][]][] = [
    ['Boards', [
      ['← →', 'Previous and next move'],
      ['↑ ↓', 'Start and end'],
      ['Shift ↑ ↓', 'Switch variation'],
      ['F', 'Flip board'],
      ['B', 'Keyboard moves on the board'],
      ['Right drag', 'Arrow or circle'],
      ['Shift, Alt or Ctrl', 'With right drag: another colour'],
    ]],
    ['Everywhere', [
      ['Ctrl K', 'Search'],
      ['Ctrl V', 'Paste a PGN, a FEN or a picture'],
    ]],
    ['Puzzles', [
      ['H', 'Hint, twice shows the move'],
      ['R', 'Retry after a wrong move'],
      ['Enter', 'Next puzzle'],
    ]],
    ['Games', [
      ['H', 'Hide or show the panel in focus mode'],
      ['Esc', 'Leave focus mode'],
    ]],
    ['Learn', [
      ['Enter', 'Continue, or start a drill'],
      ['L or D', 'Square colours drill: light or dark'],
    ]],
  ];
  // the daily reminder lives here as well as on Progress
  const unsupported = typeof Notification === 'undefined';
  let blocked = $state(typeof Notification !== 'undefined' && Notification.permission === 'denied');
  async function setReminder(on: boolean) {
    if (on && !unsupported && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
    blocked = !unsupported && Notification.permission === 'denied';
    loop.setReminder(on && !blocked && !unsupported);
    if (on) loop.startReminder();
  }
  const TIMES = ['07:00', '08:00', '12:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];

  function reset() {
    if (!confirmReset) { confirmReset = true; setTimeout(() => (confirmReset = false), 3000); return; }
    try { localStorage.removeItem('rooq.bots.v1'); } catch { /* ignore */ }
    history.clear();
    confirmReset = false;
  }
  function exportGames() {
    const day = new Date().toISOString().slice(0, 10);
    downloadText(`rooq-games-${day}.pgn`, gamesToPgn(history.games));
  }
  function pickSound(t: SoundTheme) {
    settings.sound = t;
    void previewTheme(t);
  }
</script>

<div class="page">
  <section class="panel bip-panel">
    <div class="ph"><h2>Board and pieces</h2></div>
    <Looks wide />
  </section>
  <!-- one panel: label column, then the control next to it -->
  <section class="panel">
    <div class="ph"><h2>General</h2></div>
    <div class="rows">
      <div class="row">
        <span class="k">Name</span>
        <div class="prof">
          <Avatar name={settings.displayName} kind="me" size={36} />
          <input class="selectable" bind:value={settings.name} maxlength="24" spellcheck="false" autocomplete="off" placeholder="Add your name" aria-label="Name" data-testid="name" />
        </div>
      </div>
      <div class="row">
        <label class="k" for="vol">Volume</label>
        <div class="vol">
          <input id="vol" type="range" min="0" max="1" step="0.05" bind:value={settings.volume} onchange={() => playSound('move')} style="--v: {settings.volume * 100}%" disabled={settings.sound === 'off'} data-testid="volume" />
          <span class="tabular">{Math.round(settings.volume * 100)}</span>
        </div>
      </div>
      <div class="row wide">
        <span class="k" id="snd-l">Sounds</span>
        <div class="snds" role="radiogroup" aria-labelledby="snd-l">
          {#each SOUND_THEMES as t (t.id)}
            <div class="snd" class:on={settings.sound === t.id}>
              <button class="pick" role="radio" aria-checked={settings.sound === t.id} onclick={() => pickSound(t.id)} data-testid="sound-{t.id}">{t.name}</button>
              {#if t.id !== 'off'}<button class="pv" aria-label="Preview {t.name}" title="Preview" onclick={() => void previewTheme(t.id)} data-testid="sound-preview-{t.id}">{@html icons.play}</button>{/if}
            </div>
          {/each}
        </div>
      </div>
      <div class="row top wide">
        <span class="k">Theme</span>
        <div class="themes" role="radiogroup" aria-label="Theme">
          {#each THEMES as t (t.id)}
            <button role="radio" aria-checked={settings.theme_ === t.id} class:on={settings.theme_ === t.id} onclick={() => (settings.theme_ = t.id)} data-testid="theme-{t.id}">
              <span class="tp" style="background: {t.base}; border-color: {t.border};"><i style="background: {t.panel}; border-color: {t.border};"><u style="background: {t.text};"></u><u style="background: {t.raised};"></u></i></span>
              <span>{t.name}</span>
            </button>
          {/each}
        </div>
      </div>
      <div class="row wide">
        <span class="k">Accent</span>
        <div class="accents" role="radiogroup" aria-label="Accent">
          {#each ACCENTS as a (a.id)}
            <button role="radio" aria-checked={settings.accent === a.id} class:on={settings.accent === a.id} onclick={() => (settings.accent = a.id)} data-testid="accent-{a.id}"><i style="background: {a.hex};"></i>{a.name}</button>
          {/each}
        </div>
      </div>
      <div class="row">
        <span class="k" id="rem-l">Daily reminder</span>
        <div class="data">
          <div class="seg" role="radiogroup" aria-labelledby="rem-l">
            <button role="radio" aria-checked={!loop.doc.reminder.on} class:on={!loop.doc.reminder.on} onclick={() => void setReminder(false)} data-testid="settings-reminder-off">Off</button>
            <button role="radio" aria-checked={loop.doc.reminder.on} class:on={loop.doc.reminder.on} onclick={() => void setReminder(true)} disabled={unsupported} data-testid="settings-reminder-on">On</button>
          </div>
          {#if loop.doc.reminder.on}
            <select class="sel" aria-label="Reminder time" value={loop.doc.reminder.at} onchange={(e) => loop.setReminder(true, (e.target as HTMLSelectElement).value)}>{#each TIMES as t (t)}<option value={t}>{t}</option>{/each}</select>
          {:else if unsupported || blocked}<span>{unsupported ? 'This browser has no notifications.' : 'Notifications are blocked for this site.'}</span>{/if}
        </div>
      </div>
      <div class="row">
        <span class="k">Your games</span>
        <div class="data">
          <span>Kept in this browser only.</span>
          <div class="acts">
            <button class="btn" onclick={exportGames} disabled={!history.games.length} title={history.games.length ? 'Save all ' + history.games.length + ' games as one PGN file' : 'No games yet'} data-testid="export-games">{@html icons.import}Download as PGN</button>
            <button class="btn" class:armed={confirmReset} onclick={reset} data-testid="reset-games">{@html icons.close}{confirmReset ? 'Delete all games?' : 'Delete my games'}</button>
          </div>
        </div>
      </div>
    </div>
  </section>
  <p class="foot">
    <button class="lnk" onclick={() => (keysOpen = true)} data-testid="keys-link">Keyboard shortcuts</button>
    <span aria-hidden="true">·</span>
    <button class="lnk" onclick={() => { bugOpen = true; bugId = null; bugErr = ''; }} data-testid="bug-link">Report a bug</button>
    <span aria-hidden="true">·</span>
    <button class="lnk" onclick={() => route.go('credits')} data-testid="credits-link">Credits and licences</button>
  </p>
</div>

{#if bugOpen}
  <Sheet title="Report a bug" onclose={() => (bugOpen = false)}>
    {#if bugId}
      <p class="bugp" data-testid="bug-sent">Sent. Your report id is <b class="tabular" data-testid="bug-id">{bugId}</b>.</p>
      <button class="btn primary" onclick={() => (bugOpen = false)}>Done</button>
    {:else}
      <textarea class="bugt" bind:value={bugNote} maxlength="2000" rows="5" placeholder="What went wrong?" data-testid="bug-note"></textarea>
      {#if bugErr}<p class="bugp" role="alert">{bugErr}</p>{/if}
      <button class="btn primary" disabled={bugBusy} onclick={sendBug} data-testid="bug-send">{bugBusy ? 'Sending' : 'Send'}</button>
    {/if}
  </Sheet>
{/if}

{#if keysOpen}
  <Sheet title="Keyboard shortcuts" onclose={() => (keysOpen = false)}>
    {#each keyGroups as [g, keys] (g)}
      <h3 class="kh">{g}</h3>
      <dl class="keys">
        {#each keys as [k, v] (k)}<dt><kbd>{k}</kbd></dt><dd>{v}</dd>{/each}
      </dl>
    {/each}
  </Sheet>
{/if}

<style>
  /* rows as tall as their content (a panel that clips its board must not be squashed by the page's height) */
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; gap: 20px; align-content: start; grid-auto-rows: max-content; }
  /* two settings to a row, each control filling its half (one per row in a narrow window) */
  .rows { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rows > .row:nth-child(odd) { border-right: 1px solid var(--hl); }
  .rows > .row:nth-last-child(-n + 2) { border-bottom: 0; }
  .rows > .row > :last-child { justify-self: stretch; }
  .rows .seg button { flex: 1 1 0; }
  /* theme and accent: one row each across the panel, so every theme and accent shows in full */
  .rows > .row.wide { grid-column: 1 / -1; border-right: 0; }
  .rows > .row.wide > :last-child { justify-self: start; }
  .accents button { flex: none; justify-content: center; }
  .kh { font-size: 13.5px; font-weight: 650; margin: 14px 0 8px; }
  .kh:first-child { margin-top: 0; }
  /* label column, then the control right next to it */
  .row { display: grid; grid-template-columns: 116px minmax(0, 1fr); justify-items: start; align-items: center; gap: 16px; min-height: 56px; padding: 8px 16px; border-bottom: 1px solid var(--hl); }
  .row:last-child { border-bottom: 0; }
  .row.top { align-items: flex-start; padding-top: 14px; padding-bottom: 14px; }
  .k { font-size: 14px; font-weight: 550; color: var(--t1); }
  .prof { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .data { display: flex; align-items: center; justify-content: space-between; gap: 16px; font-size: 14px; }
  input::placeholder { color: var(--t1); opacity: 0.75; }
  .prof input { flex: 1; min-width: 0; }
  input { width: 320px; height: var(--ctl); border-radius: var(--rc); background: var(--c2); border: 1px solid var(--div); color: var(--t1); font: inherit; font-size: 14.5px; font-weight: 550; padding: 0 12px; outline: none; }
  input:focus { border-color: var(--accR); }
  .seg { flex: none; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; }
  .btn.armed { background: var(--blunder); border-color: var(--blunder); color: #fff; }
  .themes { display: grid; grid-template-columns: repeat(5, 120px); gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .themes button { appearance: none; border: 0; background: var(--c2); padding: 10px 6px; display: grid; justify-items: center; gap: 8px; cursor: pointer; font-size: 13px; font-weight: 600; color: var(--t1); white-space: nowrap; }
  .themes button:hover { background: var(--c3); }
  .themes button.on { background: var(--sel-bg); color: var(--sel-fg); }
  /* a small window of each theme: page, panel, a line of text and a raised control */
  .tp { width: 84px; height: 52px; border-radius: 6px; display: grid; place-items: center; border: 1px solid; }
  .tp i { width: 60px; height: 32px; border-radius: 4px; border: 1px solid; display: grid; align-content: center; gap: 5px; padding: 0 8px; }
  .tp u { display: block; height: 4px; border-radius: 2px; }
  .tp u:first-child { width: 70%; }
  .tp u:last-child { width: 100%; height: 8px; }
  /* sound sets: one group, a cell each; the set's name picks it, the play button only plays a sample */
  .snds { display: flex; gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .snd { display: flex; align-items: center; background: var(--c2); }
  .snd:hover { background: var(--c3); }
  .snd.on { background: var(--sel-bg); color: var(--sel-fg); }
  .snd button { appearance: none; border: 0; background: none; color: inherit; cursor: pointer; height: calc(var(--ctl) - 2px); font: 600 14px/1 var(--font); }
  .snd .pick { padding: 0 6px 0 16px; min-width: 76px; text-align: left; }
  .snd:last-child .pick { padding-right: 16px; }
  .snd .pv { width: 34px; display: grid; place-items: center; padding: 0 8px 0 0; }
  .snd .pv :global(svg) { width: 16px; height: 16px; }
  .snd .pv:hover :global(svg) { opacity: 0.75; }
  /* volume: a plain slider, the filled part in the text colour */
  .vol { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 360px; }
  .vol span { font-size: 14px; font-weight: 600; min-width: 28px; text-align: right; }
  .vol input { appearance: none; -webkit-appearance: none; width: auto; flex: 1; height: 4px; padding: 0; border: 0; border-radius: 2px; background: linear-gradient(to right, var(--t1) var(--v), var(--hl2) var(--v)); cursor: pointer; }
  .vol input:disabled { opacity: 0.45; cursor: default; }
  .vol input::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%; background: var(--t1); border: 0; }
  .vol input::-moz-range-thumb { width: 16px; height: 16px; border-radius: 50%; background: var(--t1); border: 0; }
  .vol input:focus-visible { outline: 2px solid var(--accR); outline-offset: 6px; }
  .accents { display: flex; gap: 1px; background: var(--div); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; }
  .accents button { appearance: none; border: 0; background: var(--c2); height: calc(var(--ctl) - 2px); padding: 0 14px; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font: 600 14px/1 var(--font); color: var(--t1); white-space: nowrap; }
  .accents button:hover { background: var(--c3); }
  .accents button.on { background: var(--sel-bg); color: var(--sel-fg); }
  .accents i { width: 16px; height: 16px; border-radius: 50%; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35); }
  .bugp { font-size: 14.5px; line-height: 1.5; margin: 0 0 12px; }
  .bugt { width: 100%; box-sizing: border-box; border: 1px solid var(--div); border-radius: var(--rc); background: var(--c2); color: var(--t1); font: 500 14.5px/1.45 var(--font); padding: 10px 12px; margin-bottom: 12px; resize: vertical; outline: none; }
  .bugt:focus { border-color: var(--accR); }
  .foot { margin-top: 0; display: flex; gap: 10px; align-items: center; justify-content: center; font-size: 14px; color: var(--t1); }
  .lnk { appearance: none; border: 0; background: none; padding: 4px 2px; color: var(--t1); font-weight: 550; font-size: 14px; cursor: pointer; text-decoration: underline; text-decoration-color: var(--hl2); text-underline-offset: 3px; }
  .lnk:hover { text-decoration-color: var(--t1); }
  /* one key column for every group, so all the descriptions start on one line */
  .keys { margin: 0; display: grid; grid-template-columns: 150px 1fr; gap: 10px 14px; align-items: center; }
  .sel { height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); background: var(--c2); color: var(--t1); font: 600 14px/1 var(--font); padding: 0 10px; }
  dt { margin: 0; }
  dd { margin: 0; color: var(--t1); font-size: 13.5px; }
</style>
