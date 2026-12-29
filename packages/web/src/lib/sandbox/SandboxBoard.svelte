<script lang="ts">
  import { onMount } from 'svelte';
  import { createBoard, type RooqBoard, type Shape } from '@rooq/board';
  import type { Role } from '@rooq/rules';
  import { playSound } from '../sound';
  import { settings, BRUSHES } from '../settings.svelte';
  import { game as g } from './game.svelte';
  import { hand } from './hand.svelte';
  import { drawAll, drawn } from './draw';
  import { BADGE_ROLE, lookOf } from './pieces';
  import { B, DROP, DUCK as DUCKING, FALLS, N, R, X, XB, XN, XR, codeOfType, mFrom, mFx, mKind, mPromo, mTo, meteorArea, placement, ringOf, sees, sqName, sqOf, type State } from './engine';
  import { BADGE, CRATE, DUCK, METEOR, PORTAL } from './art';

  let el: HTMLDivElement;
  let board: RooqBoard | undefined;
  /** the kind of piece being dragged in from the hand */
  let held = 0;
  const ROLES: Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
  const name = (c: number) => (c ? 'black' : 'white') as 'black' | 'white';

  const s = $derived(g.shown);
  const live = $derived(g.phase === 'playing' && g.view === null);
  const mine = $derived(live && g.yourTurn);
  /** in fog, what you may see; the whole board once the game is over */
  const eyes = $derived(g.rules.fog && g.phase === 'playing' ? sees(s, g.rules, g.you) : undefined);
  const ducking = $derived(mine && s.duckTurn);

  const legalMap = $derived.by(() => {
    const m = new Map<string, string[]>();
    if (!mine || s.duckTurn) return m;
    for (const x of g.open) {
      if (mKind(x) >= DROP) continue;
      const f = sqName(mFrom(x)), t = sqName(mTo(x)), l = m.get(f);
      if (!l) m.set(f, [t]); else if (!l.includes(t)) l.push(t);
    }
    return m;
  });

  /** squares with something about them, as classes on the board's own square marks */
  function marksOf(st: State): Map<string, string> {
    const r = g.rules, out = new Map<string, string>();
    const add = (q: number, c: string) => { const k = sqName(q); out.set(k, out.has(k) ? out.get(k) + ' ' + c : c); };
    const soon = r.shrink && st.ring < FALLS.length && FALLS[st.ring] - st.ply <= 6;
    for (let q = 0; q < 64; q++) {
      if (ringOf(q) < st.ring) add(q, 'sx-gone');
      else if (eyes && !eyes.has(q)) add(q, 'sx-fog');
      else if (soon && ringOf(q) === st.ring) add(q, 'sx-soon');
    }
    if (r.hill) for (const q of [27, 28, 35, 36]) add(q, 'sx-hill');
    if (r.race) for (let f = 56; f < 64; f++) add(f, 'sx-goal');
    if (st.meteor >= 0) for (const q of meteorArea(st.meteor)) if (ringOf(q) >= st.ring) add(q, 'sx-hit');
    if (mine && hand.armed) for (const m of g.open) if (mKind(m) === DROP && mFrom(m) === hand.armed) add(mTo(m), 'sx-drop');
    if (ducking) for (const m of g.open) if (mKind(m) === DUCKING) add(mTo(m), 'sx-duck');
    return out;
  }
  function shapesOf(st: State): Shape[] {
    const out: Shape[] = [], see = (q: number) => !eyes || eyes.has(q);
    for (const q of st.portal) if (q >= 0) out.push({ orig: sqName(q), svg: { html: '<g opacity="' + (st.b[q] ? 0.45 : 1) + '">' + PORTAL(50, 50, 0.92) + '</g>' }, below: true });
    for (const q of st.crates) if (see(q)) out.push({ orig: sqName(q), svg: { html: CRATE(50, 50, 1) }, below: true });
    if (st.meteor >= 0) out.push({ orig: sqName(st.meteor), svg: { html: st.b[st.meteor] && see(st.meteor) ? METEOR(24, 24, 0.42) : METEOR(50, 50, 0.8) } });
    if (st.duck >= 0) out.push({ orig: sqName(st.duck), svg: { html: DUCK(50, 50, 0.95) } });
    if (!g.rules.disguise || g.phase === 'over') for (let q = 0; q < 64; q++) {
      const p = st.b[q];
      if (!p || !see(q)) continue;
      const badge = (p & 7) === X ? BADGE_ROLE[lookOf(g.rules.pieces![p >> 8].look).badge] : 0;
      const got = [badge, p & XN ? N : 0, p & XB ? B : 0, p & XR ? R : 0].filter(Boolean);
      if (!got.length) continue;
      // an amazon is drawn as a queen with a knight; pieces that learned more get one badge each, down the right side
      out.push({ orig: sqName(q), svg: { html: got.map((x, i) => BADGE(x, 54, 53 - i * 33, 0.8)).join('') } });
    }
    return out;
  }

  let was = -1;
  function sync(force = false) {
    if (!board) return;
    const at = g.shownAt, checked = g.kingIn(s);
    const jump = force || was !== g.fx.n * 10000 + at;
    board.set({
      ...(jump ? { pieces: drawAll(s, g.rules, eyes, g.rules.disguise && g.phase !== 'over') } : {}),
      lastMove: eyes ? (g.lastMove?.filter((k) => eyes.has(sqOf(k))) ?? null) : g.lastMove,
      turn: name(s.turn),
      check: checked === -1 ? false : name(checked),
      orientation: name(g.bottom),
      coords: settings.coords,
      marks: { custom: marksOf(s) } as never,
      motion: { on: settings.speed > 0, ms: settings.speed },
      moves: { free: false, player: mine && !s.duckTurn ? name(s.turn) : 'none', legal: legalMap, hints: settings.hints, kingOntoRook: true },
      premove: { on: false },
    });
    board.setAutoShapes(shapesOf(s));
    was = g.fx.n * 10000 + at;
  }

  async function onUserMove(orig: string, dest: string) {
    const f = sqOf(orig), t = sqOf(dest);
    const ms = g.open.filter((m) => mKind(m) < DROP && mFrom(m) === f && mTo(m) === t);
    let m: number | undefined = ms[0];
    if (ms.length > 1 && mPromo(ms[0])) {
      const codes = ms.map((x) => mPromo(x) | (mFx(x) << 8));
      const pick = settings.autoQueen ? 0 : await board!.askPiece(dest, codes.map((c) => ({ ...drawn(c | (s.turn << 3), g.rules), name: (c & 7) === X ? g.rules.pieces![c >> 8].name : ROLES[(c & 7) - 1] })));
      m = pick === undefined ? undefined : ms[pick];
    }
    if (m === undefined || !g.play(m)) sync(true);
  }
  function onPress(key: string) {
    if (!mine) return;
    if (s.duckTurn) { const m = g.open.find((x) => mKind(x) === DUCKING && mTo(x) === sqOf(key)); if (m !== undefined) g.play(m); else playSound('illegal'); return; }
    if (hand.armed) { const r = hand.armed; hand.armed = 0; drop(r, key); }
  }
  function drop(role: number, key: string) {
    const m = g.open.find((x) => mKind(x) === DROP && mFrom(x) === role && mTo(x) === sqOf(key));
    if (m === undefined || !g.play(m)) sync(true);
  }

  onMount(() => {
    board = createBoard(el, {
      pieces: drawAll(s, g.rules, eyes), orientation: name(g.bottom),
      motion: { on: settings.speed > 0, ms: settings.speed, ease: 'out', captureFade: true },
      drag: { touchLift: 0.6, magnet: 0.6, jsHover: true }, autoCastle: false,
      ink: { brushes: BRUSHES },
      on: { userMove: onUserMove, illegal: () => playSound('illegal'), press: onPress, userDrop: (_, key) => { const t = held; hand.armed = 0; drop(t, key); } },
    });
    hand.drag = (type, c, e) => { held = type; board?.dragNewPiece(drawn(codeOfType(type) | (c << 3), g.rules), e); };
    sync(true);
    return () => { hand.drag = null; hand.armed = 0; board?.destroy(); board = undefined; };
  });

  $effect(() => {
    s; mine; legalMap; eyes; ducking; g.bottom; g.phase; g.states; hand.armed; settings.coords; settings.speed; settings.hints;
    sync(true);
  });
  // bangs, on the move that made them
  let seen = g.fx.n;
  $effect(() => {
    const f = g.fx;
    if (f.n === seen) return;
    seen = f.n;
    const boom = f.ev.flatMap((e) => (e.t === 'boom' || e.t === 'meteor' ? e.sq : e.t === 'shrink' ? Array.from({ length: 64 }, (_, q) => q).filter((q) => ringOf(q) === g.live.ring - 1) : e.t === 'portal' || e.t === 'crate' ? [e.sq] : e.t === 'convert' ? e.sq : []));
    if (boom.length && !g.rules.fog) board?.explode([...new Set(boom)].map(sqName));
  });
