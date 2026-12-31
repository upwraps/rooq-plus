<script lang="ts">
  import { B } from './base';
  import { STANDARD_FEN, mainline, parsePgn } from '@rooq/rules';
  import { play } from './play-state.svelte';
  import { history } from './history.svelte';
  import { review, type Recent } from './review.svelte';
  import { isEngine, bandText, strengthText, youInBotGame, CPU_LINE } from './engines';
  import { settings } from './settings.svelte';
  import { route, linkClick } from './route.svelte';
  import { TEMPERAMENT_NAME } from '@rooq/bots';
  import Avatar from './Avatar.svelte';
  import MiniBoard from './MiniBoard.svelte';
  import StaticBoard from './StaticBoard.svelte';
  import Brand from './Brand.svelte';
  import TimePicker from './TimePicker.svelte';
  import DailyCard from './puzzles/DailyCard.svelte';
  import LearnRow from './learn/LearnRow.svelte';
  import TodayCard from './loop/TodayCard.svelte';
  import { today } from './loop/today-state.svelte';
  import RatingCard from './puzzles/RatingCard.svelte';
  import ModeGrid from './puzzles/ModeGrid.svelte';
  import { icons } from './icons';
  import { dayText } from './puzzles/util';
  import { saveImportUser, savedImportUser, type ImportSite } from './imports';
  import { SEEK_TCS, TCS } from '@rooq/online/protocol';
  import { lobby, createGame } from './online/lobby.svelte';

  type Tab = 'chess.com' | 'lichess' | 'pgn' | 'recent';
  let { onopen, onimport, onimage }: {
    onopen: (pgn: string, you?: 'white' | 'black') => void;
    onimport: (tab: Tab) => void;
    onimage?: (img: Blob) => void;
  } = $props();

  const chosen = $derived((play.pick, play.cpu, play.chosen()));
  /** the Daily Session first (not for someone who has done nothing here yet); once done it shows the streak */
  const showToday = $derived(!today.fresh);
  const live = $derived(play.phase === 'playing');
  const stats = $derived(history.stats);
  const reviews = review.recent();
  const last = $derived(history.games[0]);
  /** accuracy means little until both sides have played some moves of their own */
  const SHORT = 10;
  /** the board shows your live game, else your last game, else the game you are about to start */
  /** the board shows your live game, else the start of the game you are about to play */
  const heroFen = $derived(live ? play.fen : STANDARD_FEN);
  const heroFlip = $derived(live ? play.you === 'black' : play.side === 'black');
  /** your games against the opponent picked now */
  const vs = $derived(history.games.filter((g) => g.oppName === chosen.name));
  const vsText = $derived.by(() => {
    if (!vs.length) return 'You have not played ' + chosen.name + ' yet';
    const w = vs.filter((g) => g.outcome === 'win').length, l = vs.filter((g) => g.outcome === 'loss').length;
    return 'Against ' + chosen.name + ': ' + w + ' won, ' + l + ' lost, ' + (vs.length - w - l) + ' drawn';
  });

  const fmtDate = dayText;
  const outcomeText = (o: string) => (o === 'win' ? 'Won' : o === 'loss' ? 'Lost' : 'Draw');
  const movesText = (n: number) => n + (n === 1 ? ' move' : ' moves');
  const plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's');
  const clk = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // who you are in an imported game: your Rooq name, or the username you search Chess.com or Lichess with
  const names = [savedImportUser('chess.com'), savedImportUser('lichess')].filter(Boolean).map((s) => s.toLowerCase());
  const movesOnly = (pgn: string) => pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).join(' ');

  interface Item { key: string; at: number; title: string; meta: string; fen: string; flip: boolean; pill: string; href: string; open: () => void; remove?: () => void }
  function reviewItem(r: Recent): Item {
    const w = r.pgn.match(/\[White "([^"]*)"\]/)?.[1] ?? '?';
    const b = r.pgn.match(/\[Black "([^"]*)"\]/)?.[1] ?? '?';
    const res = r.pgn.match(/\[Result "([^"]*)"\]/)?.[1] ?? '*';
    const ev = r.pgn.match(/\[Event "([^"]*)"\]/)?.[1];
    const you = r.you ?? youInBotGame(w, b, ev) ?? (settings.isMe(w) || names.includes(w.toLowerCase()) ? 'white' : settings.isMe(b) || names.includes(b.toLowerCase()) ? 'black' : undefined);
    const opp = you === 'white' ? b : you === 'black' ? w : '';
    const title = you ? 'You vs ' + (opp && opp !== '?' ? opp : 'Opponent') : w !== '?' || b !== '?' ? w + ' vs ' + b : 'Pasted game';
    const acc = you === 'black' ? r.accB : you === 'white' ? r.accW : undefined;
    let pill = '';
    if (res === '1/2-1/2') pill = 'Draw';
    else if (you && (res === '1-0' || res === '0-1')) pill = (res === '1-0') === (you === 'white') ? 'Won' : 'Lost';
    else if (res === '1-0') pill = 'White won';
    else if (res === '0-1') pill = 'Black won';
    // a game from a database (the Opera game, 1858) shows when it was played, not when you reviewed it
    const dh = r.pgn.match(/\[Date "(\d{4})\.(\d{2}|\?\?)\.(\d{2}|\?\?)"\]/);
    const played = dh ? (dh[2] === '??' ? dh[1] : new Date(+dh[1], +dh[2] - 1, dh[3] === '??' ? 1 : +dh[3]).getTime()) : null;
    const when = played === null ? fmtDate(r.at) : typeof played === 'string' ? played : Date.now() - played > 365 * 86_400_000 ? new Date(played).getFullYear() + '' : fmtDate(played);
    let fen = STANDARD_FEN;
    let plies = 0;
    try { const g = parsePgn(r.pgn)[0]; const line = g ? mainline(g) : []; plies = line.length; fen = line.at(-1)?.fen ?? g?.root.fen ?? fen; } catch { /* keep the start */ }
    const tcH = r.pgn.match(/\[TimeControl "(\d+)\+?(\d*)"\]/);
    const tcText = tcH ? Math.round(+tcH[1] / 60) + ' + ' + (tcH[2] || '0') : '';
    const meta = [you ? (you === 'white' ? 'White' : 'Black') : '', movesText(Math.ceil(plies / 2)), tcText, acc !== undefined && plies >= SHORT * 2 ? acc.toFixed(1) + '% accuracy' : 'Reviewed', when].filter(Boolean).join(' · ');
    return { key: 'r' + r.id, at: r.at, title, meta, fen, flip: you === 'black', pill, href: B + 'review?recent=' + encodeURIComponent(r.id), open: () => onopen(r.pgn, you) };
  }
  /** your games here and the games you reviewed, as one list, newest first; a game you played and reviewed shows once */
  const items = $derived.by((): Item[] => {
    const byMoves = new Map(reviews.map((r) => [movesOnly(r.pgn), r]));
    const used = new Set<string>();
    const out: Item[] = history.games.map((g) => {
      const r = byMoves.get(movesOnly(g.pgn));
      if (r) used.add(r.id);
      const acc = r ? (g.you === 'white' ? r.accW : r.accB) : undefined;
      const opp = g.oppName + (g.engine ? ' ' + (g.oppRating >= 3300 ? 'Max' : g.oppRating) : '');
      const meta = [g.you === 'white' ? 'White' : 'Black', movesText(g.moves), g.tc ?? '', acc !== undefined && g.moves >= SHORT ? acc.toFixed(1) + '% accuracy' : r ? 'Reviewed' : '', fmtDate(g.at)].filter(Boolean).join(' · ');
      return { key: 'g' + g.id, at: g.at, title: 'You vs ' + opp, meta, fen: g.fen ?? STANDARD_FEN, flip: g.you === 'black', pill: outcomeText(g.outcome), href: B + 'review?game=' + encodeURIComponent(g.id), open: () => onopen(g.pgn, g.you), remove: () => history.remove(g.id) };
    });
    for (const r of reviews) if (!used.has(r.id)) out.push(reviewItem(r));
    return out.sort((a, b) => b.at - a.at).slice(0, 8);
  });

  // how Home's Play starts a game: online (quick pair) by default, a friend by link, or a bot; the choice is kept
  type How = 'online' | 'friend' | 'bot';
  const HOME = 'rooq.home.v1';
  const OSETUP = 'rooq.online.setup.v1';
  let hs: { how?: How; qtc?: string } = {};
  let os: { tc?: string; side?: string } = {};
  try { hs = JSON.parse(localStorage.getItem(HOME) ?? '{}') ?? {}; os = JSON.parse(localStorage.getItem(OSETUP) ?? '{}') ?? {}; } catch { /* none */ }
  let how = $state<How>(hs.how === 'friend' || hs.how === 'bot' ? hs.how : 'online');
  let qtc = $state(SEEK_TCS.includes(hs.qtc ?? '') ? hs.qtc! : '5+3');
  let ftc = $state(TCS.some((t) => t.id === os.tc) ? os.tc! : '10+0');
  let fside = $state(os.side === 'white' || os.side === 'black' ? os.side : 'random');
  let busy = $state(false);
  let err = $state('');
  const keepHome = () => { try { localStorage.setItem(HOME, JSON.stringify({ how, qtc })); } catch { /* full */ } };
  const keepFriend = () => { try { localStorage.setItem(OSETUP, JSON.stringify({ tc: ftc, side: fside })); } catch { /* full */ } };
  function setHow(h: How) { how = h; err = ''; keepHome(); }
  const tcLabel = (id: string) => TCS.find((t) => t.id === id)?.label ?? id;
  const speed = (id: string) => { const t = TCS.find((x) => x.id === id)!, e = t.base + 40 * t.inc; return e < 180 ? 'Bullet' : e < 480 ? 'Blitz' : e < 1500 ? 'Rapid' : 'Classical'; };
  // the lobby is open while the Online choice is on screen (the count, and who is waiting at each clock)
  $effect(() => {
    if (how !== 'online' || live) return;
    lobby.open((code) => route.online(code));
    return () => lobby.close();
  });
  function playOnline() {
    lobby.want = qtc;
    route.online('', 'quick');
  }
  async function invite() {
    busy = true;
    err = '';
    const r = await createGame(ftc, fside);
    busy = false;
    if (r.code) route.online(r.code);
    else err = r.error ?? '';
  }

  function quickPlay() {
    if (!live) void play.start();
    route.go('play');
  }
  function choose() {
    if (play.phase === 'over') play.newGame();
    route.go('play');
  }

  // review a game: source and username
  let site = $state<ImportSite | 'pgn'>('chess.com');
  let user = $state(savedImportUser('chess.com'));
  function setSite(s: ImportSite | 'pgn') {
    site = s;
    if (s !== 'pgn') user = savedImportUser(s);
  }
  function find(e: SubmitEvent) {
    e.preventDefault();
    if (site === 'pgn') return;
    if (user.trim()) saveImportUser(site, user.trim());
    onimport(site);
  }
  let fileIn = $state<HTMLInputElement>();
  const pairs = $derived(Array.from({ length: Math.ceil(play.sans.length / 2) }, (_, i) => [play.sans[i * 2], play.sans[i * 2 + 1]] as const));
  let movesEl = $state<HTMLElement>();
  $effect(() => { play.sans.length; if (movesEl) movesEl.scrollTop = movesEl.scrollHeight; });
  const onlineLine = $derived(lobby.conn === 'failed' ? 'Could not reach the game server.' : lobby.conn !== 'open' ? 'Connecting' : lobby.online <= 1 ? '' : lobby.online + ' people online · ' + lobby.games + (lobby.games === 1 ? ' game' : ' games') + ' on');
