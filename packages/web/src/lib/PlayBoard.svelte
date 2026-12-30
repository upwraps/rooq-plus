<script lang="ts">
  import { onMount } from 'svelte';
  import { playSound } from './sound';
  import { createBoard, type RooqBoard } from '@rooq/board';
  import { Position, type Role } from '@rooq/rules';
  import { play } from './play-state.svelte';
  import { settings, BRUSHES } from './settings.svelte';

  let el: HTMLDivElement;
  let board: RooqBoard | undefined;
  let shown = '';

  const viewFen = $derived(play.view === null ? play.fen : play.fens[play.view]);
  const viewUci = $derived(play.view === null ? play.ucis.at(-1) : play.view > 0 ? play.ucis[play.view - 1] : undefined);
  const live = $derived(play.phase === 'playing' && play.view === null);

  function lastMove(uci?: string): string[] | null {
    if (!uci) return null;
    return [uci.slice(0, 2), uci.slice(2, 4)];
  }

  function sync() {
    if (!board) return;
    const pos = Position.fromFen(viewFen);
    const mine = live && pos.toMove === play.you;
    const changed = shown !== viewFen;
    board.set({
      ...(changed ? { fen: viewFen, lastMove: lastMove(viewUci) } : {}),
      turn: pos.toMove,
      check: pos.inCheck(),
      orientation: play.orientation,
      coords: settings.coords,
      motion: { on: settings.speed > 0, ms: settings.speed },
      moves: { free: false, player: live ? play.you : 'none', legal: mine ? pos.dests() : new Map(), hints: settings.hints },
      premove: { on: live },
    });
    shown = viewFen;
    if (changed && mine) setTimeout(() => board?.playPremove(), 0);
  }

  async function onUserMove(orig: string, dest: string) {
    if (!board) return;
    const pos = Position.fromFen(play.fen);
    const piece = pos.pieceAt(orig);
    let promo: Role | undefined;
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) {
      promo = settings.autoQueen ? 'queen' : await board.askPromotion(dest, piece.color);
      if (!promo) { shown = ''; sync(); return; }
      board.diff({ [dest]: { role: promo, color: piece.color } });
    }
    const code = pos.findCode({ from: orig, to: dest, promotion: promo });
    if (code === undefined || !play.userMove(pos.uci(code))) { shown = ''; sync(); }
  }

  onMount(() => {
    board = createBoard(el, {
      fen: viewFen,
      orientation: play.orientation,
      motion: { on: settings.speed > 0, ms: settings.speed, ease: 'out', captureFade: true },
      drag: { touchLift: 0.6, magnet: 0.6, jsHover: true },
      ink: { brushes: BRUSHES },
      on: { userMove: onUserMove, illegal: () => playSound('illegal'), premoveSet: () => playSound('premove') },
    });
    shown = '';
    sync();
    return () => board?.destroy();
  });

  // a hint shows as an arrow, only on the position it was asked in
  $effect(() => {
    const h = play.hint;
    const show = h && h.fen === viewFen && live;
    board?.setAutoShapes(show ? [play.hintFull ? { orig: h.uci.slice(0, 2), dest: h.uci.slice(2, 4), brush: 'gold' } : { orig: h.uci.slice(0, 2), brush: 'gold' }] : []);
  });

  $effect(() => {
    viewFen; viewUci; live; play.orientation; play.you;
    settings.coords; settings.speed; settings.hints;
    sync();
  });
</script>

<div
  class="board-host"
  style={settings.boardStyle}
  bind:this={el}
  data-testid="play-board"
  data-fen={play.fen}
></div>

<style>
  .board-host { width: 100%; height: 100%; position: relative; touch-action: manipulation; }
  .board-host :global(.rq-wrap) { --rq-light: inherit; --rq-dark: inherit; --rq-radius: var(--board-r, 6px); }
</style>