</script>

<div class="board-host sxb" style={settings.boardStyle} bind:this={el} data-testid="sandbox-board" data-fen={placement(s, g.rules, eyes)} data-turn={s.turn ? 'black' : 'white'}></div>

<style>
  .board-host { width: 100%; height: 100%; position: relative; touch-action: manipulation; }
  .board-host :global(.rq-wrap) { --rq-light: inherit; --rq-dark: inherit; --rq-radius: var(--board-r, 6px); }
  /* a fairy piece: the ordinary drawing, turned, on a layer of its own (the piece itself is moved by a transform) */
  .sxb :global(.rq-piece.fx) { background-image: none; }
  .sxb :global(.rq-piece.fx::before) { content: ''; position: absolute; inset: 0; background: center / var(--rq-piece-scale) no-repeat; }
  .sxb :global(.rq-piece.t90::before) { transform: rotate(90deg); }
  .sxb :global(.rq-piece.t180::before) { transform: rotate(180deg); }
  .sxb :global(.rq-piece.t270::before) { transform: rotate(270deg); }
  .sxb :global(.rq-piece.fx.white.pawn::before) { background-image: var(--pc-wP); }
  .sxb :global(.rq-piece.fx.white.knight::before) { background-image: var(--pc-wN); }
  .sxb :global(.rq-piece.fx.white.bishop::before) { background-image: var(--pc-wB); }
  .sxb :global(.rq-piece.fx.white.rook::before) { background-image: var(--pc-wR); }
  .sxb :global(.rq-piece.fx.white.queen::before) { background-image: var(--pc-wQ); }
  .sxb :global(.rq-piece.fx.white.king::before) { background-image: var(--pc-wK); }
  .sxb :global(.rq-piece.fx.black.pawn::before) { background-image: var(--pc-bP); }
  .sxb :global(.rq-piece.fx.black.knight::before) { background-image: var(--pc-bN); }
  .sxb :global(.rq-piece.fx.black.bishop::before) { background-image: var(--pc-bB); }
  .sxb :global(.rq-piece.fx.black.rook::before) { background-image: var(--pc-bR); }
  .sxb :global(.rq-piece.fx.black.queen::before) { background-image: var(--pc-bQ); }
  .sxb :global(.rq-piece.fx.black.king::before) { background-image: var(--pc-bK); }
  /* each on a layer of its own inside the square's mark, so the move dots and the last move still show */
  .sxb :global(.rq-mark::before) { position: absolute; inset: 0; }
  .sxb :global(.sx-gone::before) { content: ''; background: #100d0b; }
  .sxb :global(.sx-fog::before) { content: ''; background: #1b1713; box-shadow: inset 0 0 0 0.5px rgba(245, 239, 230, 0.07); }
  .sxb :global(.sx-soon::before) { content: ''; background: repeating-linear-gradient(45deg, rgba(40, 10, 10, 0.62) 0 7px, transparent 7px 15px); }
  .sxb :global(.sx-hill::before) { content: ''; background: rgba(224, 182, 74, 0.34); box-shadow: inset 0 0 0 2px rgba(224, 182, 74, 0.75); }
  .sxb :global(.sx-goal::before) { content: ''; background: rgba(224, 182, 74, 0.3); }
  .sxb :global(.sx-hit::before) { content: ''; background: rgba(179, 54, 74, 0.5); box-shadow: inset 0 0 0 2px #b3364a; }
  .sxb :global(.sx-drop), .sxb :global(.sx-duck) { pointer-events: auto; cursor: pointer; }
  .sxb :global(.sx-drop::after) { content: ''; position: absolute; inset: 34%; border-radius: 50%; background: var(--rq-dest); }
  .sxb :global(.sx-duck:hover) { background: rgba(242, 197, 61, 0.55); }
</style>