</script>

<div class="hm">
  {#if showToday}<TodayCard />{/if}
  <div class="top">
    <section class="panel hero" aria-label="Play" data-testid="home-hero">
      <div class="bip own-corner">
        <StaticBoard fen={heroFen} orientation={heroFlip ? 'black' : 'white'} lastMove={live ? play.ucis.at(-1) : undefined} coords />
      </div>
      <div class="hp">
        {#if live}
          <h2 class="pt">Your game</h2>
          <div class="opp">
            <Avatar name={play.persona.name} id={play.persona.id} band={play.persona.band} kind={play.engine ? 'engine' : 'bot'} size={44} />
            <span class="ot"><b>You vs {play.persona.name}</b><small data-testid="home-state">{play.turn === play.you ? 'Your move' : play.persona.name + ' to move'}</small></span>
          </div>
          {#if play.timed}
            <div class="clocks tabular" aria-label="Clocks">
              <span class:on={play.turn === play.you}><small>You</small>{clk(play.remaining(play.you))}</span>
              <span class:on={play.turn !== play.you}><small>{play.persona.name}</small>{clk(play.remaining(play.you === 'white' ? 'black' : 'white'))}</span>
            </div>
          {/if}
          <div class="mv" bind:this={movesEl} aria-label="Moves">
            {#each pairs as [w, b], i (i)}
              <span class="n tabular">{i + 1}</span><span class="m">{w}</span><span class="m">{b ?? ''}</span>
            {/each}
          </div>
          <button class="btn primary" onclick={quickPlay} data-testid="home-play">{@html icons.play}Continue</button>
        {:else}
          <div class="pth">
            <h2 class="pt">Play</h2>
            <div class="seg how" role="tablist" aria-label="Play against">
              <button role="tab" aria-selected={how === 'online'} class:on={how === 'online'} onclick={() => setHow('online')} data-testid="home-how-online">{@html icons.user}Online</button>
              <button role="tab" aria-selected={how === 'friend'} class:on={how === 'friend'} onclick={() => setHow('friend')} data-testid="home-how-friend">{@html icons.link}Friend</button>
              <button role="tab" aria-selected={how === 'bot'} class:on={how === 'bot'} onclick={() => setHow('bot')} data-testid="home-how-bot">{@html icons.bots}Bot</button>
            </div>
          </div>
          {#if how === 'online'}
            {#if onlineLine}<p class="bio tabular" data-testid="home-online-count">{onlineLine}</p>{/if}
            <div class="tcs" role="radiogroup" aria-label="Time">
              {#each SEEK_TCS as id (id)}
                {@const n = lobby.seeks[id] ?? 0}
                <button role="radio" aria-checked={qtc === id} class:on={qtc === id} onclick={() => { qtc = id; keepHome(); }} data-testid="home-seek-{id}"><b class="tabular">{tcLabel(id)}</b><small>{n ? n + ' waiting' : speed(id)}</small></button>
              {/each}
            </div>
            <span class="grow"></span>
            <button class="btn primary" onclick={playOnline} data-testid="home-play">{@html icons.play}Play online, {tcLabel(qtc)}</button>
          {:else if how === 'friend'}
            <span class="grow"></span>
            <div class="seg side" role="radiogroup" aria-label="Play as">
              {#each [['white', 'White'], ['random', 'Random'], ['black', 'Black']] as [v, label] (v)}
                <button role="radio" aria-checked={fside === v} class:on={fside === v} onclick={() => { fside = v; keepFriend(); }} data-testid="home-fside-{v}">{label}</button>
              {/each}
            </div>
            <TimePicker prefix="home-ftc" down value={ftc} onpick={(id) => { ftc = id; keepFriend(); }} />
            <button class="btn primary" disabled={busy} onclick={invite} data-testid="home-play">{@html icons.link}{busy ? 'Making the link' : 'Create invite link'}</button>
            {#if err}<p class="err" role="alert">{err}</p>{/if}
          {:else}
          <button class="opp pick" onclick={choose} data-testid="home-choose" title="Choose an opponent">
            <Avatar name={chosen.name} id={chosen.id} band={chosen.band} kind={isEngine(chosen) ? 'engine' : 'bot'} size={44} />
            <span class="ot">
              <b>{chosen.name}<span class="rt tabular">{isEngine(chosen) ? strengthText(play.cpu) : bandText(chosen)}</span></b>
              <small>{isEngine(chosen) ? 'Engine' : TEMPERAMENT_NAME[chosen.temperament] + ' player'}</small>
            </span>
            <span class="chg">Change{@html icons.chev}</span>
          </button>
          <p class="bio">{isEngine(chosen) ? CPU_LINE : chosen.line}</p>
          {#if vs.length}<p class="bio tabular" data-testid="home-vs">{vsText}</p>{/if}
          <span class="grow"></span>
          <div class="seg side" role="radiogroup" aria-label="Play as">
            {#each [['white', 'White'], ['random', 'Random'], ['black', 'Black']] as [v, label] (v)}
              <button role="radio" aria-checked={play.side === v} class:on={play.side === v} onclick={() => { play.side = v as typeof play.side; play.saveSetup(); }} data-testid="home-side-{v}">{label}</button>
            {/each}
          </div>
          <TimePicker prefix="home-tc" down />
          <button class="btn primary" onclick={quickPlay} data-testid="home-play">{@html icons.play}Play {chosen.name}</button>
          {/if}
        {/if}
      </div>
    </section>
    <section class="panel bip-panel daily" aria-label="Daily puzzle">
      <DailyCard onopen={() => route.puzzles('daily')} />
    </section>
  </div>

  <section class="panel pz" aria-label="Puzzles" data-testid="home-puzzles">
    <div class="ph"><h2>Puzzles</h2><a class="more" href="{B}puzzles" onclick={(e) => linkClick(e, () => route.puzzles(''))} data-testid="home-all-puzzles">All puzzles{@html icons.chev}</a></div>
    <div class="pzb">
      <div class="pzr"><RatingCard compact onsolve={() => route.puzzles('rated')} /></div>
      <ModeGrid onopen={(k) => route.puzzles(k)} only={['storm', 'survival', 'streak', 'mine']} cols={2} />
    </div>
  </section>

  <LearnRow />

  <section class="panel strip" aria-label="Review a game">
    <h2>Review a game</h2>
    <div class="seg" role="tablist" aria-label="From">
      <button role="tab" aria-selected={site === 'chess.com'} class:on={site === 'chess.com'} onclick={() => setSite('chess.com')} data-testid="home-import-chesscom"><Brand site="chess.com" size={16} />Chess.com</button>
      <button role="tab" aria-selected={site === 'lichess'} class:on={site === 'lichess'} onclick={() => setSite('lichess')} data-testid="home-import-lichess"><Brand site="lichess" size={16} />Lichess</button>
      <button role="tab" aria-selected={site === 'pgn'} class:on={site === 'pgn'} onclick={() => setSite('pgn')} data-testid="home-import-pgn">{@html icons.doc}PGN, FEN or picture</button>
    </div>
    {#if site === 'pgn'}
      <div class="group grow">
        <button onclick={() => onimport('pgn')}>{@html icons.paste}Paste PGN or FEN</button>
        <button onclick={() => fileIn?.click()} data-testid="home-image">{@html icons.image}From a picture</button>
      </div>
      <input class="hidden" type="file" accept="image/*" bind:this={fileIn} onchange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) onimage?.(f); }} />
    {:else}
      <form class="find grow" onsubmit={find}>
        <input bind:value={user} placeholder={site === 'lichess' ? 'Lichess username' : 'Chess.com username'} autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="Username" />
        <button type="submit" data-testid="home-find">{@html icons.search}Find games</button>
      </form>
    {/if}
  </section>

  {#if items.length}
    <section class="panel games" aria-label="Your games" data-testid="home-games">
      <div class="ph"><h2>Your games</h2>{#if stats.played > items.length}<span class="rec tabular" aria-label="Your record">{plural(stats.played, 'game')} · <span data-testid="home-won">{stats.wins}</span> won · {stats.losses} lost · {stats.draws} drawn</span>{/if}<button class="more" onclick={() => onimport('recent')} data-testid="home-all-games">All games{@html icons.chev}</button></div>
      <div class="rows" class:single={items.length === 1} data-testid="home-reviews">
        {#each items as it (it.key)}
          <div class="row-wrap">
            <a class="row" href={it.href} onclick={(e) => linkClick(e, it.open)}>
              <MiniBoard fen={it.fen} flip={it.flip} size={112} />
              <span class="who"><b>{it.title}</b><small>{it.meta}</small></span>
              {#if it.pill}<span class="status" class:good={it.pill === 'Won'} class:bad={it.pill === 'Lost'}>{it.pill}</span>{/if}
            </a>
            {#if it.remove}<button class="rm" aria-label="Remove this game" title="Remove this game (it stops counting)" onclick={it.remove}>{@html icons.close}</button>{/if}
          </div>
        {/each}
      </div>
    </section>
  {/if}
</div>

<style>
  .hm {
    --strip: 72px;
    height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 24px;
    /* rows take their full height (the page scrolls), so Your games is never squeezed into what is left */
    display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; gap: 20px; align-content: start;
  }
  /* row 1: play and the daily puzzle, two panels of one height */
  .top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; }
  /* the boards fill their panel's height, flush to its left edge (board in a panel, app.css .bip) */
  .hero, .daily { display: flex; height: var(--hb); position: relative; z-index: 3; overflow: visible; }
  .daily { z-index: 1; overflow: hidden; }
  /* the play panel lets the time menu drop out of it, so it cannot clip: its board takes the panel's inner corner */
  .own-corner { border-radius: calc(var(--r) - 1px) 0 0 calc(var(--r) - 1px); }
  .bio { font-size: 14.5px; line-height: 1.4; }
  .hp { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 20px; }
  .pt { font-size: 21px; font-weight: 700; letter-spacing: -0.01em; }
  .opp { display: flex; align-items: center; gap: 12px; flex: none; padding: 4px 0; }
  .pick { appearance: none; border: 0; background: transparent; color: var(--t1); font: inherit; text-align: left; cursor: pointer; margin: 0 -10px; padding: 6px 10px; border-radius: var(--rc); }
  .pick:hover { background: var(--c2); }
  .pick .chg { display: inline-flex; align-items: center; gap: 2px; font-size: 13.5px; font-weight: 600; flex: none; }
  .pick .chg :global(svg) { width: 15px; height: 15px; }
  .ot { display: grid; gap: 3px; min-width: 0; flex: 1; }
  .ot b { font-weight: 700; font-size: 17px; display: flex; align-items: baseline; gap: 8px; white-space: nowrap; overflow: hidden; }
  .ot .rt { font-size: 14px; font-weight: 600; color: var(--t1); }
  .ot small { color: var(--t1); font-size: 14px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .clocks { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; background: var(--hl); border: 1px solid var(--hl); border-radius: var(--rc); overflow: hidden; flex: none; }
  .clocks span { background: var(--c1); display: flex; align-items: center; justify-content: space-between; gap: 8px; height: var(--ctl); padding: 0 12px; font-size: 18px; font-weight: 650; }
  .clocks span.on { background: var(--t1); color: var(--c0); }
  .clocks small { font-size: 13.5px; font-weight: 600; }
  /* Play as only where the panel is tall enough for it (it fills the gap above the time menu at 1080) */
  .side { display: flex; flex: none; }
  .grow { flex: 1; }
  .hp > .btn { width: 100%; flex: none; }
  .pth { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex: none; }
  /* the control shares the row with the title and never runs out of the card: it shrinks, and in a narrow card
     (1440 wide) its icons go */
  .how { width: 270px; max-width: 100%; flex: 0 1 auto; min-width: 0; }
  .how button { min-width: 0; padding: 0 8px; }
  .hp { container-type: inline-size; }
  @container (max-width: 330px) {
    .how :global(svg) { display: none; }
    .tcs b { font-size: 13.5px; }
  }
  .how button { flex: 1; gap: 6px; }
  .how :global(svg) { width: 15px; height: 15px; }
  .tcs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; background: var(--hl); border: 1px solid var(--hl); border-radius: var(--rc); overflow: hidden; flex: none; }
  .tcs button { appearance: none; border: 0; background: var(--c1); color: var(--t1); font: inherit; height: 52px; display: grid; place-content: center; gap: 2px; cursor: pointer; text-align: center; }
  .tcs button:hover { background: var(--c2); }
  .tcs button.on { background: var(--sel-bg); color: var(--sel-fg); }
  .tcs b { font-size: 14.5px; font-weight: 700; white-space: nowrap; }
  .tcs small { white-space: nowrap; }
  .tcs small { font-size: 12.5px; font-weight: 550; }
  .err { color: #e48a95; font-weight: 600; font-size: 13.5px; }
  .mv { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: 40px 1fr 1fr; align-content: start; border-top: 1px solid var(--hl); padding-top: 4px; }
  .mv .n { color: var(--t2); font-size: 14px; font-weight: 550; padding: 5px 0 5px 2px; }
  .mv .m { font-size: 15px; font-weight: 600; padding: 5px 6px; }

  /* row 2: puzzles: the rating and every mode */
  .pz { overflow: hidden; }
  .pz .more { font-size: 14px; font-weight: 600; color: var(--t1); }
  .pzb { display: grid; grid-template-columns: 300px minmax(0, 1fr); }
  .pzr { padding: 18px 20px; border-right: 1px solid var(--hl); }

  /* row 2: review a game, one row */
  .strip { height: var(--strip); display: flex; align-items: center; gap: 14px; padding: 0 16px; }
  .strip h2 { font-size: 16.5px; font-weight: 650; white-space: nowrap; margin-right: 6px; }
  .grow { flex: 1; min-width: 0; }
  .find { display: flex; height: var(--ctl); border: 1px solid var(--div); border-radius: var(--rc); overflow: hidden; background: var(--c2); }
  .find:focus-within { border-color: var(--accR); }
  .find input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--t1); font: 550 14.5px/1 var(--font); padding: 0 12px; outline: none; }
  .find button { appearance: none; border: 0; border-left: 1px solid var(--div); background: var(--c2); color: var(--t1); padding: 0 16px; display: inline-flex; align-items: center; gap: 8px; font: 600 14px/1 var(--font); cursor: pointer; white-space: nowrap; }
  .find button:hover { background: var(--c3); }
  .find button :global(svg) { width: 17px; height: 17px; }
  .hidden { display: none; }

  /* row 3: your games and reviews, one list in two columns */
  .games { display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
  .rec { margin-left: auto; color: var(--t1); font-size: 14px; font-weight: 550; }
  .games .more { margin-left: auto; font-size: 14px; font-weight: 600; color: var(--t1); }
  .games .rec + .more { margin-left: 20px; }
  /* two columns of rows; lines drawn by the rows, so an odd count leaves no lit gap */
  .rows { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: -1px; }
  .row-wrap { position: relative; background: var(--c1); border-bottom: 1px solid var(--hl); }
  .row-wrap:nth-child(odd) { border-right: 1px solid var(--hl); }
  .row { text-decoration: none; appearance: none; width: 100%; display: flex; align-items: center; gap: 16px; height: 112px; padding: 0 16px 0 0; border: 0; background: transparent; color: var(--t1); cursor: pointer; text-align: left; }
  .row :global(.mb) { border-radius: 0; }
  .row:hover { background: var(--hov); }
  .rm { position: absolute; right: 100px; top: 50%; translate: 0 -50%; appearance: none; border: 0; background: transparent; color: var(--t1); width: 30px; height: 30px; border-radius: 6px; display: grid; place-items: center; cursor: pointer; opacity: 0; }
  .row-wrap:hover .rm, .rm:focus-visible { opacity: 0.8; }
  .rm:hover { background: var(--c3); opacity: 1; }
  .rm :global(svg) { width: 15px; height: 15px; }
  .who { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .who b { font-weight: 650; font-size: 15.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .who small { color: var(--t1); font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rows.single { grid-template-columns: minmax(0, 1fr); }
  .rows.single .row-wrap:nth-child(odd) { border-right: 0; }
</style>
