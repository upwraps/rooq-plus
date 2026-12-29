<script lang="ts">
  /** The board of an online game: your moves go to the server; premoves wait for your turn. */
  import { onMount } from 'svelte';
  import { playSound } from '../sound';
  import { createBoard, type RooqBoard } from '@rooq/board';
  import { Position, type Role } from '@rooq/rules';
  import type { OnlineRoom } from './room.svelte';
  import { settings, BRUSHES } from '../settings.svelte';

  let { room }: { room: OnlineRoom } = $props();
  let el: HTMLDivElement;
  let board: RooqBoard | undefined;
  let shown = '';

  const fens = $derived(room.line.fens);
  const viewFen = $derived(room.view === null ? fens[fens.length - 1] : fens[room.view]);
  const viewUci = $derived(room.view === null ? room.ucis.at(-1) : room.view > 0 ? room.ucis[room.view - 1] : undefined);
  const me = $derived(room.you);
  const live = $derived(room.playing && room.view === null && !!me);

  const lastMove = (uci?: string) => (uci ? [uci.slice(0, 2), uci.slice(2, 4)] : null);

  function sync() {
    if (!board) return;
    const pos = Position.fromFen(viewFen);
    const mine = live && pos.toMove === me && !room.sent;
    const changed = shown !== viewFen;
    board.set({
      ...(changed ? { fen: viewFen, lastMove: lastMove(viewUci) } : {}),
      turn: pos.toMove,
      check: pos.inCheck(),
      orientation: room.orientation,
      coords: settings.coords,
      motion: { on: settings.speed > 0, ms: settings.speed },
      moves: { free: false, player: live && me ? me : 'none', legal: mine ? pos.dests() : new Map(), hints: settings.hints },
      premove: { on: live },
    });
    shown = viewFen;
    if (changed && mine) setTimeout(() => board?.playPremove(), 0);
  }

  async function onUserMove(orig: string, dest: string) {
    if (!board) return;
    const pos = Position.fromFen(viewFen);
    const piece = pos.pieceAt(orig);
    let promo: Role | undefined;
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) {
      promo = settings.autoQueen ? 'queen' : await board.askPromotion(dest, piece.color);
      if (!promo) { shown = ''; sync(); return; }
      board.diff({ [dest]: { role: promo, color: piece.color } });
    }
    const code = pos.findCode({ from: orig, to: dest, promotion: promo });
    if (code === undefined || !room.move(pos.uci(code))) { shown = ''; sync(); }
  }

  onMount(() => {
    board = createBoard(el, {
      fen: viewFen,
      orientation: room.orientation,
      motion: { on: settings.speed > 0, ms: settings.speed, ease: 'out', captureFade: true },
      drag: { touchLift: 0.6, magnet: 0.6, jsHover: true },
      ink: { brushes: BRUSHES },
      on: { userMove: onUserMove, illegal: () => playSound('illegal'), premoveSet: () => playSound('premove') },
    });
    shown = '';
    sync();
    return () => board?.destroy();
  });

  $effect(() => {
    viewFen; viewUci; live; room.orientation; me; room.sent;
    settings.coords; settings.speed; settings.hints;
    sync();
  });
</script>

<div class="board-host" style={settings.boardStyle} bind:this={el} data-testid="play-board"></div>

<style>
  .board-host { width: 100%; height: 100%; position: relative; touch-action: manipulation; }
  .board-host :global(.rq-wrap) { --rq-light: inherit; --rq-dark: inherit; --rq-radius: var(--board-r, 6px); }
</style>
